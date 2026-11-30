export interface ExtractionAudit {
  request: unknown;
  response: unknown;
  model: string;
  usage: { input_tokens?: number; output_tokens?: number } | null;
  durationMs: number;
}

export class ExtractionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly transient = false,
    readonly retryAfterMs = 0,
    readonly audit?: ExtractionAudit,
  ) {
    super(message);
  }
}
