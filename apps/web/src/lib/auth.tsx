"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, onSessionChange, refreshSession, setAccessToken } from "./api";
import type { Permission, SessionData, User } from "./types";

type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; user: User; permissions: Permission[] };

interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** For hiding buttons and menu items. The API still checks every request. */
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const toState = (session: SessionData | null): AuthState =>
  session
    ? {
        status: "authenticated",
        user: session.user,
        permissions: session.permissions,
      }
    : { status: "anonymous" };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const queryClient = useQueryClient();

  useEffect(() => {
    // Any refresh (or failed refresh) anywhere in the app updates who is logged in.
    onSessionChange((session) => setState(toState(session)));
    // On page load the access token (memory) is gone, but the refresh cookie may still be valid.
    refreshSession();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api<{ data: SessionData }>("/api/v1/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setAccessToken(data.accessToken);
    setState(toState(data));
  }, []);

  const logout = useCallback(async () => {
    await api("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccessToken(null);
    queryClient.clear(); // don't show the previous user's data to the next one
    setState({ status: "anonymous" });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login,
      logout,
      can: (permission) =>
        state.status === "authenticated" &&
        state.permissions.includes(permission),
    }),
    [state, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}

/** The logged-in user. Only use inside pages behind the (app) layout, which guarantees login. */
export function useCurrentUser(): User {
  const { state } = useAuth();
  if (state.status !== "authenticated") throw new Error("Not logged in");
  return state.user;
}
