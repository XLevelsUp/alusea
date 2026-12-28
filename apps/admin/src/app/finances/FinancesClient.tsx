"use client";

import PeriodPicker from "@/components/PeriodPicker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlState } from "@/hooks/use-url-state";
import type { PeriodKey } from "@/lib/erp/finance";
import AnalyticsTab from "./AnalyticsTab";
import CapitalTab from "./CapitalTab";
import ExpensesTab from "./ExpensesTab";
import IncomeTab from "./IncomeTab";
import LedgerTab from "./LedgerTab";
import OverviewTab from "./OverviewTab";
import type {
  CapitalRow,
  ExpenseFormOptions,
  ExpenseRow,
  GstReportRow,
  InvoiceRow,
  LedgerRow,
  MonthlyReportRow,
  PartyOption,
  PendingEntry,
  WaitingExpense,
} from "./types";

export type FinanceTab = "overview" | "ledger" | "income" | "expenses" | "capital" | "analytics";

const TAB_LABELS: Record<FinanceTab, string> = {
  overview: "Overview",
  ledger: "All Money In & Out",
  income: "Client Income",
  expenses: "Expenses",
  capital: "Owner's Money In",
  analytics: "Analytics",
};

const TRIGGER =
  "h-auto flex-none rounded-none border-0 px-4 py-3 text-xs font-bold uppercase tracking-wider text-gray-500 hover:text-gray-700 data-[state=active]:text-[#A67C52] after:bg-[#A67C52] group-data-horizontal/tabs:after:bottom-[-1px]";

// The period applies to the tabs that are about a span of time; Capital shows its full history.
const PERIOD_TABS: FinanceTab[] = ["overview", "ledger", "income", "expenses", "analytics"];

type Props = {
  initialTab: FinanceTab;
  // Chosen on the server from the address, which also decides how much history was loaded.
  period: PeriodKey;
  // The period in words, such as "December 2026".
  periodLabel: string;
  range: { from: string | null; to: string | null };
  // The ledger balance carried in from before the loaded rows.
  openingPaise: number;
  canEdit: boolean;
  ledger: LedgerRow[];
  pending: PendingEntry[];
  capital: CapitalRow[];
  invoices: InvoiceRow[];
  expenses: ExpenseRow[];
  waitingExpenses: WaitingExpense[];
  expenseForm: ExpenseFormOptions;
  parties: PartyOption[];
  clients: PartyOption[];
  pnl: MonthlyReportRow[];
  gst: GstReportRow[];
};

// Every tab gets the chosen period's data up front, so switching tabs never waits; changing the period fetches just that span.
export default function FinancesClient(props: Props) {
  // The tab lives in the address, so a refresh or coming back from an invoice returns to the same view.
  const [tab, setTab] = useUrlState<FinanceTab>("tab", props.initialTab, { allowed: Object.keys(TAB_LABELS) as FinanceTab[], always: true });
  const range = props.range;

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as FinanceTab)} className="gap-6">
      <div>
        <div className="border-b border-gray-200">
          <TabsList variant="line" className="h-auto justify-start gap-0 rounded-none p-0 flex-wrap">
            {(Object.keys(TAB_LABELS) as FinanceTab[]).map((key) => (
              <TabsTrigger key={key} value={key} className={TRIGGER}>
                {TAB_LABELS[key]}
                {key === "ledger" && props.pending.length > 0 && (
                  <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-800">{props.pending.length}</span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {/* The period gets its own row under the tabs, so it lines up the same on every screen width. */}
        {PERIOD_TABS.includes(tab) && (
          <div className="mt-4">
            {/* Keyed on the period, so the picker resets to what the server actually loaded after each change. */}
            <PeriodPicker key={`${props.period}|${range.from}|${range.to}`} basePath="/finances" period={props.period} range={range} label={props.periodLabel} />
          </div>
        )}
      </div>

      <TabsContent value="overview">
        <OverviewTab ledger={props.ledger} invoices={props.invoices} expenses={props.expenses} range={range} />
      </TabsContent>
      <TabsContent value="ledger">
        <LedgerTab
          ledger={props.ledger}
          pending={props.pending}
          invoices={props.invoices}
          parties={props.parties}
          range={range}
          openingPaise={props.openingPaise}
          canEdit={props.canEdit}
        />
      </TabsContent>
      <TabsContent value="income">
        <IncomeTab ledger={props.ledger} invoices={props.invoices} clients={props.clients} range={range} />
      </TabsContent>
      <TabsContent value="expenses">
        <ExpensesTab
          expenses={props.expenses}
          waiting={props.waitingExpenses}
          formOptions={props.expenseForm}
          range={range}
          canEdit={props.canEdit}
        />
      </TabsContent>
      <TabsContent value="capital">
        <CapitalTab capital={props.capital} canEdit={props.canEdit} />
      </TabsContent>
      <TabsContent value="analytics">
        <AnalyticsTab pnl={props.pnl} gst={props.gst} ledger={props.ledger} expenses={props.expenses} range={range} />
      </TabsContent>
    </Tabs>
  );
}
