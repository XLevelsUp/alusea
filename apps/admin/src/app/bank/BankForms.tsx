"use client";

import { useState } from "react";
import { FormActions, FormError, SelectField, TextareaField, TextField } from "@/components/form-fields";
import { useFormDone } from "@/components/FormDialog";
import { SearchSelectField } from "@/components/SearchSelect";
import { FieldGroup } from "@/components/ui/field";
import { NativeSelectOption } from "@/components/ui/native-select";
import { useAction } from "@/hooks/use-action";
import type { Action } from "@/lib/actions";
import { BANK_ACCOUNT_TYPES } from "@/lib/erp/bank";
import { todayInIndia } from "@/lib/erp/dates";
import { LEDGER_CATEGORIES } from "@/lib/erp/finance";
import { addBankAccount, addBankLine, matchBankLine, updateBankAccount } from "./actions";
import type { AccountOption, BankAccountRow, MatchCandidate, Option } from "./types";

function useSubmit(action: Action, saved: string) {
  const { run, isPending, error } = useAction(action);
  const done = useFormDone();
  function onSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    run(new FormData(e.currentTarget)).then((result) => {
      if (result.ok) done(saved);
    });
  }
  return { onSubmit, isPending, error };
}

const rupees = (paise: number) => (paise / 100).toFixed(2);

// Adds a bank account or edits one; the opening balance is the balance on the day tracking starts.
export function AccountForm({ initialData }: { initialData?: BankAccountRow }) {
  const { onSubmit, isPending, error } = useSubmit(initialData ? updateBankAccount : addBankAccount, initialData ? "Account updated" : "Account added");

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        {initialData && <input type="hidden" name="id" value={initialData.id} />}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField label="Account name" name="name" required defaultValue={initialData?.name} placeholder="e.g. HDFC Current" />
          <TextField label="Bank" name="bank_name" required defaultValue={initialData?.bank_name} placeholder="e.g. HDFC Bank" />
          <TextField label="Account holder" name="account_holder" defaultValue={initialData?.account_holder} placeholder="e.g. M/S. ALU SEA" />
          <TextField label="Account number" name="account_number" defaultValue={initialData?.account_number} inputMode="numeric" />
          <SelectField label="Account type" name="account_type" required defaultValue={initialData?.account_type ?? "current"}>
            {BANK_ACCOUNT_TYPES.map((type) => (
              <NativeSelectOption key={type.value} value={type.value}>
                {type.label}
              </NativeSelectOption>
            ))}
          </SelectField>
          <TextField label="IFSC" name="ifsc" defaultValue={initialData?.ifsc} placeholder="e.g. HDFC0001234" />
          <TextField label="Branch" name="branch" defaultValue={initialData?.branch} className="sm:col-span-2" />
          <TextField
            label="Opening balance"
            name="opening_balance"
            inputMode="decimal"
            defaultValue={initialData ? rupees(initialData.opening_balance_paise) : "0.00"}
            hint="The balance on the opening date, before any line below"
          />
          <TextField label="Opening date" name="opening_date" type="date" defaultValue={initialData?.opening_date ?? todayInIndia()} />
        </div>
        {initialData && (
          <SelectField label="Status" name="is_active" defaultValue={initialData.is_active ? "on" : "off"}>
            <NativeSelectOption value="on">Active</NativeSelectOption>
            <NativeSelectOption value="off">Closed</NativeSelectOption>
          </SelectField>
        )}
        <TextareaField label="Notes" name="notes" rows={2} defaultValue={initialData?.notes} />
        <FormError error={error} />
        <FormActions isPending={isPending} submitLabel={initialData ? "Save Changes" : "Add Account"} />
      </FieldGroup>
    </form>
  );
}

type RecordAs = "expense" | "capital" | "ledger" | "transfer" | "none";

