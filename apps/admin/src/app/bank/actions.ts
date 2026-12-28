'use server'

import { revalidatePath } from 'next/cache'
import { ActionError, defineAction } from '@/lib/actions'
import { assertRole } from '@/lib/auth/session'
import { todayInIndia } from '@/lib/erp/dates'
import { parseRupeesToPaise } from '@/lib/erp/money'
import { createClient } from '@/lib/supabase/server'
import { BANK_ACCOUNT_TYPES, MATCH_FIELDS, type MatchField } from '@/lib/erp/bank'
import { LEDGER_CATEGORIES } from '@/lib/erp/finance'
import { lineFingerprint } from '@/lib/erp/bankImport'
import type { BankAccountType, LedgerCategory } from '@/lib/supabase/types'

// Bank data is changed by owners and developers only; accounts can read it but every action here refuses them.
const BANK_WRITERS = ['owner'] as const

// Every match column emptied, so a line is matched to exactly one record after an update.
const CLEARED = { expense_id: null, capital_inflow_id: null, ledger_entry_id: null, payment_id: null, transfer_id: null }

function text(formData: FormData, field: string): string {
  return String(formData.get(field) ?? '').trim()
}

function paise(formData: FormData, field: string, { allowZero = false } = {}): number {
  const value = parseRupeesToPaise(text(formData, field) || '0')
  if (!allowZero && value <= 0) throw new ActionError('Enter an amount greater than zero')
  return value
}

function done(accountId?: string) {
  revalidatePath('/bank')
  if (accountId) revalidatePath(`/bank/${accountId}`)
  revalidatePath('/finances')
  revalidatePath('/dashboard')
}

// ============================================================
// ACCOUNTS
// ============================================================
function readAccount(formData: FormData) {
  const name = text(formData, 'name')
  if (!name) throw new ActionError('Give the account a name, such as "HDFC Current"')
  const bank_name = text(formData, 'bank_name')
  if (!bank_name) throw new ActionError('Enter the bank name')
  const account_type = text(formData, 'account_type')
  if (!BANK_ACCOUNT_TYPES.some((option) => option.value === account_type)) throw new ActionError('Choose the account type')

  return {
    name,
    bank_name,
    account_holder: text(formData, 'account_holder'),
    account_number: text(formData, 'account_number'),
    account_type: account_type as BankAccountType,
    ifsc: text(formData, 'ifsc').toUpperCase(),
    branch: text(formData, 'branch'),
    opening_balance_paise: paise(formData, 'opening_balance', { allowZero: true }),
    opening_date: text(formData, 'opening_date') || todayInIndia(),
    notes: text(formData, 'notes'),
  }
}

export const addBankAccount = defineAction(async function addBankAccount(formData: FormData) {
  const profile = await assertRole(...BANK_WRITERS)
  const supabase = await createClient()
  const { error } = await supabase.from('bank_accounts').insert([{ ...readAccount(formData), created_by: profile.id }])
  if (error) throw new ActionError('Could not add the account: ' + error.message)
  done()
})

export const updateBankAccount = defineAction(async function updateBankAccount(formData: FormData) {
  await assertRole(...BANK_WRITERS)
  const id = text(formData, 'id')
  if (!id) throw new ActionError('Account is required')
  const supabase = await createClient()
  const { error } = await supabase
    .from('bank_accounts')
    .update({ ...readAccount(formData), is_active: text(formData, 'is_active') !== 'off' })
    .eq('id', id)
  if (error) throw new ActionError('Could not update the account: ' + error.message)
  done(id)
})

// Removing an account removes its statement lines too; the expenses and receipts they were matched to stay in the ERP.
export const deleteBankAccount = defineAction(async function deleteBankAccount(id: string) {
  await assertRole(...BANK_WRITERS)
  if (!id) throw new ActionError('Account is required')
  const supabase = await createClient()
  const { error } = await supabase.from('bank_accounts').delete().eq('id', id)
  if (error) throw new ActionError('Could not delete the account: ' + error.message)
  done()
})

// ============================================================
// STATEMENT LINES
// ============================================================
// New lines go after the last line already recorded for that day, so statement order is kept.
async function nextLineNo(supabase: Awaited<ReturnType<typeof createClient>>, accountId: string): Promise<number> {
  const { data } = await supabase.from('bank_transactions').select('line_no').eq('account_id', accountId).order('line_no', { ascending: false }).limit(1)
  return (data?.[0]?.line_no ?? 0) + 1
}

