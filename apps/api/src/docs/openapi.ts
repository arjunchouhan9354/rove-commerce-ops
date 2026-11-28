import { z, type ZodType } from "zod";
import type { Permission } from "../modules/auth/permissions.js";
import { PERMISSIONS } from "../modules/auth/permissions.js";
import { loginBody, sessionIdParams } from "../modules/auth/auth.schemas.js";
import {
  categoryBody,
  categoryIdParams,
  updateCategoryBody,
} from "../modules/categories/categories.schemas.js";
import { listCustomersQuery } from "../modules/customers/customers.routes.js";
import { summaryQuery } from "../modules/dashboard/dashboard.routes.js";
import {
  adjustBody,
  listStockQuery,
  movementsQuery,
  summaryQuery as stockSummaryQuery,
  thresholdBody,
  transferBody,
  variantIdParams,
} from "../modules/inventory/inventory.schemas.js";
import {
  createListingBody,
  idParams as marketplaceIdParams,
  listListingsQuery,
  runsQuery,
  updateListingBody,
} from "../modules/marketplaces/marketplaces.schemas.js";
import {
  activityQuery,
  listNotificationsQuery,
  notificationIdParams,
} from "../modules/notifications/notifications.routes.js";
import {
  changeStatusBody,
  createOrderBody,
  listOrdersQuery,
  orderIdParams,
} from "../modules/orders/orders.schemas.js";
import {
  createProductBody,
  listProductsQuery,
  mediaParams,
  productIdParams,
  reorderMediaBody,
  searchVariantsQuery,
  updateProductBody,
  updateVariantBody,
  variantBody,
  variantParams,
} from "../modules/products/products.schemas.js";
import { searchQuery } from "../modules/search/search.routes.js";
import {
  createTicketBody,
  fileQuery,
  idParams as ticketIdParams,
  listTicketsQuery,
  messageBody,
  updateTicketBody,
} from "../modules/support/support.schemas.js";
import {
  createUserBody,
  listUsersQuery,
  updateUserBody,
  userIdParams,
} from "../modules/users/users.schemas.js";

/**
 * The OpenAPI (Swagger) description of the API, served at /api/docs.
 *
 * Every endpoint is one row below. Its parameters and request body are generated from the SAME
 * Zod schemas the routes validate with, so the docs can't drift from what the API accepts.
 */

/** Who may call it: a permission, any logged-in user, or anyone. */
type Access = Permission | "logged-in" | "public";

interface Endpoint {
  method: "get" | "post" | "patch" | "put" | "delete";
  /** Express style (`/orders/:id`); converted to OpenAPI style below. */
  path: string;
  tag: string;
  summary: string;
  access: Access;
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
  /** multipart/form-data upload, with the file field name(s). */
  upload?: { field: string; multiple: boolean };
  /** Success status (default 200). */
  status?: number;
  example?: unknown;
}

