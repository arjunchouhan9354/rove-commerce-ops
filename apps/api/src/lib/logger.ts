import { pino, type Logger } from "pino";
import type { Env } from "../config/env.js";

/** JSON logs in production (easy to search), readable colored logs in development. */
export function createLogger(env: Pick<Env, "NODE_ENV" | "LOG_LEVEL">): Logger {
  return pino({
    level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
    // Never write secrets to the logs, even by accident.
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
    ],
    transport:
      env.NODE_ENV === "development" ? { target: "pino-pretty" } : undefined,
  });
}
