import { readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { renderOverviewPdf } from "./overview-pdf";
import { sniffImage, type ReportBranding } from "./report-branding";
import type { ReportsOverviewResponse } from "./reports.types";

const data: ReportsOverviewResponse = {
  generatedAt: "2026-12-14T18:25:00.000Z",
  period: { from: "2026-11-15T00:00:00.000Z", to: "2026-12-14T23:59:59.000Z" },
  storeId: null,
  exchangeRates: { encaissementRate: 2400, decaissementRate: 2250 },
  financialSummary: {
    revenueUsd: 3515,
    costUsd: 932,
    grossMarginUsd: 2583,
    discountsUsd: 0,
    expensesUsd: 191.5,
    netResultUsd: 2391.5,
    salesCount: 9,
    collectionsByCurrency: { usd: 3456, cdf: 141600 },
    collectionsByMethod: { CASH: { count: 9, totalUsd: 3515 } },
  },
  byStore: [{ storeId: "s1", code: "BTQ-CHN", name: "Boutique Chine", salesCount: 9, revenueUsd: 3515, expensesUsd: 80 }],
  topProducts: Array.from({ length: 6 }, (_, i) => ({
    productId: `p${i}`,
    reference: `EYN-PER-00${i}`,
    name: `Article ${i}`,
    qtySold: 50 - i,
    revenueUsd: 800 - i * 50,
    marginUsd: 500 - i * 30,
  })),
  stock: { rows: [], totalValuationUsd: 0, totalUnits: 0, truncated: false, showWarehouse: true },
  cashVariances: [],
  recentSales: Array.from({ length: 40 }, (_, i) => ({
    id: `v${i}`,
    saleNumber: `VE0001${String(i).padStart(2, "0")}`,
    storeName: "Boutique Chine",
    totalUsd: 100 + i,
    completedAt: "2026-12-10T10:00:00.000Z",
  })),
  activeTransfers: { activeCount: 0, byStatus: {}, recent: [] },
};

/** PNG minimal valide (évite de dépendre d'un fichier du dépôt). */
function tinyPng(): Uint8Array {
  // PNG 1×1 opaque.
  return Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
}

/** Images intégrées, hors masques de transparence (un PNG avec alpha produit image + masque). */
async function imageCount(buffer: Buffer): Promise<number> {
  const text = buffer.toString("latin1");
  const images = (text.match(/\/Subtype\s*\/Image/g) ?? []).length;
  const masks = (text.match(/\/SMask\s+\d+\s+0\s+R/g) ?? []).length;
  return images - masks;
}

describe("renderOverviewPdf — identité visuelle", () => {
  it("sans marque configurée : PDF valide, nom par défaut, aucune image", async () => {
    const buffer = await renderOverviewPdf(data);
    const pdf = await PDFDocument.load(buffer);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(await imageCount(buffer)).toBe(0);
  });

  it("avec image documents : marque en en-tête et filigrane sur chaque page (une seule image intégrée)", async () => {
    // REPORT_BRAND_IMAGE permet de générer un aperçu avec une vraie image (contrôle visuel manuel).
    const bytes = process.env.REPORT_BRAND_IMAGE ? new Uint8Array(readFileSync(process.env.REPORT_BRAND_IMAGE)) : tinyPng();
    const kind = sniffImage(bytes);
    expect(kind).not.toBeNull();
    const image = { kind: kind!, bytes };
    const branding: ReportBranding = { name: "Lajoie Kabelo", mark: image, watermark: image };
    const buffer = await renderOverviewPdf(data, branding);
    const pdf = await PDFDocument.load(buffer);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(await imageCount(buffer)).toBe(1);
    expect(pdf.getAuthor()).toBe("Lajoie Kabelo");
    if (process.env.REPORT_PDF_OUT) writeFileSync(process.env.REPORT_PDF_OUT, buffer);
  });

  it("une image illisible est ignorée sans faire échouer l'export", async () => {
    const broken = { kind: "jpg" as const, bytes: Uint8Array.from([0xff, 0xd8, 0xff, 0x00, 0x01]) };
    const buffer = await renderOverviewPdf(data, { name: "Eyano", mark: broken, watermark: broken });
    expect((await PDFDocument.load(buffer)).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("reconnaît PNG et JPEG, refuse le reste (WebP)", () => {
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(sniffImage(Uint8Array.from(Buffer.from("RIFF0000WEBPVP8 ")))).toBeNull();
  });
});
