-- Bank: the company's bank accounts and every line of their statements, each line matched to the ERP record it belongs to.
-- A statement line is not counted on its own: the expense, capital, ledger entry or payment it is matched to already counts, so nothing is counted twice.
-- A transfer between two of the company's own accounts is a pair of lines matched to each other; it moves money but changes no total.
-- Owners and developers manage bank data; accounts can read it.

-- ============================================================
-- BANK ACCOUNTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.bank_accounts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    account_holder TEXT NOT NULL DEFAULT '',
    account_number TEXT NOT NULL DEFAULT '',
    account_type TEXT NOT NULL DEFAULT 'current' CHECK (account_type IN ('current', 'savings', 'overdraft', 'other')),
    ifsc TEXT NOT NULL DEFAULT '',
    branch TEXT NOT NULL DEFAULT '',
    -- The balance on the day the account starts being tracked here; statement lines move it from there.
    opening_balance_paise BIGINT NOT NULL DEFAULT 0,
    opening_date DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT bank_accounts_name_present CHECK (btrim(name) <> ''),
    CONSTRAINT bank_accounts_bank_present CHECK (btrim(bank_name) <> '')
);

DROP TRIGGER IF EXISTS bank_accounts_touch_updated_at ON public.bank_accounts;
CREATE TRIGGER bank_accounts_touch_updated_at BEFORE UPDATE ON public.bank_accounts
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


-- ============================================================
-- BANK STATEMENT LINES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.bank_transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
    txn_date DATE NOT NULL,
    value_date DATE,
    -- The bank's own wording, kept as printed so a line can be found against the statement.
    description TEXT NOT NULL,
    reference TEXT NOT NULL DEFAULT '',
    cheque_number TEXT NOT NULL DEFAULT '',
    -- Exactly one of these is above zero: money out of the account or money into it.
    debit_paise BIGINT NOT NULL DEFAULT 0 CHECK (debit_paise >= 0),
    credit_paise BIGINT NOT NULL DEFAULT 0 CHECK (credit_paise >= 0),
    -- The balance the bank printed after this line, when known; used to check the account against the statement.
    statement_balance_paise BIGINT,
    -- Keeps lines of the same day in statement order.
    line_no INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    -- What the line is matched to: at most one of these is set, and none means the line is not matched yet.
    expense_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
    capital_inflow_id UUID REFERENCES public.capital_inflows(id) ON DELETE SET NULL,
    ledger_entry_id UUID REFERENCES public.ledger_entries(id) ON DELETE SET NULL,
    payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
    transfer_id UUID REFERENCES public.bank_transactions(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    CONSTRAINT bank_transactions_one_side CHECK ((debit_paise > 0) <> (credit_paise > 0)),
    CONSTRAINT bank_transactions_description_present CHECK (btrim(description) <> ''),
    CONSTRAINT bank_transactions_one_match CHECK (num_nonnulls(expense_id, capital_inflow_id, ledger_entry_id, payment_id, transfer_id) <= 1),
    CONSTRAINT bank_transactions_not_own_transfer CHECK (transfer_id IS NULL OR transfer_id <> id)
);

CREATE INDEX IF NOT EXISTS bank_transactions_account_date_idx ON public.bank_transactions(account_id, txn_date, line_no);
-- A record is matched to one statement line at most, so the same expense or receipt cannot be claimed by two lines.
CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_expense_once ON public.bank_transactions(expense_id) WHERE expense_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_capital_once ON public.bank_transactions(capital_inflow_id) WHERE capital_inflow_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_ledger_once ON public.bank_transactions(ledger_entry_id) WHERE ledger_entry_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_payment_once ON public.bank_transactions(payment_id) WHERE payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_transfer_once ON public.bank_transactions(transfer_id) WHERE transfer_id IS NOT NULL;

DROP TRIGGER IF EXISTS bank_transactions_touch_updated_at ON public.bank_transactions;
CREATE TRIGGER bank_transactions_touch_updated_at BEFORE UPDATE ON public.bank_transactions
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


-- ============================================================
-- ACCESS
-- ============================================================
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Finance readers read bank_accounts" ON public.bank_accounts;
CREATE POLICY "Finance readers read bank_accounts" ON public.bank_accounts
    FOR SELECT TO authenticated USING (public.has_role('owner', 'accounts'));

