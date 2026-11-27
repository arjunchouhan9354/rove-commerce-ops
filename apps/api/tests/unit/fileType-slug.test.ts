import { describe, expect, it } from "vitest";
import { detectImageType } from "../../src/lib/fileType.js";
import { slugify, uniqueSlug } from "../../src/lib/slug.js";

describe("detectImageType", () => {
  it("recognises PNG, JPEG and WebP from their first bytes", () => {
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0,
    ]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
    const webp = Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1");
    expect(detectImageType(png)?.mimeType).toBe("image/png");
    expect(detectImageType(jpeg)?.mimeType).toBe("image/jpeg");
    expect(detectImageType(webp)?.mimeType).toBe("image/webp");
  });

  it("rejects anything else, whatever the file is called", () => {
    expect(
      detectImageType(Buffer.from("<html><script>alert(1)</script>"))
    ).toBeNull();
    expect(detectImageType(Buffer.from("%PDF-1.7"))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe("slugs", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Drivelens R2 4K Dash Cam!")).toBe(
      "drivelens-r2-4k-dash-cam"
    );
    expect(slugify("  Café  Mount  ")).toBe("cafe-mount");
  });

  it("adds -2, -3... when a slug is taken", async () => {
    const taken = new Set(["mount", "mount-2"]);
    expect(await uniqueSlug("mount", async (s) => taken.has(s))).toBe(
      "mount-3"
    );
    expect(await uniqueSlug("new", async (s) => taken.has(s))).toBe("new");
  });
});
