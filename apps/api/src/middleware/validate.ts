import type { Request, RequestHandler, Response } from "express";
import type { z, ZodType } from "zod";
import { AppError } from "../errors/AppError.js";

interface Schemas {
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
}

/** The validated input: each part has the type of its schema (or is undefined when there's no schema). */
type ValidInput<S extends Schemas> = {
  [K in keyof Required<Schemas>]: S[K] extends ZodType
    ? z.output<S[K]>
    : undefined;
};

/**
 * Wraps a route handler with validation.
 *
 *   handle({ body: loginSchema }, async ({ body }, req, res) => { ... })
 *
 * 1. Checks params, query and body against their Zod schemas.
 * 2. If anything is wrong, responds 400 VALIDATION_ERROR listing every problem (field + message).
 * 3. Otherwise calls the handler with the parsed, typed values (strings already converted to
 *    numbers, defaults applied, unknown fields removed or rejected).
 *
 * Errors thrown inside the handler go to the error handler (Express 5 catches async errors).
 */
export function handle<S extends Schemas>(
  schemas: S,
  handler: (
    input: ValidInput<S>,
    req: Request,
    res: Response
  ) => Promise<void> | void
): RequestHandler {
  return async (req, res) => {
    const input: Record<string, unknown> = {};
    const problems: { location: string; field: string; message: string }[] = [];

    for (const location of ["params", "query", "body"] as const) {
      const schema = schemas[location];
      if (!schema) continue;
      const result = schema.safeParse(req[location] ?? {});
      if (result.success) {
        input[location] = result.data;
      } else {
        for (const issue of result.error.issues) {
          problems.push({
            location,
            field: issue.path.join("."),
            message: issue.message,
          });
        }
      }
    }

    if (problems.length > 0) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Some fields are invalid",
        problems
      );
    }
    await handler(input as ValidInput<S>, req, res);
  };
}
