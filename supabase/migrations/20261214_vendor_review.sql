begin;
set local lock_timeout = '5s';
lock table public.transactions, public.vendors in share row exclusive mode;

-- The legacy trigger fires even on vendor_id-only backfills and review updates.
-- Leave its function intact. A failed migration restores both original triggers and data.
drop trigger if exists ensure_vendor_trigger on public.transactions;
drop trigger if exists a_cashcat_vendor on public.transactions;

-- Keep the first spelling per owner. Preserve original statement text and categories.
with ranked_vendors as (
  select id, user_id, first_value(id) over (
    partition by user_id, lower(btrim(name)) order by created_at, id
  ) as canonical_id
  from public.vendors
)
update public.transactions t set vendor_id = a.canonical_id
from ranked_vendors a
where t.user_id = a.user_id and t.vendor_id = a.id and a.id <> a.canonical_id;

-- Recompute the same ranking under the table lock without session-local objects.
with ranked_vendors as (
  select id, user_id, first_value(id) over (
    partition by user_id, lower(btrim(name)) order by created_at, id
  ) as canonical_id
  from public.vendors
)
delete from public.vendors v using ranked_vendors a
where v.id = a.id and a.id <> a.canonical_id;

create unique index if not exists vendors_owner_normalized_name on public.vendors (user_id, lower(btrim(name)));

update public.transactions t set vendor_id = v.id from public.vendors v
where t.vendor_id is null and t.user_id = v.user_id and btrim(t.vendor) <> ''
  and lower(btrim(t.vendor)) = lower(btrim(v.name));

create or replace function public.resolve_transaction_vendor() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare merchant public.vendors%rowtype;
begin
  if nullif(btrim(new.vendor), '') is null then
    new.vendor_id := null;
    return new;
  end if;
  select * into merchant from public.vendors
    where user_id = new.user_id and lower(btrim(name)) = lower(btrim(new.vendor));
  if not found then
    insert into public.vendors(id, user_id, name, created_at)
      values (gen_random_uuid(), new.user_id, btrim(new.vendor), now())
      on conflict do nothing returning * into merchant;
    if not found then
      select * into strict merchant from public.vendors
        where user_id = new.user_id and lower(btrim(name)) = lower(btrim(new.vendor));
    end if;
  end if;
  new.vendor_id := merchant.id;
  new.vendor := merchant.name;
  return new;
end $$;
create trigger a_cashcat_vendor before insert or update of vendor on public.transactions
for each row execute function public.resolve_transaction_vendor();

-- Limit writes to the displayed snapshot and recheck ownership and review state.
create or replace function public.review_transactions(p_current uuid, p_ids uuid[], p_category uuid)
returns uuid[] language plpgsql security invoker set search_path = '' as $$
declare item public.transactions%rowtype; changed uuid[];
begin
  select * into item from public.transactions
    where id = p_current and user_id = auth.uid() and needs_review for update;
  if not found then return array[]::uuid[]; end if;
  if p_category is not null and (item.type <> 'payment' or not exists (
    select 1 from public.categories where id = p_category and user_id = auth.uid()
  )) then raise exception 'Invalid review category'; end if;
  with saved as (
    update public.transactions t set needs_review = false, category_id = coalesce(p_category, t.category_id)
    where t.user_id = auth.uid() and t.needs_review and (t.id = item.id or (
      p_category is not null and t.id = any(p_ids) and t.type = 'payment'
      and item.split_group_id is null and t.split_group_id is null
      and ((item.vendor_id is not null and t.vendor_id = item.vendor_id)
        or (item.vendor_id is null and t.vendor_id is null and btrim(item.vendor) <> ''
          and lower(btrim(t.vendor)) = lower(btrim(item.vendor))))
    )) returning t.id
  ) select array_agg(id) into changed from saved;
  return changed;
end $$;
revoke all on function public.review_transactions(uuid,uuid[],uuid) from public, anon;
grant execute on function public.review_transactions(uuid,uuid[],uuid) to authenticated;
commit;
