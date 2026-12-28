-- Customer receipts without an invoice (approved ledger entries in the customer_receipt category) now count as client income:
-- in collections by month (the dashboard's "Collected"), in each client's collected total, and as revenue in profit and loss.
-- A receipt has no GST breakdown, so all of it counts as revenue; revenue_monthly and the GST summary stay invoice-only.
-- Only views change here; no data is touched.

-- ============================================================
-- CUSTOMER RECEIPTS BY MONTH
-- ============================================================
CREATE OR REPLACE VIEW public.customer_receipts_monthly AS
SELECT
    date_trunc('month', l.entry_date)::DATE AS period_month,
    COUNT(*)::INTEGER AS receipt_count,
    SUM(l.amount_paise)::BIGINT AS receipts_paise
FROM public.ledger_entries l
WHERE l.category = 'customer_receipt' AND l.direction = 'in' AND l.status = 'approved'
GROUP BY 1;

ALTER VIEW public.customer_receipts_monthly SET (security_invoker = true);


-- ============================================================
-- COLLECTIONS BY MONTH
-- ============================================================
-- Money actually received from customers: invoice payments plus receipts that had no invoice.
CREATE OR REPLACE VIEW public.collections_monthly AS
SELECT
    period_month,
    SUM(item_count)::INTEGER AS payment_count,
    SUM(amount_paise)::BIGINT AS collected_paise
FROM (
    SELECT date_trunc('month', p.paid_on)::DATE AS period_month, COUNT(*) AS item_count, SUM(p.amount_paise) AS amount_paise
    FROM public.payments p
    GROUP BY 1
    UNION ALL
    SELECT period_month, receipt_count, receipts_paise
    FROM public.customer_receipts_monthly
) collected
GROUP BY period_month;

ALTER VIEW public.collections_monthly SET (security_invoker = true);


-- ============================================================
-- PROFIT AND LOSS
-- ============================================================
-- Revenue is invoiced revenue net of output GST, plus customer receipts that had no invoice (in full, as they carry no GST breakdown).
-- receipts_paise, the receipt part of revenue, is added as the last column so the earlier columns keep their order.
CREATE OR REPLACE VIEW public.profit_and_loss_monthly AS
WITH months AS (
    SELECT period_month FROM public.revenue_monthly
    UNION
    SELECT period_month FROM public.expense_monthly_summary
    UNION
    SELECT period_month FROM public.payroll_monthly
    UNION
    SELECT period_month FROM public.customer_receipts_monthly
),
expenses AS (
    SELECT
        period_month,
        SUM(total_paise)::BIGINT AS gross_paise,
        SUM(tax_paise)::BIGINT AS tax_paise
    FROM public.expense_monthly_summary
    GROUP BY 1
),
payroll AS (
    SELECT period_month, SUM(payroll_paise)::BIGINT AS payroll_paise
    FROM public.payroll_monthly
    GROUP BY 1
)
SELECT
    m.period_month,
    (COALESCE(r.net_revenue_paise, 0) + COALESCE(c.receipts_paise, 0))::BIGINT AS revenue_paise,
    COALESCE(r.output_tax_paise, 0) AS output_tax_paise,
    COALESCE(e.gross_paise - e.tax_paise, 0) AS expenses_paise,
    COALESCE(e.tax_paise, 0) AS input_tax_paise,
    COALESCE(p.payroll_paise, 0) AS payroll_paise,
    (COALESCE(r.net_revenue_paise, 0)
        + COALESCE(c.receipts_paise, 0)
        - COALESCE(e.gross_paise - e.tax_paise, 0)
        - COALESCE(p.payroll_paise, 0))::BIGINT AS profit_paise,
    COALESCE(c.receipts_paise, 0)::BIGINT AS receipts_paise
FROM months m
LEFT JOIN public.revenue_monthly r ON r.period_month = m.period_month
LEFT JOIN public.customer_receipts_monthly c ON c.period_month = m.period_month
LEFT JOIN expenses e ON e.period_month = m.period_month
LEFT JOIN payroll p ON p.period_month = m.period_month;

ALTER VIEW public.profit_and_loss_monthly SET (security_invoker = true);


-- ============================================================
-- PARTY FINANCIAL SUMMARY
-- ============================================================
-- A client's collected total now includes their receipts without an invoice; receipts_paise shows that part on its own.
CREATE OR REPLACE VIEW public.party_financial_summary AS
SELECT
    p.id AS party_id,
    COALESCE(inv.invoice_count, 0)::INTEGER AS invoice_count,
    COALESCE(inv.invoiced_paise, 0)::BIGINT AS invoiced_paise,
    (COALESCE(inv.collected_paise, 0) + COALESCE(rc.receipts_paise, 0))::BIGINT AS collected_paise,
    COALESCE(inv.outstanding_paise, 0)::BIGINT AS outstanding_paise,
    COALESCE(ce.expense_count, 0)::INTEGER AS client_expense_count,
    COALESCE(ce.expense_paise, 0)::BIGINT AS client_expense_paise,
    COALESCE(ve.expense_count, 0)::INTEGER AS vendor_expense_count,
    COALESCE(ve.expense_paise, 0)::BIGINT AS vendor_expense_paise,
    COALESCE(rc.receipts_paise, 0)::BIGINT AS receipts_paise
FROM public.parties p
LEFT JOIN (
    SELECT
        party_id,
        COUNT(*) AS invoice_count,
        SUM(total_paise) AS invoiced_paise,
        SUM(paid_paise) AS collected_paise,
        SUM(balance_paise) AS outstanding_paise
    FROM public.invoice_balances
    WHERE status = 'issued'
    GROUP BY party_id
) inv ON inv.party_id = p.id
LEFT JOIN (
    SELECT client_id, COUNT(*) AS expense_count, SUM(amount_paise) AS expense_paise
    FROM public.expenses
    WHERE status = 'approved' AND client_id IS NOT NULL
    GROUP BY client_id
) ce ON ce.client_id = p.id
LEFT JOIN (
    SELECT party_id, COUNT(*) AS expense_count, SUM(amount_paise) AS expense_paise
    FROM public.expenses
    WHERE status = 'approved' AND party_id IS NOT NULL
    GROUP BY party_id
) ve ON ve.party_id = p.id
LEFT JOIN (
    SELECT party_id, SUM(amount_paise) AS receipts_paise
    FROM public.ledger_entries
    WHERE category = 'customer_receipt' AND direction = 'in' AND status = 'approved' AND party_id IS NOT NULL
    GROUP BY party_id
) rc ON rc.party_id = p.id;

ALTER VIEW public.party_financial_summary SET (security_invoker = true);
