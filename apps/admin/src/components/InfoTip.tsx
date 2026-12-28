"use client";

import { InfoIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

// A small ⓘ beside a figure: opens on click or tap (so it works on phones too) with one plain sentence on what the figure counts.
export default function InfoTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`What is ${label}?`}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-[#A67C52] focus-visible:outline-2 focus-visible:outline-ring"
        >
          <InfoIcon className="size-3.5" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" className="w-72 text-sm leading-relaxed normal-case tracking-normal font-normal text-gray-700">
        {children}
      </PopoverContent>
    </Popover>
  );
}