const ENDPOINTS: Endpoint[] = [
  // ── Health ──
  {
    method: "get",
    path: "/api/health",
    tag: "Health",
    summary: "Liveness: the process is up",
    access: "public",
  },
  {
    method: "get",
    path: "/api/ready",
    tag: "Health",
    summary: "Readiness: the database answers (503 if not)",
    access: "public",
  },

  // ── Auth ──
  {
    method: "post",
    path: "/api/v1/auth/login",
    tag: "Auth",
    access: "public",
    summary:
      "Log in. Returns a 15-minute access token and sets the refresh cookie (rove_rt)",
    body: loginBody,
    example: { email: "admin@demo.rove.dev", password: "Demo@1234" },
  },
  {
    method: "post",
    path: "/api/v1/auth/refresh",
    tag: "Auth",
    access: "public",
    summary:
      "New access token from the refresh cookie. The cookie rotates; reusing an old one ends the session (409 = another tab is refreshing, retry)",
  },
  {
    method: "post",
    path: "/api/v1/auth/logout",
    tag: "Auth",
    access: "public",
    summary: "End this session and clear the cookie",
    status: 204,
  },
  {
    method: "get",
    path: "/api/v1/auth/me",
    tag: "Auth",
    access: "logged-in",
    summary: "The caller and their permissions",
  },
  {
    method: "post",
    path: "/api/v1/auth/logout-all",
    tag: "Auth",
    access: "logged-in",
    summary: "End every session of the caller",
  },
  {
    method: "get",
    path: "/api/v1/auth/sessions",
    tag: "Auth",
    access: "logged-in",
    summary: "The caller's active sessions (device, last used)",
  },
  {
    method: "delete",
    path: "/api/v1/auth/sessions/:id",
    tag: "Auth",
    access: "logged-in",
    summary: "End one of the caller's sessions",
    params: sessionIdParams,
    status: 204,
  },

  // ── Users ──
  {
    method: "get",
    path: "/api/v1/users",
    tag: "Users",
    access: "users:manage",
    summary: "List users",
    query: listUsersQuery,
  },
  {
    method: "post",
    path: "/api/v1/users",
    tag: "Users",
    access: "users:manage",
    summary: "Create a user",
    body: createUserBody,
    status: 201,
    example: {
      name: "Sam Lee",
      email: "sam@example.com",
      role: "SUPPORT",
      password: "Welcome@123",
    },
  },
  {
    method: "patch",
    path: "/api/v1/users/:id",
    tag: "Users",
    access: "users:manage",
    summary: "Change role or (de)activate. Deactivating ends their sessions",
    params: userIdParams,
    body: updateUserBody,
  },

  // ── Catalog ──
  {
    method: "get",
    path: "/api/v1/categories",
    tag: "Catalog",
    access: "products:read",
    summary: "Category tree",
  },
  {
    method: "post",
    path: "/api/v1/categories",
    tag: "Catalog",
    access: "products:write",
    summary: "Create a category",
    body: categoryBody,
    status: 201,
  },
  {
    method: "patch",
    path: "/api/v1/categories/:id",
    tag: "Catalog",
    access: "products:write",
    summary: "Rename or move a category",
    params: categoryIdParams,
    body: updateCategoryBody,
  },
  {
    method: "get",
    path: "/api/v1/products",
    tag: "Catalog",
    access: "products:read",
    summary: "List products (search, filters, sort, paging)",
    query: listProductsQuery,
  },
  {
    method: "post",
    path: "/api/v1/products",
    tag: "Catalog",
    access: "products:write",
    summary: "Create a product with its variants",
    body: createProductBody,
    status: 201,
    example: {
      name: "Drivelens R2 4K Dash Cam",
      brand: "Drivelens",
      status: "DRAFT",
      variants: [{ sku: "DL-R2-CAM", name: "Camera only", priceCents: 12999 }],
    },
  },
  {
    method: "get",
    path: "/api/v1/products/variants/search",
    tag: "Catalog",
    access: "products:read",
    summary:
      "Variants by SKU or name, with available stock (order form picker)",
    query: searchVariantsQuery,
  },
  {
    method: "get",
    path: "/api/v1/products/:id",
    tag: "Catalog",
    access: "products:read",
    summary: "One product with variants and images",
    params: productIdParams,
  },
  {
    method: "patch",
    path: "/api/v1/products/:id",
    tag: "Catalog",
    access: "products:write",
    summary: "Edit a product",
    params: productIdParams,
    body: updateProductBody,
  },
  {
    method: "post",
    path: "/api/v1/products/:id/variants",
    tag: "Catalog",
    access: "products:write",
    summary: "Add a variant",
    params: productIdParams,
    body: variantBody,
    status: 201,
  },
  {
    method: "patch",
    path: "/api/v1/products/:id/variants/:variantId",
    tag: "Catalog",
    access: "products:write",
    summary: "Edit a variant",
    params: variantParams,
    body: updateVariantBody,
  },
  {
    method: "delete",
    path: "/api/v1/products/:id/variants/:variantId",
    tag: "Catalog",
    access: "products:write",
    summary: "Delete a variant (409 if it has orders or is the last one)",
    params: variantParams,
    status: 204,
  },
  {
    method: "post",
    path: "/api/v1/products/:id/media",
    tag: "Catalog",
    access: "products:write",
    summary:
      "Upload an image (JPEG, PNG or WebP, 5 MB; type checked from the bytes)",
    params: productIdParams,
    upload: { field: "file", multiple: false },
    status: 201,
  },
  {
    method: "put",
    path: "/api/v1/products/:id/media/order",
    tag: "Catalog",
    access: "products:write",
    summary: "Reorder images",
    params: productIdParams,
    body: reorderMediaBody,
    status: 204,
  },
  {
    method: "delete",
    path: "/api/v1/products/:id/media/:mediaId",
    tag: "Catalog",
    access: "products:write",
    summary: "Delete an image",
    params: mediaParams,
    status: 204,
  },

  // ── Inventory ──
  {
    method: "get",
    path: "/api/v1/inventory",
    tag: "Inventory",
    access: "inventory:read",
    summary: "Stock per variant and warehouse",
    query: listStockQuery,
  },
  {
    method: "get",
    path: "/api/v1/inventory/summary",
    tag: "Inventory",
    access: "inventory:read",
    summary: "Totals: on hand, reserved, low and out of stock",
    query: stockSummaryQuery,
  },
  {
    method: "get",
    path: "/api/v1/inventory/warehouses",
    tag: "Inventory",
    access: "inventory:read",
    summary: "Warehouses",
  },
  {
    method: "get",
    path: "/api/v1/inventory/movements",
    tag: "Inventory",
    access: "inventory:read",
    summary: "The stock ledger (cursor paging)",
    query: movementsQuery,
  },
  {
    method: "get",
    path: "/api/v1/inventory/variants/:variantId",
    tag: "Inventory",
    access: "inventory:read",
    summary: "One variant's stock in every warehouse",
    params: variantIdParams,
  },
  {
    method: "post",
    path: "/api/v1/inventory/adjustments",
    tag: "Inventory",
    access: "inventory:write",
    summary:
      "Add or remove stock with a reason. Can't go below what's reserved (409)",
    body: adjustBody,
    example: {
      variantId: "00000000-0000-0000-0000-000000000000",
      warehouseId: "00000000-0000-0000-0000-000000000000",
      quantity: 20,
      reason: "RECEIVED",
      note: "PO-1042",
    },
  },
  {
    method: "post",
    path: "/api/v1/inventory/transfers",
    tag: "Inventory",
    access: "inventory:write",
    summary: "Move stock between warehouses (both rows in one transaction)",
    body: transferBody,
  },
  {
    method: "put",
    path: "/api/v1/inventory/thresholds",
    tag: "Inventory",
    access: "inventory:write",
    summary: "Set a low-stock threshold",
    body: thresholdBody,
  },

  // ── Orders ──
  {
    method: "get",
    path: "/api/v1/orders",
    tag: "Orders",
    access: "orders:read",
    summary: "List orders (search, status, channel, dates)",
    query: listOrdersQuery,
  },
  {
    method: "post",
    path: "/api/v1/orders",
    tag: "Orders",
    access: "orders:manage",
    status: 201,
    summary:
      "Create a manual order. Prices come from the catalog, not the request",
    body: createOrderBody,
    example: {
      customerId: "00000000-0000-0000-0000-000000000000",
      warehouseId: "00000000-0000-0000-0000-000000000000",
      items: [
        { variantId: "00000000-0000-0000-0000-000000000000", quantity: 1 },
      ],
      shippingCents: 599,
    },
  },
  {
    method: "get",
    path: "/api/v1/orders/:id",
    tag: "Orders",
    access: "orders:read",
    summary: "One order with items, history and the next allowed actions",
    params: orderIdParams,
  },
  {
    method: "post",
    path: "/api/v1/orders/:id/status",
    tag: "Orders",
    access: "orders:read",
    summary:
      "Move to the next status. The needed permission depends on the step (confirm/cancel: orders:manage; pack/ship/deliver: orders:fulfil). `version` must match (409 if someone changed it). Confirming reserves stock, all or nothing",
    params: orderIdParams,
    body: changeStatusBody,
    example: { status: "CONFIRMED", version: 1 },
  },
  {
    method: "get",
    path: "/api/v1/customers",
    tag: "Orders",
    access: "customers:read",
    summary: "Customers (search by name or email)",
    query: listCustomersQuery,
  },

  // ── Marketplaces ──
  {
    method: "get",
    path: "/api/v1/marketplaces",
    tag: "Marketplaces",
    access: "marketplaces:read",
    summary: "Each marketplace with listing counts by sync status",
  },
  {
    method: "get",
    path: "/api/v1/marketplaces/runs",
    tag: "Marketplaces",
    access: "marketplaces:read",
    summary: "Recent sync and import runs",
    query: runsQuery,
  },
  {
    method: "get",
    path: "/api/v1/marketplaces/listings",
    tag: "Marketplaces",
    access: "marketplaces:read",
    summary: "Listings with the price and quantity shown on the channel",
    query: listListingsQuery,
  },
  {
    method: "post",
    path: "/api/v1/marketplaces/listings",
    tag: "Marketplaces",
    access: "marketplaces:manage",
    summary: "List a variant on a marketplace",
    body: createListingBody,
    status: 201,
  },
  {
    method: "patch",
    path: "/api/v1/marketplaces/listings/:id",
    tag: "Marketplaces",
    access: "marketplaces:manage",
    summary: "Change price override, buffer or active",
    params: marketplaceIdParams,
    body: updateListingBody,
  },
  {
    method: "post",
    path: "/api/v1/marketplaces/listings/:id/sync",
    tag: "Marketplaces",
    access: "marketplaces:manage",
    summary: "Queue a sync of one listing",
    params: marketplaceIdParams,
    status: 202,
  },
  {
    method: "post",
    path: "/api/v1/marketplaces/:id/sync",
    tag: "Marketplaces",
    access: "marketplaces:manage",
    summary: "Queue a sync of every pending listing",
    params: marketplaceIdParams,
    status: 202,
  },
  {
    method: "post",
    path: "/api/v1/marketplaces/:id/import-orders",
    tag: "Marketplaces",
    access: "marketplaces:manage",
    summary: "Queue an order import (idempotent per external order id)",
    params: marketplaceIdParams,
    status: 202,
  },

  // ── Support ──
  {
    method: "get",
    path: "/api/v1/support/tickets",
    tag: "Support",
    access: "support:read",
    summary: "Tickets, nearest SLA deadline first",
    query: listTicketsQuery,
  },
  {
    method: "post",
    path: "/api/v1/support/tickets",
    tag: "Support",
    access: "support:write",
    summary: "Open a ticket (SLA deadline from the priority)",
    body: createTicketBody,
    status: 201,
  },
  {
    method: "get",
    path: "/api/v1/support/agents",
    tag: "Support",
    access: "support:read",
    summary: "Users a ticket can be assigned to",
  },
  {
    method: "get",
    path: "/api/v1/support/tickets/:id",
    tag: "Support",
    access: "support:read",
    summary: "One ticket with the conversation and internal notes",
    params: ticketIdParams,
  },
  {
    method: "patch",
    path: "/api/v1/support/tickets/:id",
    tag: "Support",
    access: "support:write",
    summary: "Change status, priority (moves the deadline) or assignee",
    params: ticketIdParams,
    body: updateTicketBody,
  },
  {
    method: "post",
    path: "/api/v1/support/tickets/:id/messages",
    tag: "Support",
    access: "support:write",
    summary: "Reply or internal note, with up to 3 attachments (5 MB each)",
    params: ticketIdParams,
    body: messageBody,
    upload: { field: "files", multiple: true },
    status: 201,
  },
  {
    method: "get",
    path: "/api/v1/support/attachments/:id/link",
    tag: "Support",
    access: "support:read",
    summary: "A 5-minute download link for a private attachment",
    params: ticketIdParams,
  },
  {
    method: "get",
    path: "/api/v1/support/attachments/:id/file",
    tag: "Support",
    access: "public",
    summary:
      "Download through a signed link (local storage only). The signature is the permission",
    params: ticketIdParams,
    query: fileQuery,
  },

  // ── Dashboard, search, live, notifications ──
  {
    method: "get",
    path: "/api/v1/dashboard/summary",
    tag: "Dashboard",
    access: "dashboard:view",
    summary:
      "KPIs vs the previous period, revenue per day and channel, orders by status, top products (cached 60 s)",
    query: summaryQuery,
  },
  {
    method: "get",
    path: "/api/v1/search",
    tag: "Dashboard",
    access: "logged-in",
    summary:
      "Top 5 products, orders and customers; groups the caller can't read are null",
    query: searchQuery,
  },
  {
    method: "get",
    path: "/api/v1/events",
    tag: "Live",
    access: "logged-in",
    summary:
      "Server-Sent Events stream of {type, id} change signals (text/event-stream)",
  },
  {
    method: "get",
    path: "/api/v1/notifications",
    tag: "Notifications",
    access: "logged-in",
    summary: "The caller's notifications and unread count (cursor paging)",
    query: listNotificationsQuery,
  },
  {
    method: "post",
    path: "/api/v1/notifications/:id/read",
    tag: "Notifications",
    access: "logged-in",
    summary: "Mark one as read",
    params: notificationIdParams,
    status: 204,
  },
  {
    method: "post",
    path: "/api/v1/notifications/read-all",
    tag: "Notifications",
    access: "logged-in",
    summary: "Mark all as read",
  },
  {
    method: "get",
    path: "/api/v1/activity",
    tag: "Notifications",
    access: "activity:read",
    summary: "The audit log as a feed (cursor paging)",
    query: activityQuery,
  },
];

