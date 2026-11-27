/** Shapes returned by the API. Kept small and next to the code that uses them. */

export type Role = "ADMIN" | "MANAGER" | "WAREHOUSE" | "SUPPORT" | "VIEWER";

export const ROLES: Role[] = [
  "ADMIN",
  "MANAGER",
  "WAREHOUSE",
  "SUPPORT",
  "VIEWER",
];

export type Permission =
  | "dashboard:view"
  | "products:read"
  | "products:write"
  | "inventory:read"
  | "inventory:write"
  | "orders:read"
  | "orders:manage"
  | "orders:fulfil"
  | "marketplaces:read"
  | "marketplaces:manage"
  | "support:read"
  | "support:write"
  | "customers:read"
  | "activity:read"
  | "users:manage";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** What /auth/login and /auth/refresh return. */
export interface SessionData {
  user: User;
  permissions: Permission[];
  accessToken: string;
  expiresInSeconds: number;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paged<T> {
  data: T[];
  meta: PageMeta;
}

export interface DeviceSession {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  isCurrent: boolean;
}
