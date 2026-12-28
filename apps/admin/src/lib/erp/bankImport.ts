// Turns a bank statement file (CSV, or rows read from an Excel sheet) into statement lines. Pure and free of app imports, so it is unit-testable in plain Node.
// Indian bank exports (HDFC, CUB, SBI, ICICI…) put account details above the table, use dd/mm/yyyy dates, and split money into withdrawal and deposit columns.

export type ImportLine = {
  txn_date: string
  value_date: string | null
  description: string
  reference: string
  cheque_number: string
  debit_paise: number
  credit_paise: number
  statement_balance_paise: number | null
}

// Which column holds what; -1 means the statement has no such column.
export type ColumnMap = {
  date: number
  valueDate: number
  description: number
  reference: number
  cheque: number
  debit: number
  credit: number
  balance: number
}

export const COLUMN_FIELDS: { key: keyof ColumnMap; label: string; required: boolean }[] = [
  { key: 'date', label: 'Date', required: true },
  { key: 'description', label: 'Description / narration', required: true },
  { key: 'debit', label: 'Money out (withdrawal / debit)', required: true },
  { key: 'credit', label: 'Money in (deposit / credit)', required: true },
  { key: 'balance', label: 'Balance', required: false },
  { key: 'reference', label: 'Reference', required: false },
  { key: 'cheque', label: 'Cheque number', required: false },
  { key: 'valueDate', label: 'Value date', required: false },
]

// ============================================================
// CSV
// ============================================================
// Reads CSV with quoted fields, doubled quotes and line breaks inside quotes; a tab-separated file works too.
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '')
  const firstLine = source.split(/\r?\n/, 1)[0] ?? ''
  const separator = firstLine.split('\t').length > firstLine.split(',').length ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === separator) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((cells) => cells.map((value) => value.trim())).filter((cells) => cells.some((value) => value !== ''))
}

// ============================================================
// HEADER AND COLUMNS
// ============================================================
const normal = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '')

const MATCHERS: Record<keyof ColumnMap, (header: string) => boolean> = {
  date: (h) => h === 'date' || h === 'txndate' || h === 'transactiondate' || h === 'trandate' || h === 'postdate' || h === 'postingdate',
  valueDate: (h) => h.startsWith('valuedt') || h.startsWith('valuedate'),
  description: (h) => h.includes('narration') || h.includes('description') || h.includes('particular') || h.includes('remark') || h === 'details',
  reference: (h) => (h.includes('ref') && !h.includes('chq') && !h.includes('cheque')) || h === 'utr' || h.includes('transactionid'),
  cheque: (h) => h.includes('chq') || h.includes('cheque') || h.includes('instrument'),
  debit: (h) => h.includes('withdrawal') || h.includes('debit') || h === 'dr' || h.startsWith('drawal'),
  credit: (h) => h.includes('deposit') || h.includes('credit') || h === 'cr',
  balance: (h) => h.includes('balance') || h === 'bal',
}

// The row that names the columns: the first one with a date column and a money or description column, so the bank's preamble above it is skipped.
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    const headers = rows[i].map(normal)
    const hasDate = headers.some(MATCHERS.date)
    const hasMoney = headers.some(MATCHERS.debit) || headers.some(MATCHERS.credit)
    const hasText = headers.some(MATCHERS.description)
    if (hasDate && (hasMoney || hasText)) return i
  }
  return -1
}

// Guesses each column from the header names; anything not recognised is left for the person to choose.
export function detectColumns(header: string[]): ColumnMap {
  const headers = header.map(normal)
  const taken = new Set<number>()
  const find = (key: keyof ColumnMap) => {
    const index = headers.findIndex((h, i) => !taken.has(i) && MATCHERS[key](h))
    if (index >= 0) taken.add(index)
    return index
  }
  // Value date first, so a "Value Dt" column is not mistaken for the transaction date; cheque before reference, as "Chq/Ref No." is both.
  const valueDate = find('valueDate')
  const date = find('date')
  const cheque = find('cheque')
  const reference = find('reference')
  const description = find('description')
  const debit = find('debit')
  const credit = find('credit')
  const balance = find('balance')
  return { date, valueDate, description, reference, cheque, debit, credit, balance }
}

// ============================================================
// DATES AND AMOUNTS
// ============================================================
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

function isoOf(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCMonth() !== month - 1) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Indian statements are day-first: 29/08/2026, 29-08-26, 29 Aug 2026, 29-Aug-2026; ISO 2026-08-29 and Excel day numbers also work.
export function parseStatementDate(value: string): string | null {
  const text = value.trim()
  if (!text) return null
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const serial = Math.floor(Number(text))
    const date = new Date(Math.round((serial - 25569) * 86400000))
    return isoOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
  }
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text)
  if (match) return isoOf(Number(match[1]), Number(match[2]), Number(match[3]))
  match = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2}|\d{4})\b/.exec(text)
  if (match) {
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])
    return isoOf(year, Number(match[2]), Number(match[1]))
  }
  match = /^(\d{1,2})[/\-. ]?([A-Za-z]{3})[A-Za-z]*[/\-., ]+(\d{2}|\d{4})\b/.exec(text)
  if (match && MONTHS[match[2].toLowerCase()]) {
    const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])
    return isoOf(year, MONTHS[match[2].toLowerCase()], Number(match[1]))
  }
  return null
}

