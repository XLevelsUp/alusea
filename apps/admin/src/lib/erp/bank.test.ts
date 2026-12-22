import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { maskAccountNumber, matchKindOf, withBalance } from './bank.ts'

const line = (txn_date: string, line_no: number, debit_paise: number, credit_paise: number) => ({ txn_date, line_no, debit_paise, credit_paise })
const none = { expense_id: null, capital_inflow_id: null, ledger_entry_id: null, payment_id: null, transfer_id: null }

describe('withBalance', () => {
  test('runs from the opening balance in statement order, whatever order the lines arrive in', () => {
    const rows = withBalance([line('2026-09-07', 3, 2132000, 0), line('2026-08-29', 1, 0, 70000000), line('2026-08-31', 2, 0, 1000000)], 0)
    assert.deepEqual(
      rows.map((row) => row.balancePaise),
      [70000000, 71000000, 68868000]
    )
  })

  test('keeps same-day lines in the order they were printed', () => {
    const rows = withBalance([line('2026-11-19', 2, 5000, 0), line('2026-11-19', 1, 0, 10000)], 0)
    assert.deepEqual(
      rows.map((row) => row.line_no),
      [1, 2]
    )
    assert.equal(rows[1].balancePaise, 5000)
  })
})

describe('matchKindOf', () => {
  test('a line with no match is unmatched, and each match column gives its own kind', () => {
    assert.equal(matchKindOf(none), 'unmatched')
    assert.equal(matchKindOf({ ...none, expense_id: 'x' }), 'expense')
    assert.equal(matchKindOf({ ...none, transfer_id: 'x' }), 'transfer')
  })
})

describe('maskAccountNumber', () => {
  test('shows only the last four digits', () => {
    assert.equal(maskAccountNumber('99999843722330'), '•••• 2330')
    assert.equal(maskAccountNumber('123'), '123')
  })
})
