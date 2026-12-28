"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PERIOD_COOKIE, PERIODS, periodCookieValue, type PeriodKey } from "@/lib/erp/finance";

type Props = {
  // The page the picker sits on; the chosen period is written into its address.
  basePath: string;
  period: PeriodKey;
  range: { from: string | null; to: string | null };
  // The period in words, such as "December 2026", shown so every figure on the page has a stated period.
  label: string;
};

// Remembered for a year, so the Dashboard and Finances open on the period last chosen in either.
function remember(value: string) {
  document.cookie = `${PERIOD_COOKIE}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}

// One period control for the Dashboard and Finances: preset periods, or any From–To dates.
export default function PeriodPicker({ basePath, period, range, label }: Props) {
  const router = useRouter();
  const [isLoading, startLoading] = useTransition();
  const [choice, setChoice] = useState<PeriodKey>(period);
  const [from, setFrom] = useState(range.from ?? "");
  const [to, setTo] = useState(range.to ?? "");
  const [error, setError] = useState<string | null>(null);

  function go(next: PeriodKey, nextFrom?: string, nextTo?: string) {
    const query = new URLSearchParams(window.location.search);
    query.set("period", next);
    if (next === "custom" && nextFrom && nextTo) {
      query.set("from", nextFrom);
      query.set("to", nextTo);
    } else {
      query.delete("from");
      query.delete("to");
    }
    remember(periodCookieValue(next, nextFrom, nextTo));
    // Replace rather than push, so changing the period does not pile up steps behind the Back button.
    startLoading(() => router.replace(`${basePath}?${query}`, { scroll: false }));
  }

  function onSelect(next: PeriodKey) {
    setChoice(next);
    setError(null);
    // A preset applies at once; custom dates wait for both dates and the Apply button.
    if (next !== "custom") go(next);
  }

  function applyCustom() {
    if (!from || !to) return setError("Choose both dates.");
    if (from > to) return setError("The From date must be on or before the To date.");
    setError(null);
    go("custom", from, to);
  }

  // One row: the dropdown, the custom dates when chosen, then what is being shown; it wraps as a whole on a narrow screen, so nothing sits out of line.
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
          {isLoading ? <Loader2Icon className="size-3.5 animate-spin" aria-label="Loading" /> : <CalendarIcon className="size-3.5" aria-hidden="true" />}
          Period
          <NativeSelect value={choice} onChange={(e) => onSelect(e.target.value as PeriodKey)} size="sm" className="w-48 normal-case tracking-normal">
            {PERIODS.map((option) => (
              <NativeSelectOption key={option.key} value={option.key}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        {choice === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
            <label className="flex items-center gap-1">
              From
              <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-8 w-40" />
            </label>
            <label className="flex items-center gap-1">
              To
              <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-8 w-40" />
            </label>
            <Button type="button" size="sm" variant="brand" onClick={applyCustom} disabled={isLoading}>
              Apply
            </Button>
          </div>
        )}
        <span className="inline-flex h-8 items-center rounded-full bg-[#A67C52]/10 px-3 text-sm font-semibold text-[#8e6944]" aria-live="polite">
          Showing: {label}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
