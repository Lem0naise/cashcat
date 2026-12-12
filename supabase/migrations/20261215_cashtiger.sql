begin;
-- Separate provider records keep existing Lemon Squeezy subscriptions intact.
create table public.cashtiger_subscriptions (
  subscription_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  variant_id text not null,
  status text not null,
  renews_at timestamptz,
  ends_at timestamptz,
  updated_at timestamptz not null default now()
);
create index cashtiger_user on public.cashtiger_subscriptions(user_id, updated_at desc);
alter table public.cashtiger_subscriptions enable row level security;
revoke all on public.cashtiger_subscriptions from public, anon, authenticated;
grant select on public.cashtiger_subscriptions to authenticated;
grant select, insert, update on public.cashtiger_subscriptions to service_role;
create policy "Read own CashTiger subscriptions" on public.cashtiger_subscriptions
  for select to authenticated using (user_id = auth.uid());
commit;
