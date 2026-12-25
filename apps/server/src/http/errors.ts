import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

/** Throw this anywhere in a route to send a clean error reply. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}

export function tooMany(waitMs: number): HttpError {
  return new HttpError(429, "too_many_requests", "Too many tries. Please wait a little.", waitMs);
}

// Every error ends up here. Unexpected ones are logged, and the caller only sees "server_error".
export const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    if (error.retryAfterMs > 0) res.set("Retry-After", String(Math.ceil(error.retryAfterMs / 1000)));
    res.status(error.status).json({ error: error.code, message: error.message });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ error: "invalid_input", message: error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  if (error.status >= 400 && error.status < 500) {
    res.status(error.status).json({ error: "bad_request" }); // for example broken JSON
    return;
  }
  console.error(error);
  res.status(500).json({ error: "server_error" });
};
