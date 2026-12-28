// Shapes the Bank pages hand from the server to the browser. Money is in paise throughout.

import type { BankAccountType } from '@/lib/supabase/types'
import type { MatchKind } from '@/lib/erp/bank'

export type BankAccountRow = {
  id: string
  name: string
  bank_name: string
  account_holder: string
  account_number: string
  account_type: BankAccountType
  ifsc: string
  branch: string
  opening_balance_paise: number
  opening_date: string
  notes: string
  is_active: boolean
}

export type AccountSummary = BankAccountRow & {
  credits_paise: number
  debits_paise: number
  balance_paise: number
  statement_balance_paise: number | null
  line_count: number
  unmatched_count: number
  last_txn_date: string | null
}

export type StatementLine = {
  id: string
  txn_date: string
  line_no: number
  description: string
  reference: string
  cheque_number: string
  debit_paise: number
  credit_paise: number
  statement_balance_paise: number | null
  notes: string
  match: MatchKind
  // What the line is matched to, in words, and where that record can be opened.
  matchLabel: string
  matchHref: string | null
}

// A record a line can be matched to; value is "<match column>:<record id>".
export type MatchCandidate = { value: string; label: string; detail: string; direction: 'in' | 'out'; amount_paise: number; date: string }

export type Option = { id: string; name: string }
export type AccountOption = { id: string; name: string }