// Adds a statement line and, in the same step, the ERP record it stands for, so a bank movement is never typed twice.
export const addBankLine = defineAction(async function addBankLine(formData: FormData) {
  const profile = await assertRole(...BANK_WRITERS)
  const supabase = await createClient()

  const accountId = text(formData, 'account_id')
  if (!accountId) throw new ActionError('Account is required')
  const direction = text(formData, 'direction')
  if (direction !== 'in' && direction !== 'out') throw new ActionError('Choose money in or money out')
  const description = text(formData, 'description')
  if (!description) throw new ActionError('Enter the description from the statement')
  const amount = paise(formData, 'amount')
  const txnDate = text(formData, 'txn_date') || todayInIndia()
  const recordAs = text(formData, 'record_as')
  const reference = text(formData, 'reference')
  const notes = text(formData, 'notes')

  const line = {
    account_id: accountId,
    txn_date: txnDate,
    description,
    reference,
    cheque_number: text(formData, 'cheque_number'),
    debit_paise: direction === 'out' ? amount : 0,
    credit_paise: direction === 'in' ? amount : 0,
    statement_balance_paise: text(formData, 'statement_balance') ? parseRupeesToPaise(text(formData, 'statement_balance')) : null,
    line_no: await nextLineNo(supabase, accountId),
    notes,
    created_by: profile.id,
  }

  // The matching record is created first, so the line can point at it.
  const match: Partial<Record<MatchField, string>> = {}
  const now = new Date().toISOString()

  if (recordAs === 'expense') {
    if (direction !== 'out') throw new ActionError('An expense is money out')
    const categoryId = text(formData, 'category_id')
    if (!categoryId) throw new ActionError('Choose the expense category')
    const { data, error } = await supabase
      .from('expenses')
      .insert([
        {
          spent_on: txnDate,
          category_id: categoryId,
          party_id: text(formData, 'party_id') || null,
          description: text(formData, 'record_description') || description,
          amount_paise: amount,
          payment_method: 'bank_transfer',
          reference,
          notes,
          // The bank statement is the proof it was paid, so it is recorded as approved and paid by the company.
          status: 'approved',
          approved_at: now,
          approved_by: profile.id,
          paid_by: 'company',
          paid_at: now,
          paid_by_user: profile.id,
          created_by: profile.id,
        },
      ])
      .select('id')
      .single()
    if (error) throw new ActionError('Could not create the expense: ' + error.message)
    match.expense_id = data.id
  } else if (recordAs === 'capital') {
    if (direction !== 'in') throw new ActionError('Capital is money in')
    const source = text(formData, 'source')
    if (!source) throw new ActionError('Say who put the money in')
    const { data, error } = await supabase
      .from('capital_inflows')
      .insert([{ received_on: txnDate, source, kind: 'owner_capital', amount_paise: amount, notes: notes || description, created_by: profile.id }])
      .select('id')
      .single()
    if (error) throw new ActionError('Could not record the capital: ' + error.message)
    match.capital_inflow_id = data.id
  } else if (recordAs === 'ledger') {
    const category = text(formData, 'ledger_category') as LedgerCategory
    if (!LEDGER_CATEGORIES.some((option) => option.value === category)) throw new ActionError('Choose the ledger category')
    const { data, error } = await supabase
      .from('ledger_entries')
      .insert([
        {
          entry_date: txnDate,
          direction: direction as 'in' | 'out',
          category,
          description: text(formData, 'record_description') || description,
          party_id: text(formData, 'party_id') || null,
          amount_paise: amount,
          // Seen on the bank statement, so it counts at once instead of waiting for approval.
          status: 'approved',
          approved_at: now,
          approved_by: profile.id,
          created_by: profile.id,
        },
      ])
      .select('id')
      .single()
    if (error) throw new ActionError('Could not create the ledger entry: ' + error.message)
    match.ledger_entry_id = data.id
  } else if (recordAs === 'transfer') {
    const otherId = text(formData, 'other_account_id')
    if (!otherId || otherId === accountId) throw new ActionError('Choose the other account')
    const { data: first, error: firstError } = await supabase.from('bank_transactions').insert([line]).select('id').single()
    if (firstError) throw new ActionError('Could not add the line: ' + firstError.message)
    // The other account gets the mirror line: money out here is money in there.
    const { data: second, error: secondError } = await supabase
      .from('bank_transactions')
      .insert([
        {
          ...line,
          account_id: otherId,
          debit_paise: line.credit_paise,
          credit_paise: line.debit_paise,
          statement_balance_paise: null,
          line_no: await nextLineNo(supabase, otherId),
          transfer_id: first.id,
        },
      ])
      .select('id')
      .single()
    if (secondError) throw new ActionError('Could not add the matching line in the other account: ' + secondError.message)
    const { error: pairError } = await supabase.from('bank_transactions').update({ transfer_id: second.id }).eq('id', first.id)
    if (pairError) throw new ActionError('Could not pair the transfer: ' + pairError.message)
    done(accountId)
    revalidatePath(`/bank/${otherId}`)
    return
  }

  const { error } = await supabase.from('bank_transactions').insert([{ ...line, ...match }])
  if (error) throw new ActionError('Could not add the line: ' + error.message)
  done(accountId)
})

