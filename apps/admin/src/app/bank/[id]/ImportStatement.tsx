"use client";

import { useMemo, useState } from "react";
import { FileSpreadsheetIcon, UploadIcon } from "lucide-react";
import { FormError } from "@/components/form-fields";
import { useFormDone } from "@/components/FormDialog";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useAction } from "@/hooks/use-action";
import { COLUMN_FIELDS, detectColumns, findHeaderRow, lineFingerprint, parseCsv, rowsToLines, type ColumnMap } from "@/lib/erp/bankImport";
import { formatPaise } from "@/lib/erp/money";
import { browserInflateRaw, isZip, readXlsxRows } from "@/lib/erp/xlsxRead";
import { formatDate } from "@/app/finances/parts";
import { importBankLines } from "../actions";

type Existing = { txn_date: string; debit_paise: number; credit_paise: number; reference: string; description: string };

// Upload a statement exported from net banking (CSV or Excel .xlsx), check the columns, preview, then add the lines as unmatched.
export default function ImportStatement({ accountId, existing }: { accountId: string; existing: Existing[] }) {
  const { run, isPending, error } = useAction(importBankLines);
  const done = useFormDone();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [headerRow, setHeaderRow] = useState(-1);
  const [map, setMap] = useState<ColumnMap | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    setReadError(null);
    setRows([]);
    setMap(null);
    if (!file) return;
    setFileName(file.name);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let read: string[][];
      if (isZip(bytes)) read = await readXlsxRows(bytes, browserInflateRaw);
      else if (/\.xls$/i.test(file.name)) throw new Error("Old .xls files cannot be read. Open the file in Excel and save it as .xlsx or CSV, then upload that.");
      else read = parseCsv(new TextDecoder().decode(bytes));
      const header = findHeaderRow(read);
      if (header < 0) throw new Error("No header row with a Date column and money columns was found. Check this is a bank statement export.");
      setRows(read);
      setHeaderRow(header);
      setMap(detectColumns(read[header]));
    } catch (e) {
      setReadError(e instanceof Error ? e.message : "The file could not be read.");
    }
  }

  const header = headerRow >= 0 ? rows[headerRow] : [];
  const result = useMemo(() => (map && headerRow >= 0 ? rowsToLines(rows, headerRow, map) : null), [rows, headerRow, map]);
  const seen = useMemo(() => new Set(existing.map(lineFingerprint)), [existing]);
  const fresh = result ? result.lines.filter((line) => !seen.has(lineFingerprint(line))) : [];
  const duplicates = result ? result.lines.length - fresh.length : 0;
  const missing = map ? COLUMN_FIELDS.filter((field) => field.required && map[field.key] < 0) : [];
  const totalIn = fresh.reduce((sum, line) => sum + line.credit_paise, 0);
  const totalOut = fresh.reduce((sum, line) => sum + line.debit_paise, 0);

  function onImport() {
    const formData = new FormData();
    formData.set("account_id", accountId);
    formData.set("lines", JSON.stringify(fresh));
    run(formData).then((outcome) => {
      if (!outcome.ok) return;
      const { imported, duplicates: skipped } = outcome.data ?? { imported: 0, duplicates: 0 };
      done(`${imported} ${imported === 1 ? "line" : "lines"} imported${skipped ? `, ${skipped} already on the account skipped` : ""}`);
    });
  }

  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600">
        <li>In your bank&apos;s net banking, download the account statement as <strong>Excel (.xlsx)</strong> or <strong>CSV</strong>.</li>
        <li>Choose the file below and check the columns and preview.</li>
        <li>Press Import. Lines already on this account are skipped automatically, so overlapping statements are safe.</li>
      </ol>

      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 px-4 py-8 text-center hover:border-[#A67C52]">
        <FileSpreadsheetIcon className="size-8 text-[#A67C52]" aria-hidden="true" />
        <span className="text-sm font-medium text-gray-900">{fileName || "Choose a statement file"}</span>
        <span className="text-xs text-gray-500">Excel .xlsx or .csv</span>
        <input type="file" accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      <FormError error={readError} />

      {map && (
        <>
          <fieldset className="rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold text-gray-900">Columns</legend>
            <p className="mb-3 text-xs text-gray-500">Found the table on row {headerRow + 1}. Change a column if it was guessed wrong; for one signed &quot;Amount&quot; column, choose it for both money out and money in.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {COLUMN_FIELDS.map((field) => (
                <label key={field.key} className="text-xs font-medium text-gray-700">
                  <span className="mb-1 block">
                    {field.label}
                    {field.required && <span className="text-destructive">*</span>}
                  </span>
                  <NativeSelect value={String(map[field.key])} onChange={(e) => setMap({ ...map, [field.key]: Number(e.target.value) })} size="sm">
                    <NativeSelectOption value="-1">{field.required ? "Choose…" : "Not in this file"}</NativeSelectOption>
                    {header.map((name, index) => (
                      <NativeSelectOption key={index} value={String(index)}>
                        {name || `Column ${index + 1}`}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </label>
              ))}
            </div>
          </fieldset>

          {missing.length > 0 ? (
            <p role="alert" className="text-sm text-destructive">Choose the {missing.map((field) => field.label.toLowerCase()).join(", ")} column to continue.</p>
          ) : (
            result && (
              <div>
                <p className="mb-2 text-sm text-gray-700">
                  <strong>{fresh.length}</strong> new {fresh.length === 1 ? "line" : "lines"} · in <span className="text-green-700">{formatPaise(totalIn)}</span> · out{" "}
                  <span className="text-red-600">{formatPaise(totalOut)}</span>
                  {duplicates > 0 && <> · {duplicates} already on this account (skipped)</>}
                  {result.skipped.length > 0 && <> · {result.skipped.length} rows without a transaction (totals or notes) left out</>}
                </p>
                <div className="max-h-64 overflow-auto rounded-lg border">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-gray-50">
                      <tr>
                        <th className="p-2 font-semibold text-gray-500">Date</th>
                        <th className="p-2 font-semibold text-gray-500">Description</th>
                        <th className="p-2 text-right font-semibold text-gray-500">In</th>
                        <th className="p-2 text-right font-semibold text-gray-500">Out</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {fresh.slice(0, 100).map((line, index) => (
                        <tr key={index}>
                          <td className="whitespace-nowrap p-2 text-gray-600">{formatDate(line.txn_date)}</td>
                          <td className="p-2 text-gray-900">{line.description}</td>
                          <td className="whitespace-nowrap p-2 text-right text-green-700">{line.credit_paise ? formatPaise(line.credit_paise) : ""}</td>
                          <td className="whitespace-nowrap p-2 text-right text-red-600">{line.debit_paise ? formatPaise(line.debit_paise) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {fresh.length > 100 && <p className="mt-1 text-xs text-gray-500">Showing the first 100 of {fresh.length} lines; all of them are imported.</p>}
              </div>
            )
          )}

          <FormError error={error} />
          <Button type="button" variant="brand" size="lg" disabled={isPending || missing.length > 0 || fresh.length === 0} onClick={onImport}>
            <UploadIcon aria-hidden="true" />
            {isPending ? "Importing…" : `Import ${fresh.length} ${fresh.length === 1 ? "line" : "lines"}`}
          </Button>
        </>
      )}
    </div>
  );
}
