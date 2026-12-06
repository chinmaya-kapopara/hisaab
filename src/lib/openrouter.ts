import { Transaction } from './types';
import { normalizeToIsoDate, roundToTwo } from './utils';

export interface ParseStatementResponse {
  success: boolean;
  bankName?: string;
  accountNumberMask?: string;
  statementPeriod?: { from: string; to: string };
  hasAutoSweep?: boolean;
  openingBalance?: number;
  closingBalance?: number;
  transactions: Partial<Transaction>[];
  rawAiResponse?: string;
  errorMessage?: string;
}

/** Map older model IDs to the current OpenRouter ones. */
function normalizeModelId(model: string): string {
  const map: Record<string, string> = {
    'google/gemini-1.5-flash': 'google/gemini-2.5-flash',
    'google/gemini-1.5-pro': 'google/gemini-2.5-flash',
    'anthropic/claude-3.5-sonnet': 'anthropic/claude-sonnet-5.5',
    'meta-llama/llama-3.2-90b-vision-instruct': 'google/gemini-2.5-flash',
    'openai/gpt-4o-mini': 'openai/gpt-4o-mini',
  };
  return map[model] || model;
}

/**
 * Robust JSON extraction from AI responses handling markdown code blocks,
 * trailing commas, and unescaped strings.
 */
function safeJsonParse(content: string): Record<string, unknown> {
  let cleaned = content.trim();

  // Strip markdown code fences
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }

  // Find outermost JSON object
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    // Attempt trailing comma fix
    const fixedTrailing = cleaned.replace(/,\s*([\]}])/g, '$1');
    return JSON.parse(fixedTrailing);
  }
}

function buildPrompt(bankNameHint?: string, autoSweepHint?: boolean): string {
  return `You are a bank statement analyzer. Analyze this PDF statement and extract all transactions into clean structured JSON.

Rules:
1. Extract every transaction row with 100% precision.
2. Format date as YYYY-MM-DD.
3. Determine debit (money out/withdrawal) or credit (money in/deposit) as positive numbers.
4. Extract the exact running balance.
5. If Auto-Sweep / Sweep Transfer is active, extract sweepDebit, sweepCredit, and sweepBalance.
6. Provide a concise description while keeping reference/UTR numbers.
7. Infer category: Salary, Groceries, Dining, Utilities, Shopping, Investment, Transfer, EMI, Rent, Entertainment, Healthcare, Insurance, Education, Tax.

Output strictly valid JSON:
{
  "bank_name": "${bankNameHint || 'Detected Bank'}",
  "account_number_mask": "XXXX-XXXX-0000",
  "statement_period": { "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" },
  "has_auto_sweep": ${autoSweepHint ? 'true' : 'false'},
  "opening_balance": 0,
  "closing_balance": 0,
  "transactions": [
    {
      "txnDate": "YYYY-MM-DD",
      "description": "Clean Narration",
      "referenceNo": "UTR123456",
      "debit": null,
      "credit": 5000,
      "balance": 25000,
      "sweepDebit": null,
      "sweepCredit": null,
      "sweepBalance": null,
      "category": "Salary",
      "remarks": ""
    }
  ]
}`;
}

/** Two content-part shapes exist across models; build both so we can retry with the other. */
function buildRequestBody(params: { model: string; prompt: string; pdfBase64: string }, filePartStyle: 'file' | 'image_url') {
  const pdfDataUrl = `data:application/pdf;base64,${params.pdfBase64}`;
  const documentPart =
    filePartStyle === 'file'
      ? { type: 'file', file: { filename: 'statement.pdf', file_data: pdfDataUrl } }
      : { type: 'image_url', image_url: { url: pdfDataUrl } };

  return {
    model: params.model,
    messages: [
      {
        role: 'user',
        content: [{ type: 'text', text: params.prompt }, documentPart],
      },
    ],
    temperature: 0.1,
    response_format: { type: 'json_object' },
  };
}

