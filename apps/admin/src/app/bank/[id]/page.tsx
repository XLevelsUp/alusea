import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { isOwnerLevel } from "@/lib/auth/roles";
import { MATCH_LABELS, matchKindOf } from "@/lib/erp/bank";
import { fetchAll } from "@/lib/erp/fetchAll";
import { LEDGER_CATEGORIES } from "@/lib/erp/finance";
import { formatPaise } from "@/lib/erp/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/app/finances/parts";
import StatementClient from "./StatementClient";
import type { BankAccountRow, MatchCandidate, StatementLine } from "../types";

const ledgerLabel = (value: string) => LEDGER_CATEGORIES.find((category) => category.value === value)?.label ?? value;

export default async function BankAccountPage(props: { params: Promise<{ id: string }> }) {
  const profile = await requireRole("owner", "accounts");
  const canEdit = isOwnerLevel(profile.role);
  const { id } = await props.params;
  const supabase = await createClient();

  const { data: account } = await supabase.from("bank_accounts").select("*").eq("id", id).maybeSingle();
  if (!account) notFound();

  const [
    { data: lines },
    { data: allAccounts },
    { data: allLinks },
    { data: categories },
    { data: parties },
    { data: expenses },
    { data: capital },
    { data: ledger },
    { data: payments },
    { data: invoices },
  ] = await Promise.all([
    fetchAll((first, last) => supabase.from("bank_transactions").select("*").eq("account_id", id).order("txn_date").order("line_no").order("id").range(first, last)),
    supabase.from("bank_accounts").select("id, name, is_active").order("name"),
    // Every line's matches across all accounts, so a record already matched elsewhere is not offered again.
    fetchAll((first, last) =>
      supabase
        .from("bank_transactions")
        .select("id, account_id, txn_date, description, debit_paise, credit_paise, expense_id, capital_inflow_id, ledger_entry_id, payment_id, transfer_id")
        .order("id")
        .range(first, last)
    ),
    supabase.from("expense_categories").select("id, name, is_active").order("sort_order"),
    fetchAll((first, last) => supabase.from("parties").select("id, name, is_active").order("name").order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("expenses").select("id, spent_on, description, amount_paise, category_id, party_id").eq("status", "approved").order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("capital_inflows").select("id, received_on, source, amount_paise").order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("ledger_entries").select("id, entry_date, direction, category, description, amount_paise").eq("status", "approved").order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("payments").select("id, paid_on, amount_paise, invoice_id").order("id").range(first, last)),
    fetchAll((first, last) => supabase.from("invoices").select("id, invoice_number, party_id").order("id").range(first, last)),
  ]);

  const accountName = new Map((allAccounts ?? []).map((row) => [row.id, row.name]));
  const categoryName = new Map((categories ?? []).map((row) => [row.id, row.name]));
  const partyName = new Map((parties ?? []).map((row) => [row.id, row.name]));
  const expenseById = new Map((expenses ?? []).map((row) => [row.id, row]));
  const capitalById = new Map((capital ?? []).map((row) => [row.id, row]));
  const ledgerById = new Map((ledger ?? []).map((row) => [row.id, row]));
  const paymentById = new Map((payments ?? []).map((row) => [row.id, row]));
  const invoiceById = new Map((invoices ?? []).map((row) => [row.id, row]));
  const lineById = new Map((allLinks ?? []).map((row) => [row.id, row]));

  // What each line is matched to, in words, with a link to open it.
  function describe(line: NonNullable<typeof lines>[number]): Pick<StatementLine, "match" | "matchLabel" | "matchHref"> {
    const match = matchKindOf(line);
    if (match === "expense" && line.expense_id) {
      const expense = expenseById.get(line.expense_id);
      const vendor = expense?.party_id ? partyName.get(expense.party_id) : "";
      return { match, matchLabel: `${categoryName.get(expense?.category_id ?? "") ?? "Expense"}${vendor ? ` · ${vendor}` : ""}`, matchHref: `/expenses/${line.expense_id}` };
    }
    if (match === "capital" && line.capital_inflow_id) {
      return { match, matchLabel: `Capital from ${capitalById.get(line.capital_inflow_id)?.source ?? "owner"}`, matchHref: "/finances?tab=capital" };
    }
    if (match === "ledger" && line.ledger_entry_id) {
      return { match, matchLabel: ledgerLabel(ledgerById.get(line.ledger_entry_id)?.category ?? "other"), matchHref: "/finances?tab=ledger" };
    }
    if (match === "payment" && line.payment_id) {
      const invoice = invoiceById.get(paymentById.get(line.payment_id)?.invoice_id ?? "");
      return { match, matchLabel: `Payment for ${invoice?.invoice_number ?? "invoice"}`, matchHref: invoice ? `/invoices/${invoice.id}` : null };
    }
    if (match === "transfer" && line.transfer_id) {
      const other = lineById.get(line.transfer_id);
      const name = other ? accountName.get(other.account_id) : "";
      return { match, matchLabel: `${line.debit_paise > 0 ? "To" : "From"} ${name || "another account"}`, matchHref: other ? `/bank/${other.account_id}` : null };
    }
    return { match, matchLabel: MATCH_LABELS.unmatched, matchHref: null };
  }

  const statement: StatementLine[] = (lines ?? []).map((line) => ({
    id: line.id,
    txn_date: line.txn_date,
    line_no: line.line_no,
    description: line.description,
    reference: line.reference,
    cheque_number: line.cheque_number,
    debit_paise: line.debit_paise,
    credit_paise: line.credit_paise,
    statement_balance_paise: line.statement_balance_paise,
    notes: line.notes,
    ...describe(line),
  }));

  // Records not yet matched to any line, offered when matching an unmatched line of the same amount.
  const taken = (field: "expense_id" | "capital_inflow_id" | "ledger_entry_id" | "payment_id") =>
    new Set((allLinks ?? []).map((row) => row[field]).filter((value): value is string => !!value));
  const takenExpenses = taken("expense_id");
  const takenCapital = taken("capital_inflow_id");
  const takenLedger = taken("ledger_entry_id");
  const takenPayments = taken("payment_id");

  const candidates: MatchCandidate[] = [
    ...(expenses ?? [])
      .filter((row) => !takenExpenses.has(row.id))
      .map((row) => ({
        value: `expense_id:${row.id}`,
        label: `Expense: ${row.description}`,
        date: row.spent_on,
        detail: `${formatDate(row.spent_on)} · ${formatPaise(row.amount_paise)}`,
        direction: "out" as const,
        amount_paise: row.amount_paise,
      })),
    ...(capital ?? [])
      .filter((row) => !takenCapital.has(row.id))
      .map((row) => ({
        value: `capital_inflow_id:${row.id}`,
        label: `Capital from ${row.source}`,
        date: row.received_on,
        detail: `${formatDate(row.received_on)} · ${formatPaise(row.amount_paise)}`,
        direction: "in" as const,
        amount_paise: row.amount_paise,
      })),
    ...(ledger ?? [])
      .filter((row) => !takenLedger.has(row.id))
      .map((row) => ({
        value: `ledger_entry_id:${row.id}`,
        label: `${ledgerLabel(row.category)}: ${row.description}`,
        date: row.entry_date,
        detail: `${formatDate(row.entry_date)} · ${formatPaise(row.amount_paise)}`,
        direction: row.direction,
        amount_paise: row.amount_paise,
      })),
    ...(payments ?? [])
      .filter((row) => !takenPayments.has(row.id))
      .map((row) => ({
        value: `payment_id:${row.id}`,
        label: `Payment for ${invoiceById.get(row.invoice_id)?.invoice_number ?? "invoice"}`,
        date: row.paid_on,
        detail: `${formatDate(row.paid_on)} · ${formatPaise(row.amount_paise)}`,
        direction: "in" as const,
        amount_paise: row.amount_paise,
      })),
    // An unmatched line in another account going the other way can be the other half of a transfer.
    ...(allLinks ?? [])
      .filter((row) => row.account_id !== id && !row.transfer_id && !row.expense_id && !row.capital_inflow_id && !row.ledger_entry_id && !row.payment_id)
      .map((row) => ({
        value: `transfer_id:${row.id}`,
        label: `Transfer ${row.debit_paise > 0 ? "from" : "to"} ${accountName.get(row.account_id) ?? "another account"}: ${row.description}`,
        date: row.txn_date,
        detail: `${formatDate(row.txn_date)} · ${formatPaise(row.debit_paise || row.credit_paise)}`,
        // Money out of the other account is money into this one.
        direction: row.debit_paise > 0 ? ("in" as const) : ("out" as const),
        amount_paise: row.debit_paise || row.credit_paise,
      })),
  ];

  const accountRow: BankAccountRow = {
    id: account.id,
    name: account.name,
    bank_name: account.bank_name,
    account_holder: account.account_holder,
    account_number: account.account_number,
    account_type: account.account_type,
    ifsc: account.ifsc,
    branch: account.branch,
    opening_balance_paise: account.opening_balance_paise,
    opening_date: account.opening_date,
    notes: account.notes,
    is_active: account.is_active,
  };

  return (
    <StatementClient
      account={accountRow}
      lines={statement}
      candidates={candidates}
      otherAccounts={(allAccounts ?? []).filter((row) => row.id !== id && row.is_active).map((row) => ({ id: row.id, name: row.name }))}
      categories={(categories ?? []).filter((row) => row.is_active).map((row) => ({ id: row.id, name: row.name }))}
      parties={(parties ?? []).filter((row) => row.is_active).map((row) => ({ id: row.id, name: row.name }))}
      canEdit={canEdit}
    />
  );
}
