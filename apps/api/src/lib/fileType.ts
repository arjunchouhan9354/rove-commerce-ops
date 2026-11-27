/**
 * Detects an image's real type from its first bytes ("magic numbers").
 * The browser's Content-Type and the file extension are chosen by the client and can lie,
 * e.g. an HTML file renamed to photo.png. The bytes can't.
 */
export type ImageType = { mimeType: string; extension: string };

export function detectImageType(buffer: Buffer): ImageType | null {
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