// Reads "1,23,456.78", "₹ 500", "500.00 Cr", "(250.00)" or "-250" as paise; a blank cell is zero. Returns null when the text is not an amount.
export function parseStatementAmount(value: string): number | null {
  let text = value.trim().replace(/[₹,\s]/g, '').replace(/^INR/i, '')
  if (!text || text === '-' || text === '0') return 0
  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1)
  }
  const suffix = /(cr|dr)\.?$/i.exec(text)
  if (suffix) {
    if (suffix[1].toLowerCase() === 'dr') negative = true
    text = text.slice(0, -suffix[0].length)
  }
  if (text.startsWith('-')) {
    negative = !negative
    text = text.slice(1)
  }
  if (!/^\d+(\.\d{1,4})?$/.test(text)) return null
  const paise = Math.round(Number(text) * 100)
  return negative ? -paise : paise
}

// ============================================================
// ROWS TO LINES
// ============================================================
export type ImportResult = { lines: ImportLine[]; skipped: { row: number; reason: string }[] }

// Every row below the header that has a date becomes a line; rows without one (page totals, footers) are skipped with a reason.
export function rowsToLines(rows: string[][], headerRow: number, map: ColumnMap): ImportResult {
  const lines: ImportLine[] = []
  const skipped: { row: number; reason: string }[] = []
  const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? '').trim() : '')

  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r]
    const rowNumber = r + 1
    const date = parseStatementDate(cell(row, map.date))
    if (!date) {
      // Totals and closing lines at the end of a statement have no date; they are not transactions.
      if (row.some((value) => value)) skipped.push({ row: rowNumber, reason: 'No date, so it is not a transaction (a total or note line)' })
      continue
    }
    const debit = parseStatementAmount(cell(row, map.debit))
    const credit = parseStatementAmount(cell(row, map.credit))
    if (debit === null || credit === null) {
      skipped.push({ row: rowNumber, reason: 'The money-out or money-in amount could not be read' })
      continue
    }
    // With one signed "Amount" column chosen for both, minus is money out and plus is money in;
    // with separate columns, each holds its own side, whatever sign the bank printed.
    const singleColumn = map.debit === map.credit
    const out = singleColumn ? Math.max(-debit, 0) : Math.abs(debit)
    const into = singleColumn ? Math.max(debit, 0) : Math.abs(credit)
    if (out > 0 && into > 0) {
      skipped.push({ row: rowNumber, reason: 'It has both money out and money in' })
      continue
    }
    if (out === 0 && into === 0) {
      skipped.push({ row: rowNumber, reason: 'It has no amount' })
      continue
    }
    const balance = map.balance >= 0 ? parseStatementAmount(cell(row, map.balance)) : null
    lines.push({
      txn_date: date,
      value_date: map.valueDate >= 0 ? parseStatementDate(cell(row, map.valueDate)) : null,
      description: cell(row, map.description) || 'Bank line',
      reference: /^0+$/.test(cell(row, map.reference)) ? '' : cell(row, map.reference),
      cheque_number: /^0+$/.test(cell(row, map.cheque)) ? '' : cell(row, map.cheque),
      debit_paise: out,
      credit_paise: into,
      statement_balance_paise: balance,
    })
  }
  return { lines, skipped }
}

// The same date, amount and reference already on the account means the line was imported before.
export function lineFingerprint(line: { txn_date: string; debit_paise: number; credit_paise: number; reference: string; description: string }): string {
  const ref = line.reference.replace(/^0+/, '')
  return [line.txn_date, line.debit_paise, line.credit_paise, ref || line.description.slice(0, 40).toLowerCase()].join('|')
}

// ============================================================
// SUGGESTED MATCHES
// ============================================================
export type Suggestable = { id: string; txn_date: string; debit_paise: number; credit_paise: number }
export type SuggestionCandidate = { value: string; date: string; direction: 'in' | 'out'; amount_paise: number }

const daysBetween = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000

// For each unmatched line, the record of the same amount and direction closest in date (within the window), never offering one record to two lines.
export function suggestMatches<C extends SuggestionCandidate>(lines: readonly Suggestable[], candidates: readonly C[], windowDays = 10): Map<string, C> {
  const pairs: { lineId: string; candidate: C; gap: number }[] = []
  for (const line of lines) {
    const amount = line.debit_paise || line.credit_paise
    const direction = line.debit_paise > 0 ? 'out' : 'in'
    for (const candidate of candidates) {
      if (candidate.amount_paise !== amount || candidate.direction !== direction) continue
      const gap = daysBetween(line.txn_date, candidate.date)
      if (gap <= windowDays) pairs.push({ lineId: line.id, candidate, gap })
    }
  }
  // Closest dates are paired first, so each record goes to the line it most likely belongs to.
  pairs.sort((a, b) => a.gap - b.gap)
  const chosen = new Map<string, C>()
  const used = new Set<string>()
  for (const pair of pairs) {
    if (chosen.has(pair.lineId) || used.has(pair.candidate.value)) continue
    chosen.set(pair.lineId, pair.candidate)
    used.add(pair.candidate.value)
  }
  return chosen
}
