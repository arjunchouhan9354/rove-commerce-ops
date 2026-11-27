/**
 * An expected error with an HTTP status and a stable code the frontend can check.
 * Services throw these; the error handler turns them into JSON responses.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what: string) =>
  new AppError(404, "NOT_FOUND", `${what} not found`);
export const conflict = (code: string, message: string) =>
  new AppError(409, code, message);
export const forbidden = (message = "You don't have permission to do this") =>
  new AppError(403, "FORBIDDEN", message);
export const unauthorized = (message = "Please log in") =>
  new AppError(401, "UNAUTHORIZED", message);