/** Zod → JSON Schema, describing what a client SENDS (before defaults/transforms). */
function jsonSchema(schema: ZodType) {
  const json = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
  }) as Record<string, unknown>;
  delete json.$schema; // OpenAPI documents don't repeat it per schema
  return json;
}

/** Turns an object schema's fields into OpenAPI parameters. */
function parameters(schema: ZodType | undefined, where: "path" | "query") {
  if (!schema) return [];
  const json = jsonSchema(schema) as {
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
  };
  return Object.entries(json.properties ?? {}).map(([name, prop]) => ({
    name,
    in: where,
    required: where === "path" || (json.required ?? []).includes(name),
    schema: prop,
    ...(prop.description ? { description: prop.description } : {}),
  }));
}

function accessText(access: Access) {
  if (access === "public") return "**Access:** anyone (no token).";
  if (access === "logged-in") return "**Access:** any logged-in user.";
  return `**Access:** \`${access}\` (${(PERMISSIONS[access] as readonly string[]).join(", ")}).`;
}

const errorResponse = { $ref: "#/components/responses/Error" };

function operation(e: Endpoint) {
  const responses: Record<string, unknown> = {
    [String(e.status ?? 200)]: { description: "Success" },
  };
  if (e.params || e.query || e.body || e.upload)
    responses["400"] = errorResponse;
  if (e.access !== "public") {
    responses["401"] = errorResponse;
    if (e.access !== "logged-in") responses["403"] = errorResponse;
  }
  if (e.params) responses["404"] = errorResponse;

  let requestBody: unknown;
  if (e.upload) {
    const file = { type: "string", format: "binary" };
    const fields = e.body
      ? ((jsonSchema(e.body) as { properties?: object }).properties ?? {})
      : {};
    requestBody = {
      required: true,
      content: {
        "multipart/form-data": {
          schema: {
            type: "object",
            properties: {
              ...fields,
              [e.upload.field]: e.upload.multiple
                ? { type: "array", items: file }
                : file,
            },
          },
        },
      },
    };
  } else if (e.body) {
    requestBody = {
      required: true,
      content: {
        "application/json": {
          schema: jsonSchema(e.body),
          ...(e.example ? { example: e.example } : {}),
        },
      },
    };
  }

  return {
    tags: [e.tag],
    summary: e.summary,
    description: accessText(e.access),
    ...(e.access === "public" ? { security: [] } : {}),
    parameters: [
      ...parameters(e.params, "path"),
      ...parameters(e.query, "query"),
    ],
    ...(requestBody ? { requestBody } : {}),
    responses,
  };
}