// Adds one statement line and, with it, the ERP record it stands for.
export function LineForm({
  accountId,
  otherAccounts,
  categories,
  parties,
}: {
  accountId: string;
  otherAccounts: AccountOption[];
  categories: Option[];
  parties: Option[];
}) {
  const { onSubmit, isPending, error } = useSubmit(addBankLine, "Line added");
  const [direction, setDirection] = useState<"in" | "out">("out");
  const [recordAs, setRecordAs] = useState<RecordAs>("expense");

  // What a line can be depends on which way the money went.
  const choices: { value: RecordAs; label: string }[] =
    direction === "out"
      ? [
          { value: "expense", label: "An expense" },
          { value: "ledger", label: "A ledger entry (owner drawings, loan repayment…)" },
          { value: "transfer", label: "A transfer to another of our accounts" },
          { value: "none", label: "Leave it unmatched for now" },
        ]
      : [
          { value: "capital", label: "Owner capital" },
          { value: "ledger", label: "A ledger entry (customer receipt, refund, interest…)" },
          { value: "transfer", label: "A transfer from another of our accounts" },
          { value: "none", label: "Leave it unmatched for now" },
        ];

  function changeDirection(next: "in" | "out") {
    setDirection(next);
    setRecordAs(next === "out" ? "expense" : "capital");
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <input type="hidden" name="account_id" value={accountId} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SelectField label="Money" name="direction" required value={direction} onChange={(e) => changeDirection(e.target.value as "in" | "out")}>
            <NativeSelectOption value="out">Money out (debit)</NativeSelectOption>
            <NativeSelectOption value="in">Money in (credit)</NativeSelectOption>
          </SelectField>
          <TextField label="Amount" name="amount" required inputMode="decimal" placeholder="0.00" />
          <TextField label="Date" name="txn_date" type="date" defaultValue={todayInIndia()} />
          <TextField label="Reference" name="reference" placeholder="UTR, NEFT or cheque reference" />
          <TextField label="Cheque number" name="cheque_number" />
          <TextField label="Balance after this line" name="statement_balance" inputMode="decimal" hint="As printed on the statement; optional" />
        </div>
        <TextField label="Description" name="description" required placeholder="As printed on the statement" />

        <SelectField label="This line is" name="record_as" required value={recordAs} onChange={(e) => setRecordAs(e.target.value as RecordAs)}>
          {choices.map((choice) => (
            <NativeSelectOption key={choice.value} value={choice.value}>
              {choice.label}
            </NativeSelectOption>
          ))}
        </SelectField>

        {recordAs === "expense" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField label="Expense category" name="category_id" required defaultValue="">
              <NativeSelectOption value="" disabled>
                Choose…
              </NativeSelectOption>
              {categories.map((category) => (
                <NativeSelectOption key={category.id} value={category.id}>
                  {category.name}
                </NativeSelectOption>
              ))}
            </SelectField>
            <SearchSelectField label="Paid to" name="party_id" emptyLabel="None" options={parties.map((p) => ({ value: p.id, label: p.name }))} hint="Optional" />
            <TextField label="Expense description" name="record_description" className="sm:col-span-2" hint="Leave empty to use the statement description" />
          </div>
        )}

        {recordAs === "capital" && <TextField label="Received from" name="source" required placeholder="e.g. K Anandakumar (owner)" />}

        {recordAs === "ledger" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField label="Ledger category" name="ledger_category" required defaultValue={direction === "in" ? "customer_receipt" : "owner_drawings"}>
              {LEDGER_CATEGORIES.map((category) => (
                <NativeSelectOption key={category.value} value={category.value}>
                  {category.label}
                </NativeSelectOption>
              ))}
            </SelectField>
            <SearchSelectField label="Client or vendor" name="party_id" emptyLabel="None" options={parties.map((p) => ({ value: p.id, label: p.name }))} hint="Optional" />
            <TextField label="Entry description" name="record_description" className="sm:col-span-2" hint="Leave empty to use the statement description" />
          </div>
        )}

        {recordAs === "transfer" &&
          (otherAccounts.length === 0 ? (
            <p className="text-sm text-gray-500">Add the other bank account first; a transfer needs two of the company&apos;s accounts.</p>
          ) : (
            <SelectField label={direction === "out" ? "Sent to" : "Received from"} name="other_account_id" required defaultValue={otherAccounts[0].id}>
              {otherAccounts.map((account) => (
                <NativeSelectOption key={account.id} value={account.id}>
                  {account.name}
                </NativeSelectOption>
              ))}
            </SelectField>
          ))}
        {recordAs === "transfer" && otherAccounts.length > 0 && (
          <p className="text-xs text-muted-foreground">The matching line is added to the other account too, so the transfer counts once and both balances move.</p>
        )}

        <TextareaField label="Notes" name="notes" rows={2} />
        <FormError error={error} />
        <FormActions isPending={isPending} submitLabel="Add Line" />
      </FieldGroup>
    </form>
  );
}

// Matches a line that is already on the statement to a record that already exists in the ERP.
export function MatchForm({ lineId, accountId, candidates }: { lineId: string; accountId: string; candidates: MatchCandidate[] }) {
  const { onSubmit, isPending, error } = useSubmit(matchBankLine, "Line matched");

  if (candidates.length === 0) {
    return <p className="text-sm text-gray-500">No unmatched record of the same amount was found. Add the expense or receipt first, then match this line to it.</p>;
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <input type="hidden" name="id" value={lineId} />
        <input type="hidden" name="account_id" value={accountId} />
        <SearchSelectField
          label="Match to"
          name="record"
          required
          placeholder="Choose a record…"
          options={candidates.map((candidate) => ({ value: candidate.value, label: candidate.label, detail: candidate.detail }))}
          hint="Only records of the same amount that are not matched to another line are listed"
        />
        <FormError error={error} />
        <FormActions isPending={isPending} submitLabel="Match Line" />
      </FieldGroup>
    </form>
  );
}
