import { expect, it } from 'vitest';
import { parseCalendarDate } from '../src/calendar-date.ts';

it.each(['0000-01-01', '2000-02-29', '2011-12-30', '2024-02-29'])(
  'represents calendar date %s at midnight UTC',
  (value) =>
    expect(parseCalendarDate(value)?.toISOString()).toBe(
      value + 'T00:00:00.000Z',
    ),
);

it.each([
  '1900-02-29',
  '2025-02-30',
  '2025-13-01',
  '2025-2-01',
  '20250201',
  '2025-02-01T00:00:00Z',
])('rejects invalid or noncanonical calendar date %s', (value) =>
  expect(parseCalendarDate(value)).toBeNull(),
);
