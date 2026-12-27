-- Run in a disposable test project with two REAL Supabase Auth user UUIDs.
-- Replace placeholders; execute as a database administrator.
-- Test isolation using transaction-scoped authenticated JWT claims.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claim.role','authenticated',true);
-- EXPECT: only user A's records (if they exist).
select owner_id,watch,write from public.demo_balances;
select owner_id,event_key from public.demo_events;
-- EXPECT: user B's row cannot be updated (0 affected rows).
update public.demo_balances set watch=999 where owner_id='00000000-0000-4000-8000-000000000002';
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claim.role','authenticated',true);
-- EXPECT: only user B's records.
select owner_id,watch,write from public.demo_balances;
select owner_id,event_key from public.demo_events;
-- EXPECT: permission denied for direct balance modification.
update public.demo_balances set write=999 where owner_id='00000000-0000-4000-8000-000000000002';
rollback;
-- IMPORTANT: These are test templates, not evidence of a successful RLS audit.
