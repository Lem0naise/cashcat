-- Read-only metadata check before 20261214_vendor_review.sql.
-- Returns no transaction rows, vendor names or account identifiers.
with targets as (
  select c.oid, c.relname, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('transactions','vendors','categories')
)
select 'table' as kind, relname::text as object_name, 'RLS enabled = ' || relrowsecurity as detail from targets
union all
select 'column', t.relname || '.' || a.attname, format_type(a.atttypid, a.atttypmod)
  || case when a.attnotnull then ' NOT NULL' else '' end
from targets t join pg_attribute a on a.attrelid = t.oid where a.attnum > 0 and not a.attisdropped
union all
select 'constraint', c.conrelid::regclass::text || '.' || c.conname, pg_get_constraintdef(c.oid)
from pg_constraint c where c.conrelid in (select oid from targets)
  or c.confrelid in (select oid from targets where relname = 'vendors')
union all
select 'trigger', t.relname || '.' || g.tgname, pg_get_triggerdef(g.oid)
from targets t join pg_trigger g on g.tgrelid = t.oid where not g.tgisinternal
union all
select 'index', indexname, indexdef from pg_indexes where schemaname = 'public'
  and tablename in (select relname from targets)
union all
select 'policy', tablename || '.' || policyname, concat(cmd, ' ', roles, ' USING ', qual, ' CHECK ', with_check)
from pg_policies where schemaname = 'public' and tablename in (select relname from targets)
union all
select 'function', p.oid::regprocedure::text, pg_get_function_result(p.oid)
from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('review_transactions','resolve_transaction_vendor')
order by 1, 2;
