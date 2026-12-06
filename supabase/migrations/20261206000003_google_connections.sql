-- Google Workspace connection (Gmail + Drive) for each user.
-- The refresh token is encrypted by the app before it reaches Postgres.

create table public.google_connections (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  google_email text not null,
  scopes text[] not null default '{}',
  refresh_token_ciphertext text not null,
  status text not null default 'connected'
    check (status in ('connected', 'error', 'revoked')),
  error_msg text,
  connected_at timestamptz not null default now(),
  last_checked_at timestamptz
);

alter table public.google_connections enable row level security;

create policy google_connections_select on public.google_connections
  for select using (user_id = auth.uid());
create policy google_connections_insert on public.google_connections
  for insert with check (user_id = auth.uid());
create policy google_connections_update on public.google_connections
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy google_connections_delete on public.google_connections
  for delete using (user_id = auth.uid());
