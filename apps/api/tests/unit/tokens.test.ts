import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { signAccessToken, verifyAccessToken } from "../../src/lib/jwt.js";
import {
  formatRefreshToken,
  parseRefreshToken,
  sameHash,
} from "../../src/lib/refreshToken.js";

const SECRET = "unit-test-secret-that-is-at-least-32-chars";
const claims = {
  userId: "11111111-1111-4111-8111-111111111111",
  role: "MANAGER" as const,
  sessionId: "22222222-2222-4222-8222-222222222222",
};

describe("access tokens", () => {
  it("round-trips the claims", () => {
    const token = signAccessToken(claims, SECRET, 15);
    expect(verifyAccessToken(token, SECRET)).toEqual(claims);
  });

  it("rejects a token signed with another secret", () => {
    const token = signAccessToken(
      claims,
      "another-secret-that-is-at-least-32-chars",
      15
    );
    expect(verifyAccessToken(token, SECRET)).toBeNull();
  });

  it('rejects an unsigned "alg: none" token', () => {
    const forged = jwt.sign({ role: "ADMIN", sid: claims.sessionId }, "", {
      algorithm: "none",
      subject: claims.userId,
      issuer: "rove-commerce-ops",
    });
    expect(verifyAccessToken(forged, SECRET)).toBeNull();
  });

  it("rejects an expired token", () => {
    const expired = jwt.sign({ role: "ADMIN", sid: claims.sessionId }, SECRET, {
      algorithm: "HS256",
      subject: claims.userId,
      issuer: "rove-commerce-ops",
      expiresIn: -10,
    });
    expect(verifyAccessToken(expired, SECRET)).toBeNull();
  });

  it("rejects an unknown role", () => {
    const token = jwt.sign(
      { role: "SUPERUSER", sid: claims.sessionId },
      SECRET,
      {
        algorithm: "HS256",
        subject: claims.userId,
        issuer: "rove-commerce-ops",
      }
    );
    expect(verifyAccessToken(token, SECRET)).toBeNull();
  });
});

describe("refresh tokens", () => {
  it("parses what it formats", () => {
    const token = formatRefreshToken(claims.sessionId, "abc123");
    expect(parseRefreshToken(token)).toEqual({
      sessionId: claims.sessionId,
      secret: "abc123",
    });
  });

  it("rejects malformed tokens", () => {
    expect(parseRefreshToken("not-a-token")).toBeNull();
    expect(parseRefreshToken("not-a-uuid.secret")).toBeNull();
    expect(parseRefreshToken(`${claims.sessionId}.a.b`)).toBeNull();
  });

  it("compares hashes safely, including different lengths", () => {
    expect(sameHash("abc", "abc")).toBe(true);
    expect(sameHash("abc", "abd")).toBe(false);
    expect(sameHash("abc", "abcd")).toBe(false);
  });
});
