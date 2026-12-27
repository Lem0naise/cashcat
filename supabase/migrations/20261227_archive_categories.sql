begin;
set local lock_timeout = '5s';
lock table public.categories, public.assignments, public.recurring_transactions in share row exclusive mode;

alter table public.categories
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz null;

alter table public.categories drop constraint if exists categories_archive_state_check;
alter table public.categories
  add constraint categories_archive_state_check
  check (
    (is_archived and archived_at is not null)
    or (not is_archived and archived_at is null)
  );

create index if not exists idx_categories_user_archived
  on public.categories (user_id, is_archived);

create or replace function public.maintain_category_archive_state() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  archive_month text;
begin
  if tg_op = 'INSERT' then
    if new.is_archived then
      new.archived_at := coalesce(new.archived_at, now());
    else
      new.archived_at := null;
    end if;
    return new;
  end if;

  if new.is_archived and not old.is_archived then
    new.archived_at := coalesce(new.archived_at, now());
    archive_month := to_char(new.archived_at at time zone 'UTC', 'YYYY-MM');

    update public.recurring_transactions
      set is_active = false
      where user_id = new.user_id
        and category_id = new.id
        and is_active;

    delete from public.assignments
      where user_id = new.user_id
        and category_id = new.id
        and month > archive_month;
  elsif not new.is_archived and old.is_archived then
    new.archived_at := null;
  elsif new.is_archived then
    new.archived_at := coalesce(old.archived_at, new.archived_at, now());
  end if;

  return new;
end $$;

drop trigger if exists maintain_category_archive_state on public.categories;
create trigger maintain_category_archive_state
  before insert or update of is_archived on public.categories
  for each row execute function public.maintain_category_archive_state();

create or replace function public.review_transactions(p_current uuid, p_ids uuid[], p_category uuid)
returns uuid[] language plpgsql security invoker set search_path = '' as $$
declare item public.transactions%rowtype; changed uuid[];
begin
  select * into item from public.transactions
    where id = p_current and user_id = auth.uid() and needs_review for update;
  if not found then return array[]::uuid[]; end if;
  if p_category is not null and (item.type <> 'payment' or not exists (
    select 1 from public.categories where id = p_category and user_id = auth.uid() and not is_archived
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
