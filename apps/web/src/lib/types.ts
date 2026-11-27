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

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  city: string | null;
}

export interface StockRow {
  id: string;
  variantId: string;
  sku: string;
  variantName: string;
  productId: string;
  productName: string;
  warehouseId: string;
  warehouseCode: string;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface InventorySummary {
  rows: number;
  unitsOnHand: number;
  unitsReserved: number;
  lowStock: number;
  outOfStock: number;
}

export interface WarehouseLevel {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
}

export interface VariantStock {
  id: string;
  sku: string;
  name: string;
  product: { id: string; name: string };
  levels: WarehouseLevel[];
}

export type MovementType =
  | "ADJUSTMENT"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "RESERVE"
  | "RELEASE"
  | "SHIP";

export interface StockMovement {
  id: string;
  type: MovementType;
  quantity: number;
  reason: string | null;
  refType: string | null;
  refId: string | null;
  sku: string;
  warehouseCode: string;
  actorName: string;
  createdAt: string;
}

export type OrderStatus =
  "PENDING" | "CONFIRMED" | "PACKED" | "SHIPPED" | "DELIVERED" | "CANCELLED";
export const ORDER_STATUSES: OrderStatus[] = [
  "PENDING",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

export interface OrderListItem {
  id: string;
  orderNumber: string;
  externalOrderId: string | null;
  status: OrderStatus;
  totalCents: number;
  currency: string;
  placedAt: string;
  customer: { id: string; name: string };
  marketplace: { code: string; name: string } | null;
  warehouse: { code: string };
  itemCount: number;
}

export interface OrderItem {
  id: string;
  variantId: string;
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface OrderHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  actorName: string;
  createdAt: string;
}

export interface OrderDetail {
  id: string;
  orderNumber: string;
  externalOrderId: string | null;
  status: OrderStatus;
  version: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  trackingNumber: string | null;
  cancelReason: string | null;
  placedAt: string;
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    city: string | null;
  };
  marketplace: { id: string; code: string; name: string } | null;
  warehouse: { id: string; code: string; name: string };
  items: OrderItem[];
  statusHistory: OrderHistoryEntry[];
  nextActions: OrderStatus[];
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  orderCount: number;
}

export interface VariantSearchResult {
  id: string;
  sku: string;
  name: string;
  priceCents: number;
  available: number;
  product: { id: string; name: string; status: ProductStatus };
}

export interface Marketplace {
  id: string;
  code: string;
  name: string;
}

export type SyncStatus = "PENDING" | "SYNCING" | "SYNCED" | "FAILED";
export const SYNC_STATUSES: SyncStatus[] = [
  "PENDING",
  "SYNCING",
  "SYNCED",
  "FAILED",
];

export interface MarketplaceOverview {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  listings: Record<SyncStatus, number>;
  lastSyncedAt: string | null;
}

export interface Listing {
  id: string;
  externalId: string | null;
  priceOverrideCents: number | null;
  stockBuffer: number;
  stockOverride: number | null;
  isActive: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  updatedAt: string;
  marketplace: { id: string; code: string; name: string };
  variant: {
    id: string;
    sku: string;
    name: string;
    priceCents: number;
    product: { id: string; name: string };
  };
  effectivePriceCents: number;
  effectiveQuantity: number;
}

export interface SyncRun {
  id: string;
  type: "LISTING_SYNC" | "ORDER_IMPORT";
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  itemsTotal: number;
  itemsSucceeded: number;
  itemsFailed: number;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  marketplace: { name: string };
}

export type TicketPriority = "URGENT" | "HIGH" | "MEDIUM" | "LOW";
export const TICKET_PRIORITIES: TicketPriority[] = [
  "URGENT",
  "HIGH",
  "MEDIUM",
  "LOW",
];
export type TicketStatus =
  "OPEN" | "IN_PROGRESS" | "WAITING_ON_CUSTOMER" | "RESOLVED" | "CLOSED";
export const TICKET_STATUSES: TicketStatus[] = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_ON_CUSTOMER",
  "RESOLVED",
  "CLOSED",
];

export interface TicketListItem {
  id: string;
  number: number;
  subject: string;
  priority: TicketPriority;
  status: TicketStatus;
  slaDueAt: string;
  slaBreached: boolean;
  resolvedAt: string | null;
  updatedAt: string;
  customer: { id: string; name: string };
  assignee: { id: string; name: string } | null;
  messageCount: number;
}

export interface TicketAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface TicketMessage {
  id: string;
  body: string;
  isInternal: boolean;
  from: "staff" | "customer";
  authorName: string;
  createdAt: string;
  attachments: TicketAttachment[];
}

export interface TicketDetail extends Omit<TicketListItem, "messageCount"> {
  createdAt: string;
  firstResponseAt: string | null;
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    city: string | null;
  };
  order: { id: string; orderNumber: string; status: OrderStatus } | null;
  messages: TicketMessage[];
}

export interface Agent {
  id: string;
  name: string;
  role: Role;
}

export type NotificationType =
  | "LOW_STOCK"
  | "SLA_BREACH"
  | "SYNC_FAILED"
  | "TICKET_ASSIGNED"
  | "ORDER_UPDATE";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  data: AppNotification[];
  unreadCount: number;
  nextCursor: string | null;
}

export interface FeedEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actorName: string;
  createdAt: string;
}

// ─────────────────────────── Dashboard + search ───────────────────────────

/** A period total and its % change vs the period before (null = nothing to compare with). */
export interface Kpi {
  value: number;
  change: number | null;
}

export interface DashboardSummary {
  periodDays: 7 | 30 | 90;
  from: string;
  generatedAt: string;
  cached: boolean;
  kpis: {
    revenueCents: Kpi;
    orders: Kpi;
    averageOrderCents: Kpi;
    unitsSold: Kpi;
    openOrders: number;
    lowStock: number;
    outOfStock: number;
    openTickets: number;
    breachedTickets: number;
    failedListings: number;
  };
  revenueByDay: { day: string; revenueCents: number; orders: number }[];
  revenueByChannel: { channel: string; revenueCents: number; orders: number }[];
  ordersByStatus: { status: OrderStatus; orders: number }[];
  topProducts: {
    productId: string;
    name: string;
    unitsSold: number;
    revenueCents: number;
  }[];
}

/** Each group is null when the caller isn't allowed to read it. */
export interface SearchResults {
  products:
    { id: string; name: string; status: string; variantCount: number }[] | null;
  orders:
    | {
        id: string;
        orderNumber: string;
        status: OrderStatus;
        totalCents: number;
        customerName: string;
      }[]
    | null;
  customers:
    { id: string; name: string; email: string; orderCount: number }[] | null;
}
