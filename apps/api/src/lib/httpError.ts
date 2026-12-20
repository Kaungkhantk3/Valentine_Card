/** Error carrying an HTTP status; rendered by the global error handler. */
export class HttpError extends Error {
  readonly statusCode: number;
  /** Optional structured body for `error` (e.g. flattened zod errors). */
  readonly details: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.details = details;
  }
}
