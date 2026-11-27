import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const rateLimitedBody = {
  error: {
    code: "RATE_LIMITED",
    message: "Too many requests, please try again later",
  },
};

/** A general limit for every API route, per IP address, per 15 minutes. */
export function createApiRateLimit(limit: number) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: rateLimitedBody,
  });
}

/**
 * Brute-force protection for login: counts only FAILED attempts, per IP + email,
 * so one attacker can't lock out everyone, and a user who types the right password isn't blocked.
 */
export function createLoginRateLimit(limit: number) {
  return rateLimit({
    windowMs: FIFTEEN_MINUTES,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req: Request) => {
      const email =
        typeof req.body?.email === "string" ? req.body.email.toLowerCase() : "";
      return `${ipKeyGenerator(req.ip ?? "")}:${email}`;
    },
    message: {
      error: {
        code: "TOO_MANY_LOGIN_ATTEMPTS",
        message: "Too many failed login attempts. Try again in 15 minutes.",
      },
    },
  });
}
