import jwt from "jsonwebtoken";
import type { Role } from "../generated/prisma/client.js";
import { ROLES } from "../modules/auth/permissions.js";

const ISSUER = "rove-commerce-ops";

/** What the access token says about the caller. `sid` is the session (device) it belongs to. */
export interface AccessTokenClaims {
  userId: string;
  role: Role;
  sessionId: string;
}

export function signAccessToken(
  claims: AccessTokenClaims,
  secret: string,
  ttlMinutes: number
): string {
  return jwt.sign({ role: claims.role, sid: claims.sessionId }, secret, {
    algorithm: "HS256",
    subject: claims.userId,
    issuer: ISSUER,
    expiresIn: ttlMinutes * 60,
  });
}

/** Returns the claims, or null if the token is invalid, expired, or signed some other way. */
export function verifyAccessToken(
  token: string,
  secret: string
): AccessTokenClaims | null {
  try {
    // Pinning the algorithm blocks "alg: none" and algorithm-swap tricks.
    const payload = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      issuer: ISSUER,
    });
    if (typeof payload === "string") return null;
    const { sub, role, sid } = payload;
    if (typeof sub !== "string" || typeof sid !== "string") return null;
    if (!ROLES.includes(role)) return null;
    return { userId: sub, role, sessionId: sid };
  } catch {
    return null;
  }
}
