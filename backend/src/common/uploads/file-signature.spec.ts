import { assertBufferMatchesDeclaredMime, sniffBufferMime } from "./file-signature";

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const PDF_HEADER = Buffer.from("%PDF-1.4\n", "ascii");
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("file-signature", () => {
  it("détecte PNG, JPEG et PDF", () => {
    expect(sniffBufferMime(PNG_HEADER)).toBe("image/png");
    expect(sniffBufferMime(JPEG_HEADER)).toBe("image/jpeg");
    expect(sniffBufferMime(PDF_HEADER)).toBe("application/pdf");
  });

  it("refuse un MIME déclaré incompatible avec la signature", () => {
    expect(() => assertBufferMatchesDeclaredMime(PNG_HEADER, "application/pdf")).toThrow("SIGNATURE_MISMATCH");
  });

  it("accepte une signature cohérente", () => {
    expect(assertBufferMatchesDeclaredMime(PDF_HEADER, "application/pdf")).toBe("application/pdf");
  });
});