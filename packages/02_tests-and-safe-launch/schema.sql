-- Run after existing catalog setup. Demo-only ledger, never monetary funds.
create table if not exists public.demo_events (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 event_key text not null check(length(event_key) between 8 and 100),
 kind text not null check(kind in ('watch','write')),
 verified_chars integer not null check(verified_chars between 1 and 2000),
 created_at timestamptz not null default now(),
 unique(owner_id,event_key)
);
alter table public.demo_events enable row level security;
revoke all on public.demo_events from anon, authenticated;
grant select on public.demo_events to authenticated;
create policy "read own events" on public.demo_events for select to authenticated using ((select auth.uid()) = owner_id);
-- No client insert/update/delete. Only a trusted server can insert after verification.
-- Existing demo_balances is NOT a financial ledger: remove client write access.
revoke insert, update, delete on public.demo_balances from anon, authenticated;
drop policy if exists "own balance insert" on public.demo_balances;
drop policy if exists "own balance update" on public.demo_balances;
