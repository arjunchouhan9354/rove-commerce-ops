import type { AppEnv } from "../../config/env.js";
import { AppError, notFound } from "../../errors/AppError.js";
import type { User } from "../../generated/prisma/client.js";
import { writeAudit } from "../../lib/audit.js";
import { signAccessToken, type AccessTokenClaims } from "../../lib/jwt.js";
import { verifyPassword } from "../../lib/password.js";
import type { PrismaClient } from "../../lib/prisma.js";
import {
  formatRefreshToken,
  hashSecret,
  newRefreshSecret,
  parseRefreshToken,
  sameHash,
} from "../../lib/refreshToken.js";
import { permissionsFor } from "./permissions.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * If a token that was replaced less than this long ago comes back, assume two browser tabs
 * refreshed at the same moment (not theft) and ask the slower one to retry.
 */
const ROTATION_GRACE_MS = 10_000;

/** The user as the API shows it (never the password hash). */
export function toPublicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

const invalidCredentials = () =>
  new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
const sessionExpired = () =>
  new AppError(
    401,
    "SESSION_EXPIRED",
    "Your session has ended. Please log in again."
  );
const refreshInProgress = () =>
  new AppError(
    409,
    "REFRESH_IN_PROGRESS",
    "Another tab just refreshed the session. Try again."
  );

export function createAuthService({
  prisma,
  env,
}: {
  prisma: PrismaClient;
  env: AppEnv;
}) {
  /** What login and refresh both return. The controller puts the refresh token in a cookie. */
  function buildSessionResult(
    user: User,
    sessionId: string,
    refreshSecret: string,
    refreshExpiresAt: Date
  ) {
    const accessToken = signAccessToken(
      { userId: user.id, role: user.role, sessionId },
      env.JWT_ACCESS_SECRET,
      env.ACCESS_TOKEN_TTL_MINUTES
    );
    return {
      user: toPublicUser(user),
      permissions: permissionsFor(user.role),
      accessToken,
      expiresInSeconds: env.ACCESS_TOKEN_TTL_MINUTES * 60,
      refreshToken: formatRefreshToken(sessionId, refreshSecret),
      refreshExpiresAt,
    };
  }

  async function revokeSession(sessionId: string) {
    await prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  return {
    async login(input: {
      email: string;
      password: string;
      userAgent: string | null;
      ip: string | null;
    }) {
      const user = await prisma.user.findUnique({
        where: { email: input.email },
      });
      // Same error (and same timing) for "no such user" and "wrong password".
      const passwordOk = await verifyPassword(
        input.password,
        user?.passwordHash ?? null
      );
      if (!user || !passwordOk) throw invalidCredentials();
      if (!user.isActive) {
        throw new AppError(
          403,
          "ACCOUNT_DISABLED",
          "This account has been deactivated"
        );
      }

      const secret = newRefreshSecret();
      const expiresAt = new Date(
        Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS
      );
      const session = await prisma.session.create({
        data: {
          userId: user.id,
          refreshTokenHash: hashSecret(secret),
          userAgent: input.userAgent?.slice(0, 255) ?? null,
          ip: input.ip,
          expiresAt,
        },
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
      return buildSessionResult(user, session.id, secret, expiresAt);
    },

    /**
     * Swaps a refresh token for a new access token AND a new refresh token (rotation).
     * Each refresh token works once. If an old one is used again, someone may have copied it,
     * so the whole session is ended.
     */
    async refresh(rawToken: string | undefined) {
      const parsed = rawToken ? parseRefreshToken(rawToken) : null;
      if (!parsed) throw sessionExpired();

      const session = await prisma.session.findUnique({
        where: { id: parsed.sessionId },
        include: { user: true },
      });
      if (!session || session.revokedAt || session.expiresAt <= new Date()) {
        throw sessionExpired();
      }

      const presentedHash = hashSecret(parsed.secret);
      if (!sameHash(presentedHash, session.refreshTokenHash)) {
        const justReplaced =
          session.previousTokenHash !== null &&
          sameHash(presentedHash, session.previousTokenHash) &&
          session.rotatedAt !== null &&
          Date.now() - session.rotatedAt.getTime() < ROTATION_GRACE_MS;
        if (justReplaced) throw refreshInProgress();

        // An old token came back: treat it as stolen and end the session for everyone holding it.
        await revokeSession(session.id);
        await writeAudit(prisma, {
          actorId: session.userId,
          action: "auth.refresh_token_reused",
          entityType: "user",
          entityId: session.userId,
          summary: `Ended a session for ${session.user.email}: an old refresh token was reused`,
        });
        throw new AppError(
          401,
          "REFRESH_TOKEN_REUSED",
          "This session was ended for your safety. Please log in again."
        );
      }

      if (!session.user.isActive) {
        await revokeSession(session.id);
        throw sessionExpired();
      }

      // Rotate. The WHERE on the current hash makes this safe if two requests race:
      // only one of them can replace the token; the other gets 0 rows and is asked to retry.
      const secret = newRefreshSecret();
      const now = new Date();
      const rotated = await prisma.session.updateMany({
        where: { id: session.id, refreshTokenHash: session.refreshTokenHash },
        data: {
          previousTokenHash: session.refreshTokenHash,
          refreshTokenHash: hashSecret(secret),
          rotatedAt: now,
          lastUsedAt: now,
        },
      });
      if (rotated.count === 0) throw refreshInProgress();

      return buildSessionResult(
        session.user,
        session.id,
        secret,
        session.expiresAt
      );
    },

    /** Ends the session the refresh cookie belongs to. Never fails: logging out should always work. */
    async logout(rawToken: string | undefined) {
      const parsed = rawToken ? parseRefreshToken(rawToken) : null;
      if (!parsed) return;
      const session = await prisma.session.findUnique({
        where: { id: parsed.sessionId },
      });
      if (
        session &&
        sameHash(hashSecret(parsed.secret), session.refreshTokenHash)
      ) {
        await revokeSession(session.id);
      }
    },

    /** Logs the user out on every device. */
    async logoutEverywhere(caller: AccessTokenClaims) {
      const { count } = await prisma.session.updateMany({
        where: { userId: caller.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return { revokedSessions: count };
    },

    async me(caller: AccessTokenClaims) {
      const user = await prisma.user.findUnique({
        where: { id: caller.userId },
      });
      if (!user || !user.isActive) throw sessionExpired();
      return {
        user: toPublicUser(user),
        permissions: permissionsFor(user.role),
      };
    },

    async listSessions(caller: AccessTokenClaims) {
      const sessions = await prisma.session.findMany({
        where: {
          userId: caller.userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { lastUsedAt: "desc" },
      });
      return sessions.map((session) => ({
        id: session.id,
        userAgent: session.userAgent,
        ip: session.ip,
        createdAt: session.createdAt,
        lastUsedAt: session.lastUsedAt,
        expiresAt: session.expiresAt,
        isCurrent: session.id === caller.sessionId,
      }));
    },

    /** Ends one of the caller's own sessions (e.g. "log out my phone"). */
    async revokeOwnSession(caller: AccessTokenClaims, sessionId: string) {
      const { count } = await prisma.session.updateMany({
        where: { id: sessionId, userId: caller.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count === 0) throw notFound("Session");
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