DROP POLICY IF EXISTS "Owners manage bank_accounts" ON public.bank_accounts;
CREATE POLICY "Owners manage bank_accounts" ON public.bank_accounts
    FOR ALL TO authenticated USING (public.has_role('owner')) WITH CHECK (public.has_role('owner'));

DROP POLICY IF EXISTS "Finance readers read bank_transactions" ON public.bank_transactions;
CREATE POLICY "Finance readers read bank_transactions" ON public.bank_transactions
    FOR SELECT TO authenticated USING (public.has_role('owner', 'accounts'));

DROP POLICY IF EXISTS "Owners manage bank_transactions" ON public.bank_transactions;
CREATE POLICY "Owners manage bank_transactions" ON public.bank_transactions
    FOR ALL TO authenticated USING (public.has_role('owner')) WITH CHECK (public.has_role('owner'));

-- Bank data is financial, so every change is audit-logged like invoices and expenses.
DROP TRIGGER IF EXISTS audit_bank_accounts ON public.bank_accounts;
CREATE TRIGGER audit_bank_accounts AFTER INSERT OR UPDATE OR DELETE ON public.bank_accounts
    FOR EACH ROW EXECUTE FUNCTION public.record_audit();

DROP TRIGGER IF EXISTS audit_bank_transactions ON public.bank_transactions;
CREATE TRIGGER audit_bank_transactions AFTER INSERT OR UPDATE OR DELETE ON public.bank_transactions
    FOR EACH ROW EXECUTE FUNCTION public.record_audit();


-- ============================================================
-- ACCOUNT BALANCES
-- ============================================================
-- One row per account: the balance worked out from its lines, and the last balance the bank printed, so the two can be compared.
CREATE OR REPLACE VIEW public.bank_account_balances AS
SELECT
    a.id AS account_id,
    a.opening_balance_paise,
    COALESCE(SUM(t.credit_paise), 0)::BIGINT AS credits_paise,
    COALESCE(SUM(t.debit_paise), 0)::BIGINT AS debits_paise,
    (a.opening_balance_paise + COALESCE(SUM(t.credit_paise), 0) - COALESCE(SUM(t.debit_paise), 0))::BIGINT AS balance_paise,
    COUNT(t.id)::INTEGER AS line_count,
    COUNT(t.id) FILTER (
        WHERE num_nonnulls(t.expense_id, t.capital_inflow_id, t.ledger_entry_id, t.payment_id, t.transfer_id) = 0
    )::INTEGER AS unmatched_count,
    MAX(t.txn_date) AS last_txn_date,
    (
        SELECT l.statement_balance_paise
        FROM public.bank_transactions l
        WHERE l.account_id = a.id AND l.statement_balance_paise IS NOT NULL
        ORDER BY l.txn_date DESC, l.line_no DESC
        LIMIT 1
    ) AS statement_balance_paise
FROM public.bank_accounts a
LEFT JOIN public.bank_transactions t ON t.account_id = a.id
GROUP BY a.id, a.opening_balance_paise;

-- security_invoker so the view respects the reader's RLS, like every other view.
ALTER VIEW public.bank_account_balances SET (security_invoker = true);


-- ============================================================
-- CUSTOMER RECEIPTS WITHOUT AN INVOICE
-- ============================================================
-- Money from a customer that has no invoice in the ERP is recorded as a manual ledger entry with its own category, so it is told apart from other money in.
ALTER TABLE public.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_category_check;
ALTER TABLE public.ledger_entries ADD CONSTRAINT ledger_entries_category_check
    CHECK (category IN ('opening_balance', 'bank_charges', 'owner_drawings', 'loan_repayment', 'interest', 'refund', 'customer_receipt', 'other'));


-- ============================================================
-- EXPENSE CATEGORIES FOR BANK SPENDING
-- ============================================================
INSERT INTO public.expense_categories (name, sort_order) VALUES
    ('Salaries', 11),
    ('Bank Charges', 12),
    ('Digital Agency & Retainers', 13),
    ('Exhibitions & Trade Shows', 14),
    ('Software & Subscriptions', 15),
    ('Imports & Foreign Suppliers', 16)
ON CONFLICT (name) DO NOTHING;