async function callOpenRouter(apiKey: string, body: unknown): Promise<{ ok: boolean; status: number; content?: string; errorText?: string }> {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://fintrack.app',
      'X-Title': 'Hisaab Bank Transactions Tracker',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    return { ok: false, status: response.status, errorText: errText.slice(0, 200) };
  }

  const data = await response.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    return { ok: false, status: response.status, errorText: 'Empty response returned from AI model.' };
  }
  return { ok: true, status: response.status, content };
}

export async function parsePdfWithOpenRouter(params: {
  apiKey: string;
  model: string;
  pdfBase64: string;
  bankNameHint?: string;
  autoSweepHint?: boolean;
}): Promise<ParseStatementResponse> {
  const { apiKey, pdfBase64, bankNameHint, autoSweepHint } = params;

  if (!apiKey || !apiKey.trim()) {
    return {
      success: false,
      transactions: [],
      errorMessage: 'Statement parsing is not configured on the server.',
    };
  }

  const model = normalizeModelId(params.model) || 'deepseek/deepseek-v4.1-flash-1017';
  const prompt = buildPrompt(bankNameHint, autoSweepHint);

  try {
    // Primary attempt uses the modern `file` document part; some models still
    // only accept the legacy image_url data-URL form, so retry once with it.
    let result = await callOpenRouter(apiKey, buildRequestBody({ model, prompt, pdfBase64 }, 'file'));
    if (!result.ok && result.status === 400) {
      result = await callOpenRouter(apiKey, buildRequestBody({ model, prompt, pdfBase64 }, 'image_url'));
    }

    if (!result.ok) {
      let msg = `OpenRouter API returned status ${result.status}.`;
      if (result.status === 401) msg = 'The server OpenRouter credential was rejected.';
      else if (result.status === 402) msg = 'The server OpenRouter account has insufficient credits.';
      else if (result.status === 429) msg = 'Rate limit exceeded on OpenRouter. Please wait a moment and retry.';
      return {
        success: false,
        transactions: [],
        errorMessage: `${msg} (${result.errorText?.slice(0, 120) || 'no detail'})`,
      };
    }

    const parsed = safeJsonParse(result.content || '');
    const txns = Array.isArray(parsed.transactions) ? parsed.transactions : [];
    const period = parsed.statement_period as { from?: string; to?: string } | undefined;

    return {
      success: true,
      bankName: (parsed.bank_name as string) || bankNameHint,
      accountNumberMask: parsed.account_number_mask as string | undefined,
      statementPeriod: period ? { from: period.from || '', to: period.to || '' } : undefined,
      hasAutoSweep: parsed.has_auto_sweep !== undefined ? Boolean(parsed.has_auto_sweep) : autoSweepHint,
      openingBalance: parsed.opening_balance !== undefined ? roundToTwo(Number(parsed.opening_balance)) : undefined,
      closingBalance: parsed.closing_balance !== undefined ? roundToTwo(Number(parsed.closing_balance)) : undefined,
      transactions: txns.map((t: Record<string, unknown>) => ({
        txnDate: normalizeToIsoDate(String(t.txnDate || t.date || '')),
        description: String(t.description || 'Transaction'),
        referenceNo: (t.referenceNo as string) || (t.ref_no as string) || null,
        debit:
          t.debit !== null && t.debit !== undefined && Number(t.debit) > 0 ? roundToTwo(Number(t.debit)) : null,
        credit:
          t.credit !== null && t.credit !== undefined && Number(t.credit) > 0 ? roundToTwo(Number(t.credit)) : null,
        balance: roundToTwo(Number(t.balance || 0)),
        sweepDebit:
          t.sweepDebit !== null && t.sweepDebit !== undefined ? roundToTwo(Number(t.sweepDebit)) : null,
        sweepCredit:
          t.sweepCredit !== null && t.sweepCredit !== undefined ? roundToTwo(Number(t.sweepCredit)) : null,
        sweepBalance:
          t.sweepBalance !== null && t.sweepBalance !== undefined ? roundToTwo(Number(t.sweepBalance)) : null,
        category: String(t.category || 'General'),
        remarks: String(t.remarks || ''),
      })),
      rawAiResponse: result.content,
    };
  } catch (error) {
    return {
      success: false,
      transactions: [],
      errorMessage: `Statement parsing error: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }
}
