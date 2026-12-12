-- Recurring / Scheduled Transactions + Split Transactions support

-- 1. Create recurring_transactions table
CREATE TABLE IF NOT EXISTS public.recurring_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vendor text NOT NULL,
  description text NULL,
  amount numeric NOT NULL,
  type text NOT NULL DEFAULT 'payment' CHECK (type IN ('payment', 'income')),
  category_id uuid NULL REFERENCES public.categories(id) ON DELETE SET NULL,
  account_id uuid NULL REFERENCES public.accounts(id) ON DELETE SET NULL,
  frequency text NOT NULL CHECK (frequency IN ('daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'once')),
  next_date date NOT NULL,
  end_date date NULL,
  auto_post boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  last_posted_date date NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_recurring_transactions_user_due
  ON public.recurring_transactions (user_id, is_active, next_date);

ALTER TABLE public.recurring_transactions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'recurring_transactions' AND policyname = 'Users can view own recurring transactions'
  ) THEN
    CREATE POLICY "Users can view own recurring transactions"
      ON public.recurring_transactions FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'recurring_transactions' AND policyname = 'Users can insert own recurring transactions'
  ) THEN
    CREATE POLICY "Users can insert own recurring transactions"
      ON public.recurring_transactions FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'recurring_transactions' AND policyname = 'Users can update own recurring transactions'
  ) THEN
    CREATE POLICY "Users can update own recurring transactions"
      ON public.recurring_transactions FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'recurring_transactions' AND policyname = 'Users can delete own recurring transactions'
  ) THEN
    CREATE POLICY "Users can delete own recurring transactions"
      ON public.recurring_transactions FOR DELETE
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 2. Add split_group_id and recurring_id to transactions
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS split_group_id uuid NULL,
  ADD COLUMN IF NOT EXISTS recurring_id uuid NULL REFERENCES public.recurring_transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_split_group
  ON public.transactions (user_id, split_group_id)
  WHERE split_group_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_recurring_date
  ON public.transactions (user_id, recurring_id, date)
  WHERE recurring_id IS NOT NULL;

-- 3. Expand transactions.source check constraint to include recurring & shortcut
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_source_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_source_check
  CHECK (source IN ('manual', 'csv', 'api', 'mcp', 'recurring', 'shortcut'));
