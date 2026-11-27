import bcrypt from "bcryptjs";

const COST = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

// A real bcrypt hash of a throwaway value, created once on first use.
let dummyHash: Promise<string> | null = null;

/**
 * Checks a password. When the user doesn't exist (hash is null), it still runs one bcrypt
 * comparison, so "unknown email" and "wrong password" take the same time and an attacker
 * can't use response time to find out which emails have accounts.
 */
export async function verifyPassword(
  password: string,
  hash: string | null
): Promise<boolean> {
  if (!hash) {
    dummyHash ??= bcrypt.hash("not-a-real-password", COST);
    await bcrypt.compare(password, await dummyHash);
    return false;
  }
  return bcrypt.compare(password, hash);
}
