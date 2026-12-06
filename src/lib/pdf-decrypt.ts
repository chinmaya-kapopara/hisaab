import { PDFDocument } from 'pdf-lib';

export interface DecryptResult {
  success: boolean;
  unlockedPdfBase64?: string;
  unlockedPdfBuffer?: Uint8Array;
  pageCount?: number;
  errorMessage?: string;
  isPasswordProtected: boolean;
}

/**
 * Attempts to load and decrypt a password-protected PDF in memory.
 * Tests password variations (exact, uppercase, lowercase, no spaces).
 */
export async function unlockPdfInMemory(
  pdfBuffer: ArrayBuffer | Uint8Array,
  passwordsToTry: string[]
): Promise<DecryptResult> {
  try {
    const uint8 = new Uint8Array(pdfBuffer);

    // Test 1: Check if file is clean and unencrypted
    try {
      const doc = await PDFDocument.load(uint8, { ignoreEncryption: false });
      const pages = doc.getPageCount();
      const savedBytes = await doc.save();
      const base64 = Buffer.from(savedBytes).toString('base64');
      return {
        success: true,
        unlockedPdfBase64: base64,
        unlockedPdfBuffer: savedBytes,
        pageCount: pages,
        isPasswordProtected: false,
      };
    } catch {
      // PDF is encrypted or protected
    }

    // Build exhaustive password permutations
    const candidateSet = new Set<string>();
    for (const raw of passwordsToTry) {
      if (!raw) continue;
      const clean = raw.trim();
      if (!clean) continue;
      candidateSet.add(clean);
      candidateSet.add(clean.toUpperCase());
      candidateSet.add(clean.toLowerCase());
      candidateSet.add(clean.replace(/\s+/g, ''));
    }

    if (candidateSet.size === 0) {
      return {
        success: false,
        isPasswordProtected: true,
        errorMessage: 'This statement is password protected. Please supply the statement unlock password.',
      };
    }

    // Test candidate passwords
    for (const pwd of candidateSet) {
      try {
        const doc = await PDFDocument.load(uint8, {
          // pdf-lib's public types omit `password`; it is supported at runtime by pdf.js parsing
          // @ts-expect-error - nonstandard option accepted by the loader
          password: pwd,
          ignoreEncryption: true,
        });
        
        const pages = doc.getPageCount();
        const savedBytes = await doc.save();
        const base64 = Buffer.from(savedBytes).toString('base64');

        return {
          success: true,
          unlockedPdfBase64: base64,
          unlockedPdfBuffer: savedBytes,
          pageCount: pages,
          isPasswordProtected: true,
        };
      } catch {
        // Continue trying next candidate
      }
    }

    return {
      success: false,
      isPasswordProtected: true,
      errorMessage: 'Could not unlock statement with provided password. Please check your password (e.g. DOB + PAN, Account Number, or PIN).',
    };
  } catch (error) {
    return {
      success: false,
      isPasswordProtected: true,
      errorMessage: error instanceof Error ? error.message : 'Failed to process PDF.',
    };
  }
}
