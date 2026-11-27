import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * A refresh token looks like "<sessionId>.<secret>".
 * - The session ID tells us which row to check, without searching every session.
 * - The secret is 32 random bytes. We store only its SHA-256 hash, so a leaked
 *   database can't be used to log in.
 *
 * SHA-256 (fast) is fine here because the secret is long and random. Passwords use
 * bcrypt (slow) because people choose short, guessable ones.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function newRefreshSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function formatRefreshToken(sessionId: string, secret: string): string {
  return `${sessionId}.${secret}`;
}

export function parseRefreshToken(
  token: string
): { sessionId: string; secret: string } | null {
  const [sessionId, secret, extra] = token.split(".");
  if (!sessionId || !secret || extra !== undefined || !UUID.test(sessionId)) {
    return null;
  }
  return { sessionId, secret };
}

/** Compares two hashes in constant time (no early exit that leaks how many characters matched). */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
