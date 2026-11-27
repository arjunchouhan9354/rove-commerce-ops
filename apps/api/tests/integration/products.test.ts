import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildTestApp,
  createUser,
  login,
  resetDatabase,
  testPrisma,
} from "../helpers/testApp.js";

const app = buildTestApp();
let managerToken: string;
let viewerToken: string;

beforeEach(async () => {
  await resetDatabase();
  await createUser("MANAGER", { email: "priya@test.dev" });
  await createUser("VIEWER", { email: "kenji@test.dev" });
  managerToken = (await login(app, "priya@test.dev")).accessToken;
  viewerToken = (await login(app, "kenji@test.dev")).accessToken;
});

const as = (token: string) => ({
  get: (url: string) =>
    request(app).get(url).set("Authorization", `Bearer ${token}`),
  post: (url: string) =>
    request(app).post(url).set("Authorization", `Bearer ${token}`),
  patch: (url: string) =>
    request(app).patch(url).set("Authorization", `Bearer ${token}`),
  put: (url: string) =>
    request(app).put(url).set("Authorization", `Bearer ${token}`),
  delete: (url: string) =>
    request(app).delete(url).set("Authorization", `Bearer ${token}`),
});

const dashCam = {
  name: "Drivelens R2 4K Dash Cam",
  brand: "Drivelens",
  status: "ACTIVE",
  variants: [
    {
      sku: "dl-r2-cam",
      name: "Camera only",
      attributes: { Bundle: "Camera only" },
      priceCents: 11999,
    },
    {
      sku: "DL-R2-64",
      name: "With 64GB card",
      attributes: { Bundle: "With 64GB card" },
      priceCents: 13499,
    },
  ],
};

async function createDashCam() {
  const res = await as(managerToken).post("/api/v1/products").send(dashCam);
  expect(res.status).toBe(201);
  return res.body.data;
}

/** The 8 bytes every PNG file starts with, plus some padding. */
const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);

type TestVariant = { id: string; sku: string };
const bySku = (product: { variants: TestVariant[] }, sku: string) =>
  product.variants.find((v) => v.sku === sku)!;

