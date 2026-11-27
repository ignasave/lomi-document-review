import { describe, expect, it } from 'vitest'
import { formatValue, parseCorrection } from '../src/documents/presentation'
import { isActive } from '../src/documents/queries'

describe('invoice and report field presentation', () => {
  it('round trips cents and permits zero, never silently rounding user input', () => {
    expect(formatValue('total_amount', 523029)).toBe('$5,230.29')
    expect(parseCorrection('total_amount', '5230.29')).toBe(523029)
    expect(parseCorrection('total_amount', '0')).toBe(0)
    expect(() => parseCorrection('total_amount', '12.345')).toThrow()
    expect(() => parseCorrection('total_amount', '')).toThrow()
  })
  it('keeps percentage points unchanged and recognizes invalid dates', () => {
    expect(formatValue('vacancy_rate', 4.2)).toBe('4.2%')
    expect(formatValue('vacancy_rate', 4.123456789)).toBe('4.123456789%')
    expect(formatValue('due_date', '2024-02-29')).toBe('Feb 29, 2024')
    expect(parseCorrection('vacancy_rate', '4.2')).toBe(4.2)
    expect(() => parseCorrection('due_date', '2025-02-30')).toThrow()
  })
  it('treats only queued and extracting documents as active', () => {
    expect(
      ['queued', 'extracting', 'failed', 'extracted'].map((s) =>
        isActive(s as Parameters<typeof isActive>[0]),
      ),
    ).toEqual([true, true, false, false])
  })
})
