-- Hisaab / LedgerNest backend schema
-- Postgres 17 / Supabase. All user data is protected by Row Level Security.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null default '',
  avatar_url text,
  base_currency text not null default 'INR',
  currency_symbol text not null default '₹',
  date_format text not null default 'DD/MM/YYYY'
    check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  active_household_id uuid,
  openrouter_api_key_ciphertext text,
  openrouter_model text not null default 'google/gemini-2.5-flash',
  openrouter_instructions text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.profiles
  add constraint profiles_active_household_fkey
  foreign key (active_household_id) references public.households (id) on delete set null;

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner', 'admin', 'member', 'viewer')),
  joined_at timestamptz not null default now(),
  unique (household_id, user_id)
);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email text,
  code text not null unique default encode(gen_random_bytes(9), 'hex'),
  role text not null default 'member'
    check (role in ('owner', 'admin', 'member', 'viewer')),
  created_by uuid not null references public.profiles (id) on delete cascade,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  household_id uuid references public.households (id) on delete set null,
  bank_name text not null,
  account_number_mask text not null,
  account_type text not null default 'savings'
    check (account_type in ('savings', 'current', 'credit_card', 'loan', 'fd', 'other')),
  ifsc_code text,
  is_credit_card boolean not null default false,
  auto_sweep_enabled boolean not null default false,
  pdf_password_ciphertext text,
  is_shared boolean not null default true,
  current_balance numeric(15, 2) not null default 0,
  sweep_balance numeric(15, 2),
  color text not null default '#4F46E5',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bank_statements (
  id uuid primary key default gen_random_uuid(),
  bank_account_id uuid not null references public.bank_accounts (id) on delete cascade,
  file_name text not null,
  storage_path text,
  file_size bigint,
  period_start date,
  period_end date,
  parse_status text not null default 'pending'
    check (parse_status in ('pending', 'processing', 'completed', 'failed')),
  error_message text,
  model_used text,
  transaction_count integer not null default 0,
  raw_response jsonb,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  bank_account_id uuid not null references public.bank_accounts (id) on delete cascade,
  statement_id uuid references public.bank_statements (id) on delete set null,
  txn_date date not null,
  description text not null,
  remarks text not null default '',
  category text not null default 'General',
  debit numeric(15, 2),
  credit numeric(15, 2),
  balance numeric(15, 2) not null default 0,
  sweep_debit numeric(15, 2),
  sweep_credit numeric(15, 2),
  sweep_balance numeric(15, 2),
  reference_no text,
  txn_hash text not null,
  is_manual boolean not null default true,
  is_verified boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (bank_account_id, txn_hash)
);

create table public.gmail_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  email_address text not null,
  provider text not null default 'gmail_app_password'
    check (provider in ('google_oauth', 'gmail_app_password', 'imap')),
  status text not null default 'connected'
    check (status in ('connected', 'syncing', 'error', 'disconnected')),
  credentials_ciphertext text,
  last_synced_at timestamptz,
  error_msg text,
  discovered_accounts_count integer not null default 0,
  auto_sync_daily boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, email_address)
);

create table public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  email_address text not null default 'Manual',
  status text not null check (status in ('success', 'warning', 'error')),
  statements_found integer not null default 0,
  transactions_extracted integer not null default 0,
  message text not null,
  created_at timestamptz not null default now()
);

create index household_members_user_idx on public.household_members (user_id);
create index household_members_household_idx on public.household_members (household_id);
create index household_invites_email_idx on public.household_invites (lower(email));
create index bank_accounts_household_idx on public.bank_accounts (household_id);
create index bank_accounts_owner_idx on public.bank_accounts (owner_id);
create index bank_statements_account_idx on public.bank_statements (bank_account_id, created_at desc);
create index transactions_account_date_idx on public.transactions (bank_account_id, txn_date desc);
create index transactions_created_idx on public.transactions (created_at desc);
create index gmail_connections_user_idx on public.gmail_connections (user_id);
create index sync_logs_user_created_idx on public.sync_logs (user_id, created_at desc);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger bank_accounts_set_updated_at
  before update on public.bank_accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER avoids RLS recursion)
-- ---------------------------------------------------------------------------

create or replace function public.is_household_member(p_household uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household and m.user_id = auth.uid()
  );
$$;

create or replace function public.has_household_role(p_household uuid, p_roles text[])
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household
      and m.user_id = auth.uid()
      and m.role = any (p_roles)
  );
$$;

create or replace function public.shares_household(p_user uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members me
    join public.household_members them on them.household_id = me.household_id
    where me.user_id = auth.uid() and them.user_id = p_user
  );
