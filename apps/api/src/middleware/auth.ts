import type { Request, RequestHandler } from "express";
import { forbidden, unauthorized } from "../errors/AppError.js";
import { verifyAccessToken, type AccessTokenClaims } from "../lib/jwt.js";
import { can, type Permission } from "../modules/auth/permissions.js";

/** Checks the `Authorization: Bearer <token>` header and puts the caller on `req.user`. */
export function createRequireAuth(secret: string): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    const claims = token ? verifyAccessToken(token, secret) : null;
    if (!claims) return next(unauthorized());
    req.user = claims;
    next();
  };
}

/** Allows the request only if the caller's role has every listed permission. Use after requireAuth. */
export function requirePermission(
  ...permissions: Permission[]
): RequestHandler {
  return (req, _res, next) => {
    const user = req.user;
    if (!user) return next(unauthorized());
    const allowed = permissions.every((permission) =>
      can(user.role, permission)
    );
    next(allowed ? undefined : forbidden());
  };
}

/** The logged-in caller. Only call it on routes behind requireAuth. */
export function currentUser(req: Request): AccessTokenClaims {
  if (!req.user) throw unauthorized();
  return req.user;
}
