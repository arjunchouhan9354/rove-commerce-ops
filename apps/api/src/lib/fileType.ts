/**
 * Detects a file's real type from its first bytes ("magic numbers").
 * The browser's Content-Type and the file extension are chosen by the client and can lie,
 * e.g. an HTML file renamed to photo.png. The bytes can't.
 */
export type FileKind = { mimeType: string; extension: string };

export function detectImageType(buffer: Buffer): FileKind | null {
  const startsWith = (bytes: number[], offset = 0) =>
    bytes.every((byte, i) => buffer[offset + i] === byte);

  if (startsWith([0xff, 0xd8, 0xff]))
    return { mimeType: "image/jpeg", extension: "jpg" };
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mimeType: "image/png", extension: "png" };
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    startsWith([0x52, 0x49, 0x46, 0x46]) &&
    startsWith([0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }
  return null;
}

/** Plain text: valid UTF-8 with no NUL bytes (binary files almost always contain some). */
function looksLikeText(buffer: Buffer) {
  if (buffer.length === 0 || buffer.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/** Types allowed as support attachments: images, PDF, plain text. Anything else → null. */
export function detectAttachmentType(buffer: Buffer): FileKind | null {
  const image = detectImageType(buffer);
  if (image) return image;
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
    return { mimeType: "application/pdf", extension: "pdf" };
  }
  if (looksLikeText(buffer))
    return { mimeType: "text/plain", extension: "txt" };
  return null;
}