$$;

create or replace function public.can_view_account(p_account uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bank_accounts a
    where a.id = p_account
      and (
        a.owner_id = auth.uid()
        or (
          a.is_shared
          and a.household_id is not null
          and public.is_household_member(a.household_id)
        )
      )
  );
$$;

-- Owners and members (not viewers) may edit the ledger.
create or replace function public.can_edit_account(p_account uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bank_accounts a
    where a.id = p_account
      and (
        a.owner_id = auth.uid()
        or (
          a.is_shared
          and a.household_id is not null
          and public.has_household_role(a.household_id, array['owner', 'admin', 'member'])
        )
      )
  );
$$;

-- Only the owner or a household owner/admin may change account settings.
create or replace function public.can_manage_account(p_account uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.bank_accounts a
    where a.id = p_account
      and (
        a.owner_id = auth.uid()
        or (
          a.household_id is not null
          and public.has_household_role(a.household_id, array['owner', 'admin'])
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.bank_statements enable row level security;
alter table public.transactions enable row level security;
alter table public.gmail_connections enable row level security;
alter table public.sync_logs enable row level security;

-- profiles: own row, plus co-members of a shared household
create policy profiles_select on public.profiles
  for select using (id = auth.uid() or public.shares_household(id));
create policy profiles_insert on public.profiles
  for insert with check (id = auth.uid());
create policy profiles_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- households
create policy households_select on public.households
  for select using (public.is_household_member(id));
create policy households_insert on public.households
  for insert with check (created_by = auth.uid());
create policy households_update on public.households
  for update using (public.has_household_role(id, array['owner', 'admin']))
  with check (public.has_household_role(id, array['owner', 'admin']));
create policy households_delete on public.households
  for delete using (public.has_household_role(id, array['owner']));

-- household members
create policy household_members_select on public.household_members
  for select using (public.is_household_member(household_id));
create policy household_members_insert on public.household_members
  for insert with check (
    user_id = auth.uid()
    or public.has_household_role(household_id, array['owner', 'admin'])
  );
create policy household_members_update on public.household_members
  for update using (public.has_household_role(household_id, array['owner']))
  with check (public.has_household_role(household_id, array['owner']));
create policy household_members_delete on public.household_members
  for delete using (
    user_id = auth.uid()
    or public.has_household_role(household_id, array['owner', 'admin'])
  );

-- invites: household owner/admin manage; invitees accept through the RPC
create policy household_invites_select on public.household_invites
  for select using (public.has_household_role(household_id, array['owner', 'admin']));
create policy household_invites_insert on public.household_invites
  for insert with check (
    created_by = auth.uid()
    and public.has_household_role(household_id, array['owner', 'admin'])
  );
create policy household_invites_delete on public.household_invites
  for delete using (public.has_household_role(household_id, array['owner', 'admin']));

-- bank accounts
create policy bank_accounts_select on public.bank_accounts
  for select using (
    owner_id = auth.uid()
    or (
      is_shared
      and household_id is not null
      and public.is_household_member(household_id)
    )
  );
create policy bank_accounts_insert on public.bank_accounts
  for insert with check (
    owner_id = auth.uid()
    and (household_id is null or public.is_household_member(household_id))
  );
create policy bank_accounts_update on public.bank_accounts
  for update using (
    owner_id = auth.uid()
    or (
      household_id is not null
      and public.has_household_role(household_id, array['owner', 'admin'])
    )
  )
  with check (
    owner_id = auth.uid()
    or (
      household_id is not null
      and public.has_household_role(household_id, array['owner', 'admin'])
    )
  );
create policy bank_accounts_delete on public.bank_accounts
  for delete using (
    owner_id = auth.uid()
    or (
      household_id is not null
      and public.has_household_role(household_id, array['owner', 'admin'])
    )
  );

-- statements
create policy bank_statements_select on public.bank_statements
  for select using (public.can_view_account(bank_account_id));
create policy bank_statements_insert on public.bank_statements
  for insert with check (public.can_edit_account(bank_account_id));
create policy bank_statements_update on public.bank_statements
  for update using (public.can_edit_account(bank_account_id))
  with check (public.can_edit_account(bank_account_id));
create policy bank_statements_delete on public.bank_statements
  for delete using (public.can_edit_account(bank_account_id));

-- transactions
create policy transactions_select on public.transactions
  for select using (public.can_view_account(bank_account_id));
create policy transactions_insert on public.transactions
  for insert with check (public.can_edit_account(bank_account_id));
create policy transactions_update on public.transactions
  for update using (public.can_edit_account(bank_account_id))
  with check (public.can_edit_account(bank_account_id));
create policy transactions_delete on public.transactions
  for delete using (public.can_edit_account(bank_account_id));

-- personal integrations and audit log
create policy gmail_connections_all on public.gmail_connections
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy sync_logs_select on public.sync_logs
  for select using (user_id = auth.uid());
create policy sync_logs_insert on public.sync_logs
  for insert with check (user_id = auth.uid());
create policy sync_logs_delete on public.sync_logs
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Triggers: onboarding, household owner membership
-- ---------------------------------------------------------------------------

create or replace function public.add_household_owner()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.household_members (household_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (household_id, user_id) do nothing;
  return new;
end;
$$;

create trigger households_add_owner
  after insert on public.households
  for each row execute function public.add_household_owner();

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  display_name text;
  new_household uuid;
begin
  display_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'name', ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  insert into public.profiles (id, name, email, avatar_url)
  values (new.id, display_name, coalesce(new.email, ''), new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;

  insert into public.households (name, created_by)
  values (display_name || ' Household', new.id)
  returning id into new_household;

  update public.profiles set active_household_id = new_household where id = new.id;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_household(p_name text)
returns public.households
language plpgsql security definer
set search_path = public
as $$
declare
  h public.households;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 then
    raise exception 'Household name is required';
  end if;

  insert into public.households (name, created_by)
  values (btrim(p_name), auth.uid())
  returning * into h;

  update public.profiles set active_household_id = h.id where id = auth.uid();
  return h;
end;
$$;

create or replace function public.accept_household_invite(p_code text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  inv public.household_invites;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into inv
  from public.household_invites
  where code = p_code and accepted_at is null and expires_at > now();

  if inv.id is null then
    raise exception 'This invite is invalid or has expired';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (inv.household_id, uid, inv.role)
  on conflict (household_id, user_id) do nothing;

  update public.household_invites
  set accepted_by = uid, accepted_at = now()
  where id = inv.id;

  update public.profiles set active_household_id = inv.household_id where id = uid;

  return inv.household_id;
end;
$$;

-- Insert-parsed statement rows in one call; duplicates are skipped by hash.
create or replace function public.ingest_transactions(p_account uuid, p_statement uuid, p_rows jsonb)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  inserted integer := 0;
begin
  if not public.can_edit_account(p_account) then
    raise exception 'Not allowed to write to this account';
  end if;

  with rows as (
    insert into public.transactions (
      bank_account_id, statement_id, txn_date, description, remarks, category,
      debit, credit, balance, sweep_debit, sweep_credit, sweep_balance,
      reference_no, txn_hash, is_manual, is_verified, created_by
    )
    select
      p_account,
      p_statement,
      (r ->> 'txnDate')::date,
      coalesce(nullif(r ->> 'description', ''), 'Transaction'),
      coalesce(r ->> 'remarks', ''),
      coalesce(nullif(r ->> 'category', ''), 'General'),
      nullif(r ->> 'debit', '')::numeric,
      nullif(r ->> 'credit', '')::numeric,
      coalesce(nullif(r ->> 'balance', '')::numeric, 0),
      nullif(r ->> 'sweepDebit', '')::numeric,
      nullif(r ->> 'sweepCredit', '')::numeric,
      nullif(r ->> 'sweepBalance', '')::numeric,
      nullif(r ->> 'referenceNo', ''),
      r ->> 'txnHash',
      coalesce((r ->> 'isManual')::boolean, false),
      true,
      auth.uid()
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
    on conflict (bank_account_id, txn_hash) do nothing
    returning 1
  )
  select count(*) into inserted from rows;

  return inserted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: private statement files, one folder per user
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('statements', 'statements', false)
on conflict (id) do nothing;

create policy statements_select_own on storage.objects
  for select using (
    bucket_id = 'statements'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy statements_insert_own on storage.objects
  for insert with check (
    bucket_id = 'statements'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy statements_delete_own on storage.objects
  for delete using (
    bucket_id = 'statements'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.has_household_role(uuid, text[]) to authenticated;
grant execute on function public.shares_household(uuid) to authenticated;
grant execute on function public.can_view_account(uuid) to authenticated;
grant execute on function public.can_edit_account(uuid) to authenticated;
grant execute on function public.can_manage_account(uuid) to authenticated;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.accept_household_invite(text) to authenticated;
grant execute on function public.ingest_transactions(uuid, uuid, jsonb) to authenticated;
