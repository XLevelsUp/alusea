// Labels and arithmetic for the Bank module. Pure and free of app imports, so it is unit-testable in plain Node.

export const BANK_ACCOUNT_TYPES = [
  { value: 'current', label: 'Current account' },
  { value: 'savings', label: 'Savings account' },
  { value: 'overdraft', label: 'Overdraft / cash credit' },
  { value: 'other', label: 'Other' },
] as const

// The columns a statement line can be matched through; at most one is set on a line.
export const MATCH_FIELDS = ['expense_id', 'capital_inflow_id', 'ledger_entry_id', 'payment_id', 'transfer_id'] as const
export type MatchField = (typeof MATCH_FIELDS)[number]

export type MatchKind = 'expense' | 'capital' | 'ledger' | 'payment' | 'transfer' | 'unmatched'

export const MATCH_LABELS: Record<MatchKind, string> = {
  expense: 'Expense',
  capital: "Owner's money",
  ledger: 'Ledger entry',
  payment: 'Client payment',
  transfer: 'Transfer',
  unmatched: 'Needs attention',
}

type Matchable = {
  expense_id: string | null
  capital_inflow_id: string | null
  ledger_entry_id: string | null
  payment_id: string | null
  transfer_id: string | null
}

export function matchKindOf(line: Matchable): MatchKind {
  if (line.expense_id) return 'expense'
  if (line.capital_inflow_id) return 'capital'
  if (line.ledger_entry_id) return 'ledger'
  if (line.payment_id) return 'payment'
  if (line.transfer_id) return 'transfer'
  return 'unmatched'
}

// Shows only the last four digits, so the full number is not on screen for anyone looking over a shoulder.
export function maskAccountNumber(value: string): string {
  const digits = value.replace(/\s+/g, '')
  return digits.length <= 4 ? digits : `•••• ${digits.slice(-4)}`
}

type Movement = { txn_date: string; line_no: number; debit_paise: number; credit_paise: number }

// Statement order: by date, then by the order the lines appeared on the statement.
export function statementOrder<T extends Movement>(lines: readonly T[]): T[] {
  return [...lines].sort((a, b) => (a.txn_date === b.txn_date ? a.line_no - b.line_no : a.txn_date < b.txn_date ? -1 : 1))
}

// Adds the balance after each line, starting from the account's opening balance.
export function withBalance<T extends Movement>(lines: readonly T[], openingPaise: number): (T & { balancePaise: number })[] {
  let balance = openingPaise
  return statementOrder(lines).map((line) => {
    balance += line.credit_paise - line.debit_paise
    return { ...line, balancePaise: balance }
  })
}
