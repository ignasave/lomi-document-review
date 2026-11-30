import { DrizzleQueryError } from 'drizzle-orm';

// Drizzle includes bound values in query errors. Logs and queue failures may outlive the request.
export function sanitizeDatabaseError(error: Error): Error;
export function sanitizeDatabaseError(error: unknown): unknown;
export function sanitizeDatabaseError(error: unknown) {
  if (!(error instanceof DrizzleQueryError)) return error;
  const cause = error.cause;
  const code =
    cause instanceof Error && 'code' in cause ? cause.code : undefined;
  const state =
    typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)
      ? ` (SQLSTATE ${code})`
      : '';
  return new Error(`Database query failed${state}.`);
}
