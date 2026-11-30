import { isValid } from 'date-fns/isValid';
import { parseISO } from 'date-fns/parseISO';

export function parseCalendarDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = parseISO(value + 'T00:00:00Z');
  return isValid(date) ? date : null;
}
