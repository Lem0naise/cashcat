-- MCP-first rebrand migration
-- 1. Add scoped permissions to api_keys ('read' | 'read_write')
-- 2. Add provenance tracking (source) and review flag (needs_review) to transactions

ALTER TABLE public.api_keys
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'read_write';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'api_keys_scope_check'
      AND conrelid = 'public.api_keys'::regclass
  ) THEN
    ALTER TABLE public.api_keys
      ADD CONSTRAINT api_keys_scope_check
      CHECK (scope IN ('read', 'read_write'));
  END IF;
END $$;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'transactions_source_check'
      AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_source_check
      CHECK (source IN ('manual', 'csv', 'api', 'mcp'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_user_needs_review
  ON public.transactions (user_id, date DESC)
  WHERE needs_review = true;
