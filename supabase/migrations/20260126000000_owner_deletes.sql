-- Lets an owner delete a wrong entry in one step: an approved expense, or a payroll run in any status.
-- Accounts, HR and staff keep their existing, narrower delete rights. The app asks for confirmation before every delete.
-- Payslips go with their run: the payslip guard only blocks changes while the run exists, and during this delete it is already gone.
-- A bank line matched to a deleted record keeps its place on the statement and shows as needing attention.

DROP POLICY IF EXISTS "Owners delete any expense" ON public.expenses;
CREATE POLICY "Owners delete any expense" ON public.expenses
    FOR DELETE TO authenticated USING (public.has_role('owner'));

DROP POLICY IF EXISTS "Owners delete any payroll run" ON public.payroll_runs;
CREATE POLICY "Owners delete any payroll run" ON public.payroll_runs
    FOR DELETE TO authenticated USING (public.has_role('owner'));
