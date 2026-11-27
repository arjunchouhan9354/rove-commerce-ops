import { describe, expect, it } from "vitest";
import { detectAttachmentType } from "../../src/lib/fileType.js";
import {
  createSignedPath,
  isValidSignature,
} from "../../src/lib/signedLink.js";
import { isBreached, slaDueAt } from "../../src/modules/support/sla.js";

const opened = new Date("2026-11-27T10:00:00.000Z");

describe("SLA", () => {
  it("sets the deadline from the priority", () => {
    expect(slaDueAt("URGENT", opened).toISOString()).toBe(
      "2026-11-27T14:00:00.000Z"
    );
    expect(slaDueAt("LOW", opened).toISOString()).toBe(
      "2026-11-30T10:00:00.000Z"
    );
  });

  it("is breached when resolved late or still open after the deadline", () => {
    const due = slaDueAt("HIGH", opened); // 18:00
    const at = (h: number) =>
      new Date(`2026-11-27T${String(h).padStart(2, "0")}:00:00.000Z`);
    expect(
      isBreached({ status: "OPEN", slaDueAt: due, resolvedAt: null }, at(17))
    ).toBe(false);
    expect(
      isBreached({ status: "OPEN", slaDueAt: due, resolvedAt: null }, at(19))
    ).toBe(true);
    expect(
      isBreached(
        { status: "RESOLVED", slaDueAt: due, resolvedAt: at(17) },
        at(23)
      )
    ).toBe(false);
    expect(
      isBreached(
        { status: "RESOLVED", slaDueAt: due, resolvedAt: at(19) },
        at(19)
      )
    ).toBe(true);
  });
});

describe("attachment types (by content, not by name)", () => {
  it("accepts images, PDF and plain text", () => {
    expect(detectAttachmentType(Buffer.from("%PDF-1.7 ..."))?.mimeType).toBe(
      "application/pdf"
    );
    expect(
      detectAttachmentType(Buffer.from("Order RO-1 arrived broken"))?.mimeType
    ).toBe("text/plain");
  });

  it("rejects binaries such as executables", () => {
    expect(
      detectAttachmentType(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]))
    ).toBeNull(); // "MZ" .exe
  });
});

describe("signed download links", () => {
  const secret = "a-secret-that-is-at-least-32-characters";

  it("accepts its own signature until it expires", () => {
    const link = createSignedPath("/file", "abc", secret, 60);
    const params = new URL(link, "http://x").searchParams;
    expect(
      isValidSignature(
        "abc",
        Number(params.get("expires")),
        params.get("signature")!,
        secret
      )
    ).toBe(true);
    // Same signature for another file, or with a changed expiry: rejected.
    expect(
      isValidSignature(
        "other",
        Number(params.get("expires")),
        params.get("signature")!,
        secret
      )
    ).toBe(false);
    expect(
      isValidSignature(
        "abc",
        Number(params.get("expires")) + 999,
        params.get("signature")!,
        secret
      )
    ).toBe(false);
  });

  it("rejects an expired link", () => {
    const link = createSignedPath("/file", "abc", secret, -10);
    const params = new URL(link, "http://x").searchParams;
    expect(
      isValidSignature(
        "abc",
        Number(params.get("expires")),
        params.get("signature")!,
        secret
      )
    ).toBe(false);
  });
});
