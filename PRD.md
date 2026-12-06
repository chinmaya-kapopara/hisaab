# Product Requirements Document (PRD): Automated Bank Transactions Tracker & Family Ledger (LedgerNest)

## 1. Executive Summary
**LedgerNest** is an open, modern, privacy-first web application designed to track, consolidate, and analyze personal and family bank transactions automatically. By connecting directly to user-authorized Gmail accounts via Google OAuth, the system discovers bank and credit card statement emails, decrypts password-protected PDF statements using user-supplied credentials, and uses an OpenRouter AI model (e.g., Gemini Flash, Claude 3.5 Sonnet) to accurately parse transactions into an Excel-like interactive data table.

The application includes robust **Household / Family Entity sharing**, **Auto-Sweep balance tracking**, **automated daily inbox polling**, and full spreadsheet editing capabilities (add, insert, edit remarks, delete, export/import).

---

## 2. 100% Free-Tier Technology Stack & Architecture

To satisfy the requirement of zero recurring infrastructure costs (except the user's pay-as-you-go OpenRouter API key):

| Tier / Function | Technology | Free Tier Details |
| :--- | :--- | :--- |
| **Fullstack Framework** | **Next.js 14+ (App Router, TypeScript)** | 100% Free hosted on **Vercel** or **Cloudflare Pages** |
| **UI & Styling** | **Tailwind CSS + Shadcn UI + Radix UI + Lucide** | Open-source, lightweight, modern dark/light fintech theme |
| **Interactive Data Grid** | **TanStack Table v8 + Custom Cell Editors** | High performance, virtualized scrolling, inline editing, Excel export |
| **Database & Auth** | **Supabase (PostgreSQL + Auth + Storage)** | Free tier: 500 MB Postgres DB, 50,000 MAU, Row-Level Security (RLS) |
| **PDF Decryption (In-Memory)** | **`muhammara` / `qpdf` / `pdf-lib`** | Decrypts password-protected PDF in memory to remove security wrapper |
| **Multimodal AI Parsing Engine** | **OpenRouter API (Native PDF Support)** | Passes raw unlocked PDF directly to multimodal models (Gemini 1.5 Flash/Pro, Claude 3.5 Sonnet) |
| **Email Connection Engine** | **IMAP (App Passwords) & Google OAuth2** | 100% free direct IMAP/OAuth access across multiple accounts |
| **Daily Cron / Polling** | **Vercel Cron / GitHub Actions / Supabase `pg_cron`** | Free daily scheduled trigger for background inbox scanning |
| **Spreadsheet Export/Import** | **`xlsx` (SheetJS) / `papaparse`** | 100% client-side spreadsheet generation and export |

---

## 3. Core Features & Functional Requirements

### 3.1 Authentication & User Management
- Email & password registration with email verification.
- Google One-Tap SSO.
- "Forgot password" & password reset flow via secure email tokens.
- User profile preferences: Base currency (INR ₹, USD $, EUR €), date format (`DD/MM/YYYY`, `MM/DD/YYYY`).

### 3.2 Family / Household Entity Sharing ("Workspaces")
- **Household Concept**: A user can create one or more entities (e.g., "Kapopara Household").
- **Member Invitations**: Invite family members via invite code or email.
- **Roles & Permissions**:
  - **Owner / Admin**: Full permissions, manage household accounts, manage members.
  - **Editor / Member**: View shared accounts, add/insert/delete rows, update remarks and categories.
  - **Viewer**: Read-only access to shared ledgers and financial summaries.
- **Account Privacy**: Every bank account has an explicit `[Private (Only Me)]` vs `[Shared with Household]` toggle.

### 3.3 Flexible Multi-Account Email Connection Methods

To make connecting Gmail accounts effortless without requiring complex Google Cloud app verification hurdles, the system supports multiple connection modes:

1. **Mode A: IMAP with Gmail App Passwords (Recommended - 1-Minute Setup)**:
   - Users generate a 16-character App Password from Google Security Settings and enter: `Email` + `App Password`.
   - **Why this is superior**: Zero Google Cloud developer setup required, no OAuth tokens expiring, works for **any** email provider (Gmail, Outlook, Yahoo, iCloud, custom domains), connects reliably in background cron jobs.
2. **Mode B: Google OAuth 2.0 (One-Click "Connect with Google")**:
   - Traditional OAuth popup requesting `gmail.readonly` permission.
   - User grants permission with a single click.
3. **Mode C: Automated Email Ingestion / Forwarding Webhook**:
   - Provides a dedicated incoming address (e.g. via free Cloudflare Email Routing) where user can set a simple 1-time Gmail auto-forward rule for bank statements.
4. **Mode D: Instant Direct Dropzone (Manual Statement Upload)**:
   - Drag-and-drop any PDF or statement file directly into the app for instant unlock & AI parsing.

### 3.4 Bank Account Profile & Password Vault
- **Bank Account Fields**:
  - Bank Name (e.g., HDFC Bank, SBI, ICICI, Axis, Kotak, Chase, Amex)
  - Account Number / Masked Account Number
  - Account Type (`Savings`, `Current`, `Credit Card`, `Loan`, `FD`)
  - IFSC Code / Branch Code
  - **Auto-Sweep Facility Toggle**: `[Enabled / Disabled]`
  - **PDF Password**: Encrypted storage for statement unlock passwords or formula rules (e.g., DOB + PAN).

### 3.5 Direct Multimodal PDF Unlocking & OpenRouter AI Parser
- **In-Memory Decryption**: Uses user-supplied bank passwords to remove the encryption lock from the PDF file in memory.
- **Direct Native PDF Passing to AI**:
  - **NO lossy text-extraction intermediate step**.
  - The clean, unlocked PDF is passed directly as a native multimodal base64 document attachment (`application/pdf`) to the user's chosen OpenRouter model (e.g., `google/gemini-1.5-flash`, `google/gemini-1.5-pro`, `anthropic/claude-3.5-sonnet`).
  - The model perceives full visual structure, multi-column tables, headers, and footer details with 100% contextual fidelity.
- **Deduplication**: Generates deterministic transaction hashes (`hash(account_id + date + amount + balance + raw_narration)`) to ensure overlapping monthly statements never cause duplicate records.

### 3.6 Interactive Spreadsheet / Transaction Ledger
- **Standard Columns**:
  1. `Date` (Sortable, filterable)
  2. `Transaction Details` (Cleaned merchant / narration)
  3. `Remarks` (User-editable note/memo)
  4. `Category` (Smart tag: Salary, Groceries, Utilities, Investment, Transfer, etc.)
  5. `Debit` (Highlighted in red)
  6. `Credit` (Highlighted in green)
  7. `Balance` (Running balance)
- **Auto-Sweep Dynamic Columns** (Visible when Auto-Sweep is enabled):
  8. `Sweep Debit`
  9. `Sweep Credit`
  10. `Sweep Balance`
- **Spreadsheet Operations**:
  - Double-click / Enter for inline editing.
  - Insert Row Above / Insert Row Below.
  - Delete Row / Bulk Delete with Undo toast.
  - Search across all fields with real-time highlights.
  - Filter by date range, debit/credit, category, amount.
  - 1-click Export to formatted `.xlsx` (Excel) and `.csv`.
  - Manual PDF / Excel / CSV upload dropzone.

### 3.7 Automated Daily Polling & Background Sync
- Nightly cron job executes daily to check connected Gmail inboxes for statement emails received in the last 24-48 hours.
- Automated sync logs showing status, new transactions parsed, and errors.
- Manual "Sync All Accounts Now" button on the dashboard.

---

## 4. Database Schema (PostgreSQL with RLS)

```sql
-- Households (Entities)
create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

-- Household Members & Roles
create table household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references households(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text check (role in ('owner', 'admin', 'member', 'viewer')) default 'member',
  joined_at timestamptz default now(),
  unique(household_id, user_id)
);

-- Connected Gmail Accounts
create table gmail_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email_address text not null,
  refresh_token_encrypted text not null,
  access_token text,
  token_expiry timestamptz,
  last_synced_at timestamptz,
  status text default 'active',
  created_at timestamptz default now()
);

-- Bank Accounts
create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  household_id uuid references households(id) on delete set null,
  bank_name text not null,
  account_number_mask text not null,
  account_type text check (account_type in ('savings', 'current', 'credit_card', 'loan', 'fd')) default 'savings',
  ifsc_code text,
  is_credit_card boolean default false,
  auto_sweep_enabled boolean default false,
  pdf_password_encrypted text,
  is_shared boolean default true,
  current_balance numeric(15, 2) default 0.00,
  created_at timestamptz default now()
);

-- Bank Statements (Files & Metadata)
create table bank_statements (
  id uuid primary key default gen_random_uuid(),
  bank_account_id uuid references bank_accounts(id) on delete cascade,
  file_name text not null,
  storage_path text,
  period_start date,
  period_end date,
  parse_status text check (parse_status in ('pending', 'processing', 'completed', 'failed')) default 'pending',
  raw_response jsonb,
  created_at timestamptz default now()
);

-- Transactions Ledger
create table transactions (
  id uuid primary key default gen_random_uuid(),
  bank_account_id uuid references bank_accounts(id) on delete cascade,
  statement_id uuid references bank_statements(id) on delete set null,
  txn_date date not null,
  description text not null,
  remarks text,
  category text default 'Uncategorized',
  debit numeric(15, 2),
  credit numeric(15, 2),
  balance numeric(15, 2) not null,
  sweep_debit numeric(15, 2),
  sweep_credit numeric(15, 2),
  sweep_balance numeric(15, 2),
  txn_hash text unique not null,
  created_at timestamptz default now()
);
```

---

## 5. Security & Privacy Safeguards
1. **AES-256 Encryption**: All PDF passwords and Gmail refresh tokens are encrypted at rest with server-managed master encryption keys.
2. **Supabase Row Level Security (RLS)**: Enforces that users can strictly access only their personal or shared household accounts.
3. **OpenRouter Key Isolation**: User can store their OpenRouter key in encrypted settings or use per-session header injection.
4. **Scoped Permissions**: Gmail OAuth requests read-only permissions (`gmail.readonly`) strictly for finding bank attachments.