// Matches an existing statement line to a record that already exists, such as an expense entered earlier.
export const matchBankLine = defineAction(async function matchBankLine(formData: FormData) {
  await assertRole(...BANK_WRITERS)
  const id = text(formData, 'id')
  const accountId = text(formData, 'account_id')
  const [field, recordId] = text(formData, 'record').split(':')
  if (!id) throw new ActionError('Line is required')
  if (!MATCH_FIELDS.includes(field as MatchField) || !recordId) throw new ActionError('Choose what this line is')

  const supabase = await createClient()
  // Changing a line that was half of a transfer releases the other account's half, so it shows as unmatched instead of pointing here.
  const { error: releaseError } = await supabase.from('bank_transactions').update({ transfer_id: null }).eq('transfer_id', id)
  if (releaseError) throw new ActionError('Could not release the old transfer: ' + releaseError.message)

  const chosen: Partial<Record<MatchField, string>> = { [field as MatchField]: recordId }
  const { error } = await supabase.from('bank_transactions').update({ ...CLEARED, ...chosen }).eq('id', id)
  if (error) throw new ActionError('Could not match the line: ' + error.message)

  // A transfer is matched both ways, so the other account's line points back at this one.
  if (field === 'transfer_id') {
    const { error: backError } = await supabase.from('bank_transactions').update({ ...CLEARED, transfer_id: id }).eq('id', recordId)
    if (backError) throw new ActionError('Could not match the other side of the transfer: ' + backError.message)
  }
  done(accountId)
})

// ============================================================
// STATEMENT IMPORT
// ============================================================
const MAX_IMPORT_LINES = 3000

// Adds the lines read from an uploaded statement, as unmatched lines, after the ones already on the account.
// Every line is checked again here, and a line already on the account (same date, amount and reference) is skipped, so an overlapping statement can be uploaded safely.
export const importBankLines = defineAction(async function importBankLines(formData: FormData) {
  const profile = await assertRole(...BANK_WRITERS)
  const accountId = text(formData, 'account_id')
  if (!accountId) throw new ActionError('Account is required')

  let parsed: unknown
  try {
    parsed = JSON.parse(text(formData, 'lines') || '[]')
  } catch {
    throw new ActionError('The statement lines could not be read. Upload the file again.')
  }
  if (!Array.isArray(parsed) || parsed.length === 0) throw new ActionError('There are no lines to import.')
  if (parsed.length > MAX_IMPORT_LINES) throw new ActionError(`A statement can have at most ${MAX_IMPORT_LINES} lines; split it into smaller periods.`)

  const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  const whole = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : -1)
  const lines = parsed.map((raw, index) => {
    const row = raw as Record<string, unknown>
    const debit = whole(row.debit_paise)
    const credit = whole(row.credit_paise)
    if (!isDate(row.txn_date) || debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) {
      throw new ActionError(`Line ${index + 1} has a wrong date or amount. Check the column choices and try again.`)
    }
    const balance = row.statement_balance_paise
    return {
      txn_date: row.txn_date,
      value_date: isDate(row.value_date) ? row.value_date : null,
      description: String(row.description ?? '').trim().slice(0, 500) || 'Bank line',
      reference: String(row.reference ?? '').trim().slice(0, 120),
      cheque_number: String(row.cheque_number ?? '').trim().slice(0, 40),
      debit_paise: debit,
      credit_paise: credit,
      statement_balance_paise: typeof balance === 'number' && Number.isInteger(balance) ? balance : null,
    }
  })

  const supabase = await createClient()
  const { data: existing, error: readError } = await supabase
    .from('bank_transactions')
    .select('txn_date, debit_paise, credit_paise, reference, description')
    .eq('account_id', accountId)
    .limit(20000)
  if (readError) throw new ActionError('Could not read the account: ' + readError.message)

  const seen = new Set((existing ?? []).map(lineFingerprint))
  const fresh = lines.filter((line) => {
    const key = lineFingerprint(line)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const duplicates = lines.length - fresh.length
  if (fresh.length === 0) {
    done(accountId)
    return { imported: 0, duplicates }
  }

  // Lines keep the statement's order: oldest first, then as printed, numbered after the account's last line.
  let lineNo = await nextLineNo(supabase, accountId)
  const rows = fresh.map((line) => ({ ...line, account_id: accountId, line_no: lineNo++, created_by: profile.id }))
  const { error } = await supabase.from('bank_transactions').insert(rows)
  if (error) throw new ActionError('Could not import the statement: ' + error.message)

  done(accountId)
  return { imported: rows.length, duplicates }
})

// Deletes the statement line only; an expense or receipt it was matched to stays in the ERP.
export const deleteBankLine = defineAction(async function deleteBankLine(formData: FormData) {
  await assertRole(...BANK_WRITERS)
  const id = text(formData, 'id')
  if (!id) throw new ActionError('Line is required')
  const supabase = await createClient()
  const { error } = await supabase.from('bank_transactions').delete().eq('id', id)
  if (error) throw new ActionError('Could not delete the line: ' + error.message)
  done(text(formData, 'account_id'))
})
