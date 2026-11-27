import type { SessionData } from "./types";

/**
 * Talks to the Express API through this site's own /api path (Next.js forwards it).
 *
 * Tokens:
 * - The ACCESS token (15 min) is kept only in this variable, in memory. It's not in
 *   localStorage, so a script injected into the page can't steal a long-lived token.
 * - The REFRESH token is an httpOnly cookie the browser sends to /api/v1/auth/* by itself.
 *   This code never sees it.
 *
 * When a request gets 401 (access token expired), we refresh once and retry the request.
 */

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** The Authorization header, for the rare request that can't go through api() (the live stream). */
export function authHeaders(): Record<string, string> {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

/** An error response from the API: { error: { code, message, details } }. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: { field: string; message: string }[]
  ) {
    super(message);
  }
}

// The auth context subscribes to these so the UI follows the session.
type SessionListener = (session: SessionData | null) => void;
let sessionListener: SessionListener | null = null;
export function onSessionChange(listener: SessionListener) {
  sessionListener = listener;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestNewSession(attempt = 0): Promise<SessionData | null> {
  const res = await fetch("/api/v1/auth/refresh", { method: "POST" });
  // Another tab refreshed at the same moment: its new cookie is now ours, so just try again.
  if (res.status === 409 && attempt < 2) {
    await sleep(300);
    return requestNewSession(attempt + 1);
  }
  if (!res.ok) {
    setAccessToken(null);
    sessionListener?.(null);
    return null;
  }
  const { data } = (await res.json()) as { data: SessionData };
  setAccessToken(data.accessToken);
  sessionListener?.(data);
  return data;
}

// If several requests get 401 at once, they all wait for ONE refresh instead of starting one each.
let refreshInFlight: Promise<SessionData | null> | null = null;

export function refreshSession(): Promise<SessionData | null> {
  refreshInFlight ??= requestNewSession().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

type Query = Record<string, string | number | boolean | undefined | null>;

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Query;
}

function buildUrl(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

function send(url: string, { method = "GET", body }: RequestOptions) {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  // File uploads: the browser sets the multipart Content-Type (with its boundary) itself.
  if (body instanceof FormData) {
    return fetch(url, { method, headers, body });
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Calls the API and returns the parsed JSON body (usually { data } or { data, meta }). */
export async function api<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const url = buildUrl(path, options.query);
  let res = await send(url, options);

  if (res.status === 401 && !path.startsWith("/api/v1/auth/login")) {
    const session = await refreshSession();
    if (!session) {
      throw new ApiError(
        401,
        "SESSION_EXPIRED",
        "Your session has ended. Please log in again."
      );
    }
    res = await send(url, options);
  }

  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      json?.error?.code ?? "UNKNOWN_ERROR",
      json?.error?.message ?? `Request failed (${res.status})`,
      json?.error?.details
    );
  }
  return json as T;
}
