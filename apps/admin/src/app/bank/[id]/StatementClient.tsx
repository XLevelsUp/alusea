"use client";

import { toast } from "sonner";
import { useMemo } from "react";
import Link from "next/link";
import { ArrowLeftIcon, CheckIcon, DownloadIcon, Link2Icon, PencilIcon, PlusIcon, SparklesIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { useConfirm } from "@/components/ConfirmProvider";
import DeleteButton from "@/components/DeleteButton";
import { FormDialog } from "@/components/FormDialog";
import Pagination from "@/components/Pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useActionRunner } from "@/hooks/use-action";
import { usePaged } from "@/hooks/use-paged";
import { useUrlState } from "@/hooks/use-url-state";
import { BANK_ACCOUNT_TYPES, MATCH_LABELS, maskAccountNumber, withBalance, type MatchKind } from "@/lib/erp/bank";
import { suggestMatches } from "@/lib/erp/bankImport";
import { formatPaise, paiseToRupeeString } from "@/lib/erp/money";
import { Empty, Section, TH, Tile, downloadCsv, formatDate } from "@/app/finances/parts";
import { deleteBankAccount, deleteBankLine, matchBankLine } from "../actions";
import ImportStatement from "./ImportStatement";
import { AccountForm, LineForm, MatchForm } from "../BankForms";
import type { AccountOption, BankAccountRow, MatchCandidate, Option, StatementLine } from "../types";

const MATCH_TONE: Record<MatchKind, string> = {
  expense: "bg-red-50 text-red-700",
  capital: "bg-green-50 text-green-700",
  ledger: "bg-blue-50 text-blue-700",
  payment: "bg-green-50 text-green-700",
  transfer: "bg-gray-100 text-gray-700",
  unmatched: "bg-amber-100 text-amber-800",
};

const monthKey = (date: string) => date.slice(0, 7);
const monthLabel = (key: string) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

export default function StatementClient({
  account,
  lines,
  candidates,
  otherAccounts,
  categories,
  parties,
  canEdit,
}: {
  account: BankAccountRow;
  lines: StatementLine[];
  candidates: MatchCandidate[];
  otherAccounts: AccountOption[];
  categories: Option[];
  parties: Option[];
  canEdit: boolean;
}) {
  // Kept in the address, so opening a matched expense and pressing Back returns to the same filtered statement.
  const [month, setMonth] = useUrlState<string>("month", "all");
  const [match, setMatch] = useUrlState<string>("match", "all", { allowed: ["all", ...Object.keys(MATCH_LABELS)] });
  const [direction, setDirection] = useUrlState<string>("money", "all", { allowed: ["all", "in", "out"] });
  const [query, setQuery] = useUrlState<string>("search", "");
  const { run, isPending, error } = useActionRunner();
  const confirm = useConfirm();

  // The balance runs over every line, so it is the real position after each one; filters only choose which lines to show.
  const withBalances = useMemo(() => withBalance(lines, account.opening_balance_paise), [lines, account.opening_balance_paise]);
  const months = useMemo(() => [...new Set(lines.map((line) => monthKey(line.txn_date)))].sort().reverse(), [lines]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return withBalances
      .filter((line) => month === "all" || monthKey(line.txn_date) === month)
      .filter((line) => match === "all" || line.match === match)
      .filter((line) => direction === "all" || (direction === "in" ? line.credit_paise > 0 : line.debit_paise > 0))
      .filter(
        (line) =>
          !needle ||
          line.description.toLowerCase().includes(needle) ||
          line.reference.toLowerCase().includes(needle) ||
          line.matchLabel.toLowerCase().includes(needle) ||
          line.notes.toLowerCase().includes(needle)
      )
      .reverse();
  }, [withBalances, month, match, direction, query]);

  const totalIn = withBalances.reduce((sum, line) => sum + line.credit_paise, 0);
  const totalOut = withBalances.reduce((sum, line) => sum + line.debit_paise, 0);
  const balance = account.opening_balance_paise + totalIn - totalOut;
  const lastPrinted = [...withBalances].reverse().find((line) => line.statement_balance_paise !== null)?.statement_balance_paise ?? null;
  const unmatched = lines.filter((line) => line.match === "unmatched").length;
  const shownIn = visible.reduce((sum, line) => sum + line.credit_paise, 0);
  const shownOut = visible.reduce((sum, line) => sum + line.debit_paise, 0);

  const paged = usePaged(visible, [month, match, direction, query].join("|"));

  function exportCsv() {
    downloadCsv(
      `${account.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-statement.csv`,
      ["Date", "Description", "Reference", "Cheque no.", "Matched to", "Money in", "Money out", "Balance", "Bank balance", "Notes"],
      visible.map((line) => [
        line.txn_date,
        line.description,
        line.reference,
        line.cheque_number,
        `${MATCH_LABELS[line.match]}${line.match === "unmatched" ? "" : `: ${line.matchLabel}`}`,
        line.credit_paise ? paiseToRupeeString(line.credit_paise) : "",
        line.debit_paise ? paiseToRupeeString(line.debit_paise) : "",
        paiseToRupeeString(line.balancePaise),
        line.statement_balance_paise === null ? "" : paiseToRupeeString(line.statement_balance_paise),
        line.notes,
      ])
    );
  }

  function form(line: StatementLine) {
    const formData = new FormData();
    formData.set("id", line.id);
    formData.set("account_id", account.id);
    return formData;
  }

  async function remove(line: StatementLine) {
    const ok = await confirm({
      title: "Delete this statement line?",
      description:
        line.match === "unmatched"
          ? "It is removed from this account's statement."
          : `Only the line is removed. The ${MATCH_LABELS[line.match].toLowerCase()} it was matched to stays in the ERP; delete that separately if it is wrong.`,
      confirmLabel: "Delete",
    });
    if (ok) run(deleteBankLine, form(line)).then((result) => result.ok && toast.success("Line deleted"));
  }

  // For each line needing attention, the record of the same amount closest in date: offered for a one-click confirm.
  const suggestions = useMemo(() => {
    const open = lines.filter((line) => line.match === "unmatched");
    const chosen = suggestMatches(open, candidates);
    return open.filter((line) => chosen.has(line.id)).map((line) => ({ line, candidate: chosen.get(line.id)! }));
  }, [lines, candidates]);

  function confirmMatch(line: StatementLine, candidate: MatchCandidate) {
    const formData = form(line);
    formData.set("record", candidate.value);
    return run(matchBankLine, formData);
  }

  async function confirmAll() {
    let matched = 0;
    for (const { line, candidate } of suggestions) {
      const result = await confirmMatch(line, candidate);
      if (!result.ok) break;
      matched++;
    }
    if (matched) toast.success(`${matched} ${matched === 1 ? "line" : "lines"} matched`);
  }

  const typeLabel = BANK_ACCOUNT_TYPES.find((type) => type.value === account.account_type)?.label ?? account.account_type;

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto w-full">
      <Link href="/bank" className="mb-4 inline-flex items-center gap-2 text-sm text-gray-500 hover:text-[#A67C52]">
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        All bank accounts
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-matte-black">{account.name}</h1>
          <p className="text-gray-500 mt-2">
            {account.bank_name} · {typeLabel}
            {account.account_number && ` · A/C ${maskAccountNumber(account.account_number)}`}
            {account.ifsc && ` · IFSC ${account.ifsc}`}
            {account.branch && ` · ${account.branch}`}
            {!account.is_active && " · Closed"}
          </p>
          {account.account_holder && <p className="text-sm text-gray-500">Account holder: {account.account_holder}</p>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-3">
            <FormDialog
              title="Add a statement line"
              description="One line from the bank statement, recorded together with the expense or receipt it stands for."
              trigger={
                <Button type="button" variant="brand">
                  <PlusIcon aria-hidden="true" />
                  Add Line
                </Button>
              }
            >
              <LineForm accountId={account.id} otherAccounts={otherAccounts} categories={categories} parties={parties} />
            </FormDialog>
            <FormDialog
              title="Import a bank statement"
              description="Upload the statement file from net banking; its lines are added here, ready to match."
              trigger={
                <Button type="button" variant="outline">
                  <UploadIcon aria-hidden="true" />
                  Import Statement
                </Button>
              }
            >
              <ImportStatement accountId={account.id} existing={lines} />
            </FormDialog>
            <FormDialog
              title="Edit bank account"
              trigger={
                <Button type="button" variant="outline">
                  <PencilIcon aria-hidden="true" />
                  Edit Account
                </Button>
              }
            >
              <AccountForm initialData={account} />
            </FormDialog>
            <DeleteButton id={account.id} itemLabel="bank account" name={account.name} deleteAction={deleteBankAccount} redirectTo="/bank" size="lg" />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Tile label="Balance" info="The opening balance plus every credit, minus every debit, on this account's statement." paise={balance} tone={balance < 0 ? "bad" : undefined} note={`Opening ${formatPaise(account.opening_balance_paise)} on ${formatDate(account.opening_date)}`} />
        <Tile label="Money in" paise={totalIn} tone="good" note={`${lines.filter((line) => line.credit_paise > 0).length} credits`} />
        <Tile label="Money out" paise={totalOut} tone="bad" note={`${lines.filter((line) => line.debit_paise > 0).length} debits`} />
        <Tile
          label="Bank statement balance"
          paise={lastPrinted ?? balance}
          tone={lastPrinted !== null && lastPrinted !== balance ? "warn" : undefined}
          note={
            lastPrinted === null
              ? "No printed balance recorded"
              : lastPrinted === balance
                ? "Agrees with the lines above"
                : `${formatPaise(Math.abs(lastPrinted - balance))} apart from the lines above`
          }
        />
      </div>

      {unmatched > 0 && (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>{unmatched} {unmatched === 1 ? "line needs" : "lines need"} attention.</strong> {unmatched === 1 ? "It is" : "They are"} not joined to an expense, receipt or transfer yet, so {unmatched === 1 ? "it does" : "they do"} not count in Finances. Use <strong>Match</strong> on {unmatched === 1 ? "it" : "each one"}{canEdit && suggestions.length > 0 ? ", or confirm the suggestions below" : ""}.
        </p>
      )}

      {canEdit && suggestions.length > 0 && (
        <Section
          title="Suggested matches"
          description="Each line is paired with a record of the same amount and closest date. Check and confirm; nothing is joined until you do."
          action={
            <Button type="button" variant="brand" size="sm" disabled={isPending} onClick={confirmAll}>
              <SparklesIcon aria-hidden="true" />
              Confirm all {suggestions.length}
            </Button>
          }
        >
          <ul className="divide-y">
            {suggestions.map(({ line, candidate }) => (
              <li key={line.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
                <span className="min-w-56 flex-1">
                  <span className="block text-sm font-medium text-gray-900">{line.description}</span>
                  <span className="block text-xs text-gray-500">
                    {formatDate(line.txn_date)} · {line.debit_paise ? `out ${formatPaise(line.debit_paise)}` : `in ${formatPaise(line.credit_paise)}`}
                  </span>
                </span>
                <span className="min-w-56 flex-1">
                  <span className="block text-xs uppercase tracking-wider text-gray-500">Looks like</span>
                  <span className="block text-sm text-gray-900">{candidate.label}</span>
                  <span className="block text-xs text-gray-500">{candidate.detail}</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => confirmMatch(line, candidate).then((result) => result.ok && toast.success("Line matched"))}
                >
                  <CheckIcon aria-hidden="true" />
                  Confirm
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}

      <Card className="mb-6">
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="text-sm font-medium">
            <span className="block mb-2">Month</span>
            <NativeSelect value={month} onChange={(e) => setMonth(e.target.value)}>
              <NativeSelectOption value="all">All months</NativeSelectOption>
              {months.map((key) => (
                <NativeSelectOption key={key} value={key}>
                  {monthLabel(key)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label className="text-sm font-medium">
            <span className="block mb-2">Matched to</span>
            <NativeSelect value={match} onChange={(e) => setMatch(e.target.value)}>
              <NativeSelectOption value="all">Everything</NativeSelectOption>
              {(Object.keys(MATCH_LABELS) as MatchKind[]).map((key) => (
                <NativeSelectOption key={key} value={key}>
                  {MATCH_LABELS[key]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label className="text-sm font-medium">
            <span className="block mb-2">Money</span>
            <NativeSelect value={direction} onChange={(e) => setDirection(e.target.value)}>
              <NativeSelectOption value="all">In and out</NativeSelectOption>
              <NativeSelectOption value="in">Money in</NativeSelectOption>
              <NativeSelectOption value="out">Money out</NativeSelectOption>
            </NativeSelect>
          </label>
          <label className="text-sm font-medium">
            <span className="block mb-2">Search</span>
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Description, reference…" />
          </label>
          <Button type="button" size="lg" variant="outline" onClick={exportCsv} disabled={visible.length === 0}>
            <DownloadIcon aria-hidden="true" />
            Export CSV
          </Button>
        </CardContent>
      </Card>

      <Section title="Statement" description={`${visible.length} lines · in ${formatPaise(shownIn)} · out ${formatPaise(shownOut)}`}>
        {visible.length === 0 ? (
          <Empty>{lines.length === 0 ? "No statement lines yet." : "No line matches these filters."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className={TH}>Date</th>
                  <th className={TH}>Description</th>
                  <th className={`${TH} hidden lg:table-cell w-56`}>Matched to</th>
                  <th className={`${TH} text-right`}>Money in</th>
                  <th className={`${TH} text-right`}>Money out</th>
                  <th className={`${TH} text-right`}>Balance</th>
                  {canEdit && <th className={`${TH} text-right`}>Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paged.pageRows.map((line) => {
                  const badge = (
                    <span className={`inline-block max-w-[13rem] rounded-md px-2 py-1 text-xs font-medium leading-snug ${MATCH_TONE[line.match]}`}>
                      {line.match === "unmatched" ? MATCH_LABELS.unmatched : line.matchLabel}
                    </span>
                  );
                  const lineCandidates = candidates.filter(
                    (candidate) => candidate.amount_paise === (line.debit_paise || line.credit_paise) && candidate.direction === (line.debit_paise > 0 ? "out" : "in")
                  );
                  return (
                    <tr key={line.id} className="hover:bg-gray-50/50 transition-colors align-top">
                      <td className="p-4 text-sm text-gray-600 whitespace-nowrap">{formatDate(line.txn_date)}</td>
                      <td className="p-4 min-w-48">
                        <span className="block text-sm font-medium text-gray-900 [overflow-wrap:anywhere]">{line.description}</span>
                        {(line.reference || line.cheque_number) && (
                          <span className="block text-xs text-gray-500">
                            {line.reference && `Ref ${line.reference}`}
                            {line.reference && line.cheque_number && " · "}
                            {line.cheque_number && `Cheque ${line.cheque_number}`}
                          </span>
                        )}
                        {line.notes && <span className="block text-xs text-gray-500">{line.notes}</span>}
                        {/* The Matched to column is hidden on smaller screens, so the badge is shown here instead. */}
                        <span className="mt-2 block lg:hidden">{line.matchHref ? <Link href={line.matchHref}>{badge}</Link> : badge}</span>
                      </td>
                      <td className="p-4 hidden lg:table-cell">{line.matchHref ? <Link href={line.matchHref} className="hover:opacity-80">{badge}</Link> : badge}</td>
                      <td className="p-4 text-sm text-right text-green-700 font-semibold whitespace-nowrap">{line.credit_paise ? formatPaise(line.credit_paise) : ""}</td>
                      <td className="p-4 text-sm text-right text-red-600 font-semibold whitespace-nowrap">{line.debit_paise ? formatPaise(line.debit_paise) : ""}</td>
                      <td className="p-4 text-sm text-right whitespace-nowrap">
                        <span className={line.balancePaise < 0 ? "text-red-600" : "text-gray-900"}>{formatPaise(line.balancePaise)}</span>
                        {line.statement_balance_paise !== null && line.statement_balance_paise !== line.balancePaise && (
                          <span className="block text-xs text-amber-700">Bank: {formatPaise(line.statement_balance_paise)}</span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="p-4 text-right whitespace-nowrap space-x-2">
                          {/* An unmatched line is matched with the chain; a matched one is changed with the pencil, which re-matches it in one step. */}
                          <FormDialog
                            title={line.match === "unmatched" ? "Match this line" : "Change what this line is"}
                            description={`${line.description} · ${formatPaise(line.debit_paise || line.credit_paise)}${line.match === "unmatched" ? "" : ` · now: ${line.matchLabel}`}`}
                            size="lg"
                            trigger={
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`${line.match === "unmatched" ? "Match" : "Change what this line is matched to:"} ${line.description}`}
                                className={line.match === "unmatched" ? "border-amber-300 text-amber-800 hover:bg-amber-50" : ""}
                              >
                                {line.match === "unmatched" ? <Link2Icon aria-hidden="true" /> : <PencilIcon aria-hidden="true" />}
                                {line.match === "unmatched" ? "Match" : "Change"}
                              </Button>
                            }
                          >
                            <MatchForm lineId={line.id} accountId={account.id} candidates={lineCandidates} />
                          </FormDialog>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending}
                            aria-label={`Delete ${line.description}`}
                            onClick={() => remove(line)}
                            className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                          >
                            <Trash2Icon aria-hidden="true" />
                            Delete
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={paged.page} total={paged.total} noun="lines" onPage={paged.setPage} />
      </Section>
    </div>
  );
}
