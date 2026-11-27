import type { AccessTokenClaims } from "../lib/jwt.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth after the access token is verified. */
      user?: AccessTokenClaims;
    }
  }
}

export {};
