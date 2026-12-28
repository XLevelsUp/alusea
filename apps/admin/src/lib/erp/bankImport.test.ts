import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { detectColumns, findHeaderRow, lineFingerprint, parseCsv, parseStatementAmount, parseStatementDate, rowsToLines, suggestMatches } from './bankImport.ts'

// Shaped like an HDFC export: account details above the table, then Date, Narration, Chq./Ref.No., Value Dt, Withdrawal Amt., Deposit Amt., Closing Balance.
const HDFC_CSV = [
  'HDFC BANK Ltd.,,,,,,',
  'M/S. EXAMPLE TRADERS,,,,,,',
  'Account No :,12345678901234,,,,,',
  'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
  '29/08/26,CASH DEPOSIT EXAMPLE,00000000000111222,29/08/26,,"5,00,000.00","5,00,000.00"',
  '07/09/26,"NEFT DR-UTIB0000034-A KUMAR-NETBANK, MUM",HDFCN00000000001,07/09/26,"15,000.00",,"4,85,000.00"',
  ',,,,,,',
  'STATEMENT SUMMARY,,,,,,',
].join('\r\n')

describe('parseCsv', () => {
  test('keeps quoted commas inside one cell and drops empty rows', () => {
    const rows = parseCsv(HDFC_CSV)
    assert.equal(rows.length, 7)
    assert.equal(rows[5][1], 'NEFT DR-UTIB0000034-A KUMAR-NETBANK, MUM')
  })

  test('reads tab-separated files too', () => {
    assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']])
  })
})

describe('header and columns', () => {
  test('skips the bank preamble and recognises HDFC column names', () => {
    const rows = parseCsv(HDFC_CSV)
    const header = findHeaderRow(rows)
    assert.equal(header, 3)
    assert.deepEqual(detectColumns(rows[header]), { date: 0, valueDate: 3, description: 1, reference: -1, cheque: 2, debit: 4, credit: 5, balance: 6 })
  })

  test('recognises CUB-style Debit and Credit columns', () => {
    const map = detectColumns(['Date', 'Description', 'Cheque No.', 'Debit', 'Credit', 'Balance'])
    assert.equal(map.debit, 3)
    assert.equal(map.credit, 4)
    assert.equal(map.balance, 5)
  })
})

describe('parseStatementDate', () => {
  test('reads day-first Indian formats, ISO and Excel day numbers', () => {
    assert.equal(parseStatementDate('29/08/2026'), '2026-08-29')
    assert.equal(parseStatementDate('29/08/26'), '2026-08-29')
    assert.equal(parseStatementDate('07-09-2026'), '2026-09-07')
    assert.equal(parseStatementDate('29 Aug 2026'), '2026-08-29')
    assert.equal(parseStatementDate('29-Aug-26'), '2026-08-29')
    assert.equal(parseStatementDate('2026-08-29'), '2026-08-29')
    assert.equal(parseStatementDate('46263'), '2026-08-29')
  })

  test('refuses text and impossible dates', () => {
    assert.equal(parseStatementDate('STATEMENT SUMMARY'), null)
    assert.equal(parseStatementDate('31/02/2026'), null)
    assert.equal(parseStatementDate(''), null)
  })
})

describe('parseStatementAmount', () => {
  test('reads Indian grouping, the rupee sign, Cr/Dr and brackets', () => {
    assert.equal(parseStatementAmount('7,00,000.00'), 70000000)
    assert.equal(parseStatementAmount('₹ 385.86'), 38586)
    assert.equal(parseStatementAmount('500.00 Cr'), 50000)
    assert.equal(parseStatementAmount('500.00 Dr'), -50000)
    assert.equal(parseStatementAmount('(250.00)'), -25000)
    assert.equal(parseStatementAmount(''), 0)
    assert.equal(parseStatementAmount('abc'), null)
  })
})

describe('rowsToLines', () => {
  test('turns transactions into lines and skips the summary row', () => {
    const rows = parseCsv(HDFC_CSV)
    const header = findHeaderRow(rows)
    const { lines, skipped } = rowsToLines(rows, header, detectColumns(rows[header]))
    assert.equal(lines.length, 2)
    assert.deepEqual(lines[0], {
      txn_date: '2026-08-29',
      value_date: '2026-08-29',
      description: 'CASH DEPOSIT EXAMPLE',
      reference: '',
      cheque_number: '00000000000111222',
      debit_paise: 0,
      credit_paise: 50000000,
      statement_balance_paise: 50000000,
    })
    assert.equal(lines[1].debit_paise, 1500000)
    assert.equal(skipped.length, 1)
  })

  test('a single signed amount column: minus is money out, plus is money in', () => {
    const rows = [['Date', 'Description', 'Amount'], ['01/12/2026', 'IMPS', '-17.70'], ['02/12/2026', 'UPI', '51000']]
    const { lines } = rowsToLines(rows, 0, { date: 0, valueDate: -1, description: 1, reference: -1, cheque: -1, debit: 2, credit: 2, balance: -1 })
    assert.deepEqual(lines.map((line) => [line.debit_paise, line.credit_paise]), [[1770, 0], [0, 5100000]])
  })
})

describe('lineFingerprint', () => {
  test('the same date, amount and reference is the same line, with or without leading zeros', () => {
    const a = { txn_date: '2026-09-07', debit_paise: 1500000, credit_paise: 0, reference: 'HDFCN00000000001', description: 'x' }
    assert.equal(lineFingerprint(a), lineFingerprint({ ...a, description: 'y' }))
    assert.equal(lineFingerprint({ ...a, reference: '000123' }), lineFingerprint({ ...a, reference: '123' }))
  })
})

describe('suggestMatches', () => {
  test('pairs each line with the closest record of the same amount and never reuses a record', () => {
    const lines = [
      { id: 'rent-sep', txn_date: '2026-09-08', debit_paise: 6000000, credit_paise: 0 },
      { id: 'rent-oct', txn_date: '2026-10-09', debit_paise: 6000000, credit_paise: 0 },
      { id: 'refund', txn_date: '2026-10-02', debit_paise: 0, credit_paise: 300 },
    ]
    const candidates = [
      { value: 'expense_id:a', date: '2026-10-08', direction: 'out' as const, amount_paise: 6000000 },
      { value: 'expense_id:b', date: '2026-09-08', direction: 'out' as const, amount_paise: 6000000 },
      { value: 'expense_id:c', date: '2026-10-02', direction: 'out' as const, amount_paise: 300 },
    ]
    const chosen = suggestMatches(lines, candidates)
    assert.equal(chosen.get('rent-sep')?.value, 'expense_id:b')
    assert.equal(chosen.get('rent-oct')?.value, 'expense_id:a')
    // Money in never matches money out, even of the same amount.
    assert.equal(chosen.has('refund'), false)
  })

  test('nothing outside the date window is suggested', () => {
    const chosen = suggestMatches([{ id: 'x', txn_date: '2026-01-01', debit_paise: 100, credit_paise: 0 }], [{ value: 'v', date: '2026-03-01', direction: 'out', amount_paise: 100 }])
    assert.equal(chosen.size, 0)
  })
})
