import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";

/** An error with an HTTP status and a message safe to show the user. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Wraps an async route so thrown errors become clean JSON responses. */
export function route(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;
  if (error instanceof HttpError) {
    res.status(error.status).json({ message: error.message, ...error.data });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ message: "Invalid request", errors: error.errors });
    return;
  }
  const status = (error as { status?: number })?.status;
  if (status === 413) {
    res.status(413).json({ message: "That image is too large." });
    return;
  }
  console.error("Unhandled API error:", error);
  res.status(500).json({ message: "Something went wrong" });
}
