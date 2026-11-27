import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A short-lived download link the API signs itself (used with local storage; S3 makes its own).
 *
 * Why not just a normal API call? A browser opening a link can't send our Authorization header
 * (the access token lives in JavaScript memory). So the API first checks the user's permission,
 * then returns a link that carries proof it was issued by us: an HMAC of the file id and an
 * expiry time. Changing either one breaks the signature.
 */

function sign(secret: string, id: string, expires: number) {
  return createHmac("sha256", secret)
    .update(`attachment:${id}:${expires}`)
    .digest("base64url");
}

export function createSignedPath(
  basePath: string,
  id: string,
  secret: string,
  ttlSeconds: number
) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `${basePath}?expires=${expires}&signature=${sign(secret, id, expires)}`;
}

export function isValidSignature(
  id: string,
  expires: number,
  signature: string,
  secret: string
) {
  if (!Number.isFinite(expires) || expires < Date.now() / 1000) return false;
  const expected = Buffer.from(sign(secret, id, expires));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