export function buildOpenApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of ENDPOINTS) {
    const path = e.path.replace(/:(\w+)/g, "{$1}");
    paths[path] ??= {};
    paths[path][e.method] = operation(e);
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Rove Commerce Ops API",
      version: "1.0.0",
      description: [
        "Products, inventory, orders, marketplaces and support for a multi-channel seller.",
        "",
        "**Try it:** call `POST /api/v1/auth/login` with a demo user (e.g. `admin@demo.rove.dev` / `Demo@1234`), copy `data.accessToken`, click **Authorize** and paste it.",
        "",
        "**Money** is in whole cents (`12999` = $129.99). **Errors** are always `{ error: { code, message, details? } }`; validation errors list every field in `details`.",
      ].join("\n"),
    },
    servers: [{ url: "/" }],
    security: [{ bearerAuth: [] }],
    tags: [
      "Health",
      "Auth",
      "Users",
      "Catalog",
      "Inventory",
      "Orders",
      "Marketplaces",
      "Support",
      "Dashboard",
      "Live",
      "Notifications",
    ].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string", example: "VALIDATION_ERROR" },
                message: { type: "string" },
                details: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      location: { type: "string", example: "body" },
                      field: { type: "string", example: "email" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        Error: {
          description:
            "400 invalid input · 401 not logged in · 403 role not allowed · 404 not found · 409 conflict",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/Error" },
            },
          },
        },
      },
    },
  };
}

/** For a test: every endpoint listed here, so a route added without docs is noticed. */
export const DOCUMENTED_ROUTES = ENDPOINTS.map(
  (e) => `${e.method.toUpperCase()} ${e.path}`
);
