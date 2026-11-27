import type { CookieOptions, Request, Response } from "express";
import type { AppEnv } from "../../config/env.js";
import { currentUser } from "../../middleware/auth.js";
import { handle } from "../../middleware/validate.js";
import { loginBody, sessionIdParams } from "./auth.schemas.js";
import type { AuthService } from "./auth.service.js";

/** The refresh token lives only in this cookie. JavaScript in the page can't read it (httpOnly). */
export const REFRESH_COOKIE = "rove_rt";

export function createAuthController(service: AuthService, env: AppEnv) {
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production", // HTTPS only in production
    sameSite: "lax", // not sent on cross-site POSTs, which blocks CSRF on /refresh
    path: "/api/v1/auth", // sent only to the auth endpoints, not to every API call
  };

  type SessionResult = Awaited<ReturnType<AuthService["login"]>>;

  /** Sets the refresh cookie and returns everything else in the body. */
  function sendSession(res: Response, result: SessionResult) {
    const { refreshToken, refreshExpiresAt, ...body } = result;
    res.cookie(REFRESH_COOKIE, refreshToken, {
      ...cookieOptions,
      expires: refreshExpiresAt,
    });
    res.json({ data: body });
  }

  const readRefreshCookie = (req: Request): string | undefined =>
    req.cookies?.[REFRESH_COOKIE];

  return {
    login: handle({ body: loginBody }, async ({ body }, req, res) => {
      const result = await service.login({
        ...body,
        userAgent: req.get("user-agent") ?? null,
        ip: req.ip ?? null,
      });
      sendSession(res, result);
    }),

    refresh: handle({}, async (_input, req, res) => {
      try {
        sendSession(res, await service.refresh(readRefreshCookie(req)));
      } catch (error) {
        // A dead session's cookie is useless, so remove it (but not on a retryable race).
        const code = (error as { code?: string }).code;
        if (code !== "REFRESH_IN_PROGRESS") {
          res.clearCookie(REFRESH_COOKIE, cookieOptions);
        }
        throw error;
      }
    }),

    logout: handle({}, async (_input, req, res) => {
      await service.logout(readRefreshCookie(req));
      res.clearCookie(REFRESH_COOKIE, cookieOptions);
      res.status(204).end();
    }),

    logoutEverywhere: handle({}, async (_input, req, res) => {
      const result = await service.logoutEverywhere(currentUser(req));
      res.clearCookie(REFRESH_COOKIE, cookieOptions);
      res.json({ data: result });
    }),

    me: handle({}, async (_input, req, res) => {
      res.json({ data: await service.me(currentUser(req)) });
    }),

    listSessions: handle({}, async (_input, req, res) => {
      res.json({ data: await service.listSessions(currentUser(req)) });
    }),

    revokeSession: handle(
      { params: sessionIdParams },
      async ({ params }, req, res) => {
        await service.revokeOwnSession(currentUser(req), params.id);
        res.status(204).end();
      }
    ),
  };
}
