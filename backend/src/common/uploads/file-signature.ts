export type ReceiptSniffMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export function sniffBufferMime(buffer: Buffer): ReceiptSniffMime | null {
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-") {
    return "application/pdf";
  }
  return null;
}

export function assertBufferMatchesDeclaredMime(buffer: Buffer, declaredMime: string): ReceiptSniffMime {
  const sniffed = sniffBufferMime(buffer);
  if (!sniffed) {
    throw new Error("SIGNATURE_UNRECOGNIZED");
  }
  if (sniffed !== declaredMime) {
    throw new Error("SIGNATURE_MISMATCH");
  }
  return sniffed;
}

export function mimeFromReceiptRelativePath(relativePath: string): ReceiptSniffMime | null {
  const lower = relativePath.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lower.endsWith(".png")) {
    return "image/png";
  }
  if (lower.endsWith(".webp")) {
    return "image/webp";
  }
  if (lower.endsWith(".pdf")) {
    return "application/pdf";
  }
  return null;
}