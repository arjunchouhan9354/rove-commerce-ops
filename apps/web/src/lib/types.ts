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

export type ProductStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
export const PRODUCT_STATUSES: ProductStatus[] = [
  "DRAFT",
  "ACTIVE",
  "ARCHIVED",
];

export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  productCount: number;
  children: CategoryNode[];
}

export interface ProductListItem {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  status: ProductStatus;
  updatedAt: string;
  category: { id: string; name: string } | null;
  image: { url: string; alt: string | null } | null;
  variantCount: number;
  minPriceCents: number | null;
  maxPriceCents: number | null;
}

export interface Variant {
  id: string;
  sku: string;
  name: string;
  attributes: Record<string, string>;
  priceCents: number;
  compareAtCents: number | null;
  costCents: number | null;
  barcode: string | null;
  stock: { onHand: number; reserved: number; available: number };
  listingCount: number;
}

export interface ProductMedia {
  id: string;
  url: string;
  alt: string | null;
  sortOrder: number;
}

export interface ActivityEntry {
  id: string;
  action: string;
  summary: string;
  actorName: string;
  createdAt: string;
}

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  brand: string | null;
  status: ProductStatus;
  categoryId: string | null;
  category: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  variants: Variant[];
  media: ProductMedia[];
  activity: ActivityEntry[];
}
