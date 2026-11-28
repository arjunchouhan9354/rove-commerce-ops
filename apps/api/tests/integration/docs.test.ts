import request from "supertest";
import { describe, expect, it } from "vitest";
import { DOCUMENTED_ROUTES } from "../../src/docs/openapi.js";
import { buildTestApp } from "../helpers/testApp.js";

const app = buildTestApp();
const SOME_ID = "00000000-0000-4000-8000-000000000000";

describe("API docs", () => {
  it("serves the OpenAPI document and the Swagger UI", async () => {
    const json = await request(app).get("/api/docs.json");
    expect(json.status).toBe(200);
    expect(json.body.openapi).toBe("3.1.0");
    expect(Object.keys(json.body.paths).length).toBeGreaterThan(50);
    // Request bodies come from the routes' Zod schemas.
    expect(
      json.body.paths["/api/v1/auth/login"].post.requestBody.content[
        "application/json"
      ].schema.required
    ).toEqual(["email", "password"]);

    const ui = await request(app).get("/api/docs/");
    expect(ui.status).toBe(200);
    expect(ui.text).toContain("swagger-ui");
  });

  // Called without a token, so nothing changes; any answer but "no such route" proves it exists.
  it.each(DOCUMENTED_ROUTES)("%s exists", async (route) => {
    const [method, path] = route.split(" ") as [string, string];
    const url = path.replace(/:\w+/g, SOME_ID);
    const res =
      await request(app)[
        method.toLowerCase() as "get" | "post" | "patch" | "put" | "delete"
      ](url);
    expect(res.body?.error?.code).not.toBe("ROUTE_NOT_FOUND");
  });
});
