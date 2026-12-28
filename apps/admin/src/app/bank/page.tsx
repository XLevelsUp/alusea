import Link from "next/link";
import { AlertTriangleIcon, CheckCircle2Icon, PlusIcon } from "lucide-react";
import { FormDialog } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/session";
import { isOwnerLevel } from "@/lib/auth/roles";
import { BANK_ACCOUNT_TYPES, maskAccountNumber } from "@/lib/erp/bank";
import { formatPaise } from "@/lib/erp/money";
import { createClient } from "@/lib/supabase/server";
import InfoTip from "@/components/InfoTip";
import { Tile, formatDate } from "@/app/finances/parts";
import { AccountForm } from "./BankForms";
import type { AccountSummary } from "./types";

const typeLabel = (value: string) => BANK_ACCOUNT_TYPES.find((type) => type.value === value)?.label ?? value;

export default async function BankPage() {
  const profile = await requireRole("owner", "accounts");
  const canEdit = isOwnerLevel(profile.role);
  const supabase = await createClient();

  const [{ data: accounts, error }, { data: balances }] = await Promise.all([
    supabase.from("bank_accounts").select("*").order("is_active", { ascending: false }).order("name"),
    supabase.from("bank_account_balances").select("*"),
  ]);

  const balanceOf = new Map((balances ?? []).map((row) => [row.account_id, row]));
  const rows: AccountSummary[] = (accounts ?? []).map((account) => {
    const b = balanceOf.get(account.id);
    return {
      ...account,
      credits_paise: b?.credits_paise ?? 0,
      debits_paise: b?.debits_paise ?? 0,
      balance_paise: b?.balance_paise ?? account.opening_balance_paise,
      statement_balance_paise: b?.statement_balance_paise ?? null,
      line_count: b?.line_count ?? 0,
      unmatched_count: b?.unmatched_count ?? 0,
      last_txn_date: b?.last_txn_date ?? null,
    };
  });

  const active = rows.filter((row) => row.is_active);
  const total = active.reduce((sum, row) => sum + row.balance_paise, 0);
  const unmatched = active.reduce((sum, row) => sum + row.unmatched_count, 0);

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto w-full">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-matte-black">Bank Accounts</h1>
          <p className="text-gray-500 mt-2">
            Every account, its balance and its statement, with each line matched to the expense or receipt it belongs to.
            {!canEdit && " You can view everything here; only an owner can make changes."}
          </p>
        </div>
        {canEdit && (
          <FormDialog
            title="Add a bank account"
            trigger={
              <Button type="button" variant="brand">
                <PlusIcon aria-hidden="true" />
                Add Account
              </Button>
            }
          >
            <AccountForm />
          </FormDialog>
        )}
      </div>

      {error && (
        <p role="alert" className="mb-6 text-sm text-destructive">
          Bank accounts could not be loaded. If the bank migration has not been run yet, run it first. ({error.message})
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
        {/* The total is shown with each account's share, so it is clear how much sits in which bank. */}
        <Card className="lg:col-span-1">
          <CardContent>
            <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Total in the bank
              <InfoTip label="Total in the bank">The balance of every active account added together, each worked out from its statement lines.</InfoTip>
            </p>
            <p className={`mt-2 text-2xl font-bold ${total < 0 ? "text-red-600" : "text-matte-black"}`}>{formatPaise(total)}</p>
            {active.length > 0 && (
              <ul className="mt-4 space-y-2 border-t pt-3">
                {active.map((row) => (
                  <li key={row.id}>
                    <Link href={`/bank/${row.id}`} className="flex items-baseline justify-between gap-3 text-sm hover:text-[#A67C52]">
                      <span className="text-gray-700">
                        {row.name}
                        <span className="ml-1 text-xs text-gray-500">{row.bank_name}</span>
                      </span>
                      <span className={`font-semibold ${row.balance_paise < 0 ? "text-red-600" : "text-gray-900"}`}>{formatPaise(row.balance_paise)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Tile label="Money in" paise={active.reduce((sum, row) => sum + row.credits_paise, 0)} tone="good" note="Every credit on the statements" />
        <Tile label="Money out" paise={active.reduce((sum, row) => sum + row.debits_paise, 0)} tone="bad" note={unmatched ? `${unmatched} lines need attention` : "Every line is matched"} />
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent>
            <p className="text-sm text-gray-500">No bank account has been added yet.</p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {rows.map((row) => {
            // The balance worked out from the lines should equal the last balance the bank printed.
            const checked = row.statement_balance_paise !== null;
            const agrees = checked && row.statement_balance_paise === row.balance_paise;
            return (
              <li key={row.id}>
                <Link href={`/bank/${row.id}`} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2">
                  <Card className={`h-full transition-shadow hover:shadow-md ${row.is_active ? "" : "opacity-60"}`}>
                    <CardContent>
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-lg font-bold text-matte-black">{row.name}</p>
                          <p className="text-sm text-gray-500">
                            {row.bank_name} · {typeLabel(row.account_type)}
                            {!row.is_active && " · Closed"}
                          </p>
                        </div>
                        <p className={`text-2xl font-bold ${row.balance_paise < 0 ? "text-red-600" : "text-matte-black"}`}>{formatPaise(row.balance_paise)}</p>
                      </div>
                      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                        <div>
                          <dt className="text-xs uppercase tracking-wider text-gray-500">Account no.</dt>
                          <dd className="font-medium text-gray-900">{row.account_number ? maskAccountNumber(row.account_number) : "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-wider text-gray-500">IFSC</dt>
                          <dd className="font-medium text-gray-900">{row.ifsc || "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-wider text-gray-500">Lines</dt>
                          <dd className="font-medium text-gray-900">
                            {row.line_count}
                            {row.unmatched_count > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2 text-xs text-amber-800">{row.unmatched_count} need attention</span>}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-wider text-gray-500">Last movement</dt>
                          <dd className="font-medium text-gray-900">{row.last_txn_date ? formatDate(row.last_txn_date) : "—"}</dd>
                        </div>
                      </dl>
                      {checked && (
                        <p className={`mt-5 flex items-center gap-2 text-xs ${agrees ? "text-green-700" : "text-amber-700"}`}>
                          {agrees ? <CheckCircle2Icon className="size-4" aria-hidden="true" /> : <AlertTriangleIcon className="size-4" aria-hidden="true" />}
                          {agrees
                            ? "Agrees with the bank statement"
                            : `Bank statement shows ${formatPaise(row.statement_balance_paise ?? 0)}, ${formatPaise(Math.abs((row.statement_balance_paise ?? 0) - row.balance_paise))} apart`}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