describe("create product", () => {
  it("creates the product and its variants together, with a slug and an audit entry", async () => {
    const product = await createDashCam();
    expect(product.slug).toBe("drivelens-r2-4k-dash-cam");
    // SKUs are upper-cased. Variants created together are listed by SKU (stable order).
    expect(product.variants.map((v: { sku: string }) => v.sku)).toEqual([
      "DL-R2-64",
      "DL-R2-CAM",
    ]);
    expect(product.variants[0].stock).toEqual({
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    expect(product.activity[0].summary).toMatch(/Created product/);
  });

  it("gives a second product with the same name its own slug", async () => {
    await createDashCam();
    const res = await as(managerToken)
      .post("/api/v1/products")
      .send({
        ...dashCam,
        variants: [{ ...dashCam.variants[0], sku: "OTHER-1" }],
      });
    expect(res.body.data.slug).toBe("drivelens-r2-4k-dash-cam-2");
  });

  it("rejects a SKU that already exists and saves NOTHING (one transaction)", async () => {
    await createDashCam();
    const res = await as(managerToken)
      .post("/api/v1/products")
      .send({
        name: "Another camera",
        variants: [
          { sku: "NEW-SKU-1", name: "A", priceCents: 100 },
          { sku: "DL-R2-64", name: "B", priceCents: 100 }, // taken
        ],
      });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SKU_TAKEN");
    expect(await testPrisma().product.count()).toBe(1);
    expect(
      await testPrisma().productVariant.findUnique({
        where: { sku: "NEW-SKU-1" },
      })
    ).toBeNull();
  });

  it("validates the body", async () => {
    const noVariants = await as(managerToken)
      .post("/api/v1/products")
      .send({ name: "Empty", variants: [] });
    expect(noVariants.status).toBe(400);

    const badPrice = await as(managerToken)
      .post("/api/v1/products")
      .send({
        name: "Bad",
        variants: [{ sku: "BAD-1", name: "x", priceCents: -5 }],
      });
    expect(badPrice.status).toBe(400);

    const duplicateInBody = await as(managerToken)
      .post("/api/v1/products")
      .send({
        name: "Dup",
        variants: [
          { sku: "SAME", name: "a", priceCents: 1 },
          { sku: "same", name: "b", priceCents: 1 },
        ],
      });
    expect(duplicateInBody.status).toBe(400);
  });
});

describe("permissions", () => {
  it("a VIEWER can read products but not change them", async () => {
    const product = await createDashCam();
    expect((await as(viewerToken).get("/api/v1/products")).status).toBe(200);
    expect(
      (await as(viewerToken).get(`/api/v1/products/${product.id}`)).status
    ).toBe(200);
    expect(
      (await as(viewerToken).post("/api/v1/products").send(dashCam)).status
    ).toBe(403);
    expect(
      (
        await as(viewerToken)
          .patch(`/api/v1/products/${product.id}`)
          .send({ name: "Hacked" })
      ).status
    ).toBe(403);
  });
});

describe("list products", () => {
  beforeEach(async () => {
    await createDashCam();
    await as(managerToken)
      .post("/api/v1/products")
      .send({
        name: "Suction Cup Mount",
        brand: "Kestrel",
        variants: [{ sku: "AC-SUCT-BLK", name: "Black", priceCents: 1299 }],
      });
  });

  it("searches name, brand and SKU (partial, case-insensitive)", async () => {
    const byName = await as(viewerToken).get("/api/v1/products?search=suction");
    expect(byName.body.data.map((p: { name: string }) => p.name)).toEqual([
      "Suction Cup Mount",
    ]);

    const bySku = await as(viewerToken).get("/api/v1/products?search=r2-6");
    expect(bySku.body.data.map((p: { name: string }) => p.name)).toEqual([
      "Drivelens R2 4K Dash Cam",
    ]);
  });

  it("returns price ranges, filters by status and paginates", async () => {
    const all = await as(viewerToken).get(
      "/api/v1/products?pageSize=1&sort=name"
    );
    expect(all.body.meta).toMatchObject({ total: 2, totalPages: 2 });
    expect(all.body.data[0]).toMatchObject({
      name: "Drivelens R2 4K Dash Cam",
      minPriceCents: 11999,
      maxPriceCents: 13499,
      variantCount: 2,
    });

    const drafts = await as(viewerToken).get("/api/v1/products?status=DRAFT");
    expect(drafts.body.data.map((p: { name: string }) => p.name)).toEqual([
      "Suction Cup Mount",
    ]);
  });

  it("only allows known sort fields", async () => {
    expect(
      (await as(viewerToken).get("/api/v1/products?sort=passwordHash")).status
    ).toBe(400);
  });
});

describe("variants", () => {
  it("a base price change sends listings WITHOUT their own price back to PENDING (and audits it)", async () => {
    const product = await createDashCam();
    const variant = bySku(product, "DL-R2-CAM"); // $119.99
    const db = testPrisma();
    const amazon = await db.marketplace.create({
      data: { code: "AMAZON", name: "Amazon" },
    });
    const ebay = await db.marketplace.create({
      data: { code: "EBAY", name: "eBay" },
    });
    const usesBasePrice = await db.listing.create({
      data: {
        variantId: variant.id,
        marketplaceId: amazon.id,
        syncStatus: "SYNCED",
      },
    });
    const hasOwnPrice = await db.listing.create({
      data: {
        variantId: variant.id,
        marketplaceId: ebay.id,
        syncStatus: "SYNCED",
        priceOverrideCents: 9999,
      },
    });

    const res = await as(managerToken)
      .patch(`/api/v1/products/${product.id}/variants/${variant.id}`)
      .send({ priceCents: 10999 });
    expect(res.status).toBe(200);

    expect(
      (await db.listing.findUnique({ where: { id: usesBasePrice.id } }))
        ?.syncStatus
    ).toBe("PENDING");
    expect(
      (await db.listing.findUnique({ where: { id: hasOwnPrice.id } }))
        ?.syncStatus
    ).toBe("SYNCED");
    const audit = await db.auditLog.findFirst({
      where: { action: "variant.price_changed" },
    });
    expect(audit?.summary).toMatch(/119\.99 to 109\.99/);
  });

  it("refuses to delete a variant that has orders, or the last variant", async () => {
    const product = await createDashCam();
    const sold = bySku(product, "DL-R2-CAM");
    const unsold = bySku(product, "DL-R2-64");
    const db = testPrisma();
    const warehouse = await db.warehouse.create({
      data: { code: "DAL", name: "Dallas" },
    });
    const customer = await db.customer.create({
      data: { name: "Ann", email: "ann@test.dev" },
    });
    await db.order.create({
      data: {
        orderNumber: "RO-1",
        customerId: customer.id,
        warehouseId: warehouse.id,
        subtotalCents: 100,
        totalCents: 100,
        items: {
          create: {
            variantId: sold.id,
            sku: sold.sku,
            name: "x",
            quantity: 1,
            unitPriceCents: 100,
          },
        },
      },
    });

    const soldRes = await as(managerToken).delete(
      `/api/v1/products/${product.id}/variants/${sold.id}`
    );
    expect(soldRes.status).toBe(409);
    expect(soldRes.body.error.code).toBe("VARIANT_HAS_ORDERS");

    // Deleting the unsold one works...
    expect(
      (
        await as(managerToken).delete(
          `/api/v1/products/${product.id}/variants/${unsold.id}`
        )
      ).status
    ).toBe(204);
  });

  it("refuses to delete the only variant", async () => {
    const res = await as(managerToken)
      .post("/api/v1/products")
      .send({
        name: "Single",
        variants: [{ sku: "ONE-1", name: "One", priceCents: 1 }],
      });
    const product = res.body.data;
    const del = await as(managerToken).delete(
      `/api/v1/products/${product.id}/variants/${product.variants[0].id}`
    );
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe("LAST_VARIANT");
  });

  it("rejects a variant that belongs to another product (404)", async () => {
    const a = await createDashCam();
    const b = (
      await as(managerToken)
        .post("/api/v1/products")
        .send({
          name: "Other",
          variants: [{ sku: "OTH-1", name: "x", priceCents: 1 }],
        })
    ).body.data;
    const res = await as(managerToken)
      .patch(`/api/v1/products/${a.id}/variants/${b.variants[0].id}`)
      .send({ priceCents: 5 });
    expect(res.status).toBe(404);
  });
});

describe("product images", () => {
  it("uploads a real image, serves it, reorders and deletes it", async () => {
    const product = await createDashCam();
    const upload = (name: string) =>
      as(managerToken)
        .post(`/api/v1/products/${product.id}/media`)
        .attach("file", PNG_BYTES, {
          filename: name,
          contentType: "image/png",
        });

    const first = await upload("front.png");
    const second = await upload("side.png");
    expect(first.status).toBe(201);
    expect(first.body.data.url).toMatch(/^\/api\/files\/products\/.+\.png$/);
    expect(second.body.data.sortOrder).toBe(1);

    // Served as a static file with long caching
    const file = await request(app).get(first.body.data.url);
    expect(file.status).toBe(200);
    expect(file.headers["cache-control"]).toMatch(/immutable/);

    // Reorder: second becomes first
    const reorder = await as(managerToken)
      .put(`/api/v1/products/${product.id}/media/order`)
      .send({ mediaIds: [second.body.data.id, first.body.data.id] });
    expect(reorder.status).toBe(204);
    const detail = await as(managerToken).get(`/api/v1/products/${product.id}`);
    expect(detail.body.data.media[0].id).toBe(second.body.data.id);

    // Delete removes the row and the file
    expect(
      (
        await as(managerToken).delete(
          `/api/v1/products/${product.id}/media/${first.body.data.id}`
        )
      ).status
    ).toBe(204);
    expect((await request(app).get(first.body.data.url)).status).toBe(404);
  });

  it("rejects a file that only pretends to be an image", async () => {
    const product = await createDashCam();
    const res = await as(managerToken)
      .post(`/api/v1/products/${product.id}/media`)
      .attach("file", Buffer.from("<script>alert(1)</script>"), {
        filename: "evil.png",
        contentType: "image/png",
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
  });

  it("rejects files over 5 MB and requests without a file", async () => {
    const product = await createDashCam();
    const big = Buffer.concat([PNG_BYTES, Buffer.alloc(5 * 1024 * 1024)]);
    const tooBig = await as(managerToken)
      .post(`/api/v1/products/${product.id}/media`)
      .attach("file", big, { filename: "big.png", contentType: "image/png" });
    expect(tooBig.status).toBe(413);

    const missing = await as(managerToken).post(
      `/api/v1/products/${product.id}/media`
    );
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("FILE_REQUIRED");
  });

  it("a VIEWER can't upload (checked before the file is read)", async () => {
    const product = await createDashCam();
    const res = await as(viewerToken)
      .post(`/api/v1/products/${product.id}/media`)
      .attach("file", PNG_BYTES, {
        filename: "x.png",
        contentType: "image/png",
      });
    expect(res.status).toBe(403);
  });
});

describe("categories", () => {
  it("builds a tree and refuses to move a category inside its own child", async () => {
    const parent = (
      await as(managerToken)
        .post("/api/v1/categories")
        .send({ name: "Dash Cams" })
    ).body.data;
    const child = (
      await as(managerToken)
        .post("/api/v1/categories")
        .send({ name: "Dual Dash Cams", parentId: parent.id })
    ).body.data;

    const tree = await as(viewerToken).get("/api/v1/categories");
    expect(tree.body.data).toHaveLength(1);
    expect(tree.body.data[0].children[0].name).toBe("Dual Dash Cams");

    const cycle = await as(managerToken)
      .patch(`/api/v1/categories/${parent.id}`)
      .send({ parentId: child.id });
    expect(cycle.status).toBe(400);
    expect(cycle.body.error.code).toBe("CATEGORY_CYCLE");
  });

  it("archives a product by changing its status", async () => {
    const product = await createDashCam();
    const res = await as(managerToken)
      .patch(`/api/v1/products/${product.id}`)
      .send({ status: "ARCHIVED" });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("ARCHIVED");
    expect(res.body.data.activity[0].summary).toMatch(
      /from ACTIVE to ARCHIVED/
    );
  });
});
