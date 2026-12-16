import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { PaymentMethod, TransferStatus } from "@prisma/client";
import type {
  ReportsCashVariance,
  ReportsOverviewResponse,
  ReportsRecentSale,
  ReportsStockRow,
  ReportsStoreRow,
  ReportsTopProduct,
  ReportsActiveTransfer,
} from "./reports.types";
import { DEFAULT_REPORT_BRANDING, type ReportBranding, type ReportImage } from "./report-branding";

const STOCK_PREVIEW = 15;
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
/** Marge gauche élargie : le filet de marge (fond de page) occupe la bande 34 à 41 pt. */
const MARGIN_LEFT = 54;
const MARGIN_RIGHT = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;
const HEADER_LINE_Y = PAGE_HEIGHT - 44;
const FOOTER_LINE_Y = 38;
const CONTENT_BOTTOM = 52;
const SPINE_X = 34;

// Charte des documents imprimés (identique aux impressions de l'application).
const INK = rgb(0.043, 0.106, 0.302);
const FG = rgb(0.102, 0.133, 0.22);
const MUTED = rgb(0.337, 0.376, 0.475);
const LINE = rgb(0.851, 0.871, 0.91);
const WASH = rgb(0.953, 0.957, 0.969);
const ZEBRA = rgb(0.977, 0.979, 0.985);
const NOTE_WASH = rgb(0.996, 0.957, 0.925);
const ACCENT = rgb(0.957, 0.478, 0.071);
const POSITIVE = rgb(0.118, 0.42, 0.267);
const NEGATIVE = rgb(0.706, 0.196, 0.165);
const WARN = rgb(0.541, 0.353, 0.043);

type Rgb = ReturnType<typeof rgb>;
type FontKind = "regular" | "bold";

type Column<T> = {
  title: string;
  width: number;
  align: "left" | "right";
  value: (row: T) => string;
  tone?: (row: T) => Rgb;
  bold?: boolean;
};

const DOCUMENT_NAME = "Rapport de synthèse";

/** Filigrane : image rapports (ou logo) centrée, très atténuée, sous le contenu de chaque page. */
const WATERMARK_SIZE = 335;
const WATERMARK_OPACITY = 0.075;

class ReportDocument {
  page!: PDFPage;
  y = PAGE_HEIGHT;

  constructor(
    readonly pdf: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
    readonly brandName: string,
    readonly mark: PDFImage | null,
    readonly watermark: PDFImage | null,
    readonly printedAt: string,
  ) {}

  /** Dessine la marque dans une boîte de hauteur donnée (largeur bornée), renvoie la largeur occupée. */
  drawMark(x: number, yBottom: number, height: number, maxWidth: number): number {
    if (!this.mark) return 0;
    const scale = Math.min(height / this.mark.height, maxWidth / this.mark.width);
    const width = this.mark.width * scale;
    this.page.drawImage(this.mark, { x, y: yBottom + (height - this.mark.height * scale) / 2, width, height: this.mark.height * scale });
    return width;
  }

  font(kind: FontKind): PDFFont {
    return kind === "bold" ? this.bold : this.regular;
  }

  /** Nouvelle page : fond (filigrane + filet de marge) puis, après la première, l'en-tête courant. */
  addPage(continued: boolean): void {
    this.page = this.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    if (this.watermark) {
      // Dessiné en premier : le reste de la page passe par-dessus.
      const scale = Math.min(WATERMARK_SIZE / this.watermark.width, WATERMARK_SIZE / this.watermark.height);
      const width = this.watermark.width * scale;
      const height = this.watermark.height * scale;
      this.page.drawImage(this.watermark, {
        x: MARGIN_LEFT + (CONTENT_WIDTH - width) / 2,
        y: (PAGE_HEIGHT - height) / 2,
        width,
        height,
        opacity: WATERMARK_OPACITY,
      });
    }
    const spineTop = continued ? HEADER_LINE_Y - 6 : PAGE_HEIGHT - 40;
    const spineBottom = FOOTER_LINE_Y + 6;
    this.page.drawRectangle({ x: SPINE_X, y: spineBottom, width: 3.7, height: spineTop - spineBottom, color: INK });
    this.page.drawRectangle({ x: SPINE_X + 5.2, y: spineBottom, width: 1.3, height: spineTop - spineBottom, color: ACCENT });

    if (continued) {
      this.drawText(this.brandName, MARGIN_LEFT, HEADER_LINE_Y + 7, 7.5, "bold", INK);
      this.drawRight(DOCUMENT_NAME, PAGE_WIDTH - MARGIN_RIGHT, HEADER_LINE_Y + 7, 7.5, "regular", MUTED);
      this.hline(HEADER_LINE_Y, 0.5, LINE);
      this.y = HEADER_LINE_Y - 16;
      return;
    }
    this.y = PAGE_HEIGHT - 40;
  }

  ensure(height: number): void {
    if (this.y - height < CONTENT_BOTTOM) {
      this.addPage(true);
    }
  }

  drawText(text: string, x: number, y: number, size: number, kind: FontKind, color: Rgb): void {
    const safe = pdfSafe(text);
    if (!safe) {
      return;
    }
    this.page.drawText(safe, { x, y, size, font: this.font(kind), color });
  }

  drawRight(text: string, right: number, y: number, size: number, kind: FontKind, color: Rgb): void {
    this.drawText(text, right - this.widthOf(text, size, kind), y, size, kind, color);
  }

  hline(y: number, thickness: number, color: Rgb, x = MARGIN_LEFT, width = CONTENT_WIDTH): void {
    this.page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness, color });
  }

  /** Double filet (épais puis fin) : arrêté de registre. */
  doubleRule(y: number): void {
    this.hline(y, 1.6, INK);
    this.hline(y - 3.2, 0.5, INK);
  }

  clip(text: string, width: number, size: number, kind: FontKind): string {
    const font = this.font(kind);
    const safe = pdfSafe(text);
    if (font.widthOfTextAtSize(safe, size) <= width) {
      return safe;
    }
    const ellipsis = "...";
    let end = safe.length;
    while (end > 0 && font.widthOfTextAtSize(`${safe.slice(0, end)}${ellipsis}`, size) > width) {
      end -= 1;
    }
    return end === 0 ? "" : `${safe.slice(0, end)}${ellipsis}`;
  }

  widthOf(text: string, size: number, kind: FontKind): number {
    return this.font(kind).widthOfTextAtSize(pdfSafe(text), size);
  }

  stampFooters(): void {
    const pages = this.pdf.getPages();
    pages.forEach((page, index) => {
      page.drawLine({
        start: { x: MARGIN_LEFT, y: FOOTER_LINE_Y },
        end: { x: PAGE_WIDTH - MARGIN_RIGHT, y: FOOTER_LINE_Y },
        thickness: 0.5,
        color: LINE,
      });
      page.drawText(pdfSafe(`${this.brandName} · document interne · imprimé le ${this.printedAt}`), {
        x: MARGIN_LEFT,
        y: FOOTER_LINE_Y - 12,
        size: 7,
        font: this.regular,
        color: MUTED,
      });
      const label = `Page ${index + 1} / ${pages.length}`;
      const width = this.bold.widthOfTextAtSize(label, 7);
      page.drawText(label, {
        x: PAGE_WIDTH - MARGIN_RIGHT - width,
        y: FOOTER_LINE_Y - 12,
        size: 7,
        font: this.bold,
        color: INK,
      });
    });
  }
}

export async function renderOverviewPdf(
  data: ReportsOverviewResponse,
  branding: ReportBranding = DEFAULT_REPORT_BRANDING,
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${pdfSafe(branding.name)} - Rapport de synthese`);
  pdf.setAuthor(pdfSafe(branding.name));
  pdf.setCreator("Eyano");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mark = await embedImage(pdf, branding.mark);
  // Même fichier pour la marque et le filigrane : une seule intégration.
  const watermark = branding.watermark === branding.mark ? mark : await embedImage(pdf, branding.watermark);
  const doc = new ReportDocument(pdf, regular, bold, branding.name, mark, watermark, formatDateTime(data.generatedAt));
  doc.addPage(false);
  paintLetterhead(doc);
  paintTitle(doc, data);
  paintKpis(doc, data);
  paintStores(doc, data);
  paintPayments(doc, data);
  paintProducts(doc, data);
  paintStock(doc, data);
  paintVariances(doc, data);
  paintSales(doc, data);
  paintTransfers(doc, data);
  doc.stampFooters();
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}

/** Intègre une image de marque ; une image illisible est ignorée plutôt que de faire échouer l'export. */
async function embedImage(pdf: PDFDocument, image: ReportImage | null): Promise<PDFImage | null> {
  if (!image) return null;
  try {
    return image.kind === "png" ? await pdf.embedPng(image.bytes) : await pdf.embedJpg(image.bytes);
  } catch {
    return null;
  }
}

/** En-tête de lettre : marque et raison sociale à gauche, nature du document à droite, double filet. */
function paintLetterhead(doc: ReportDocument): void {
  const top = doc.y;
  const markHeight = 54;
  const markWidth = doc.drawMark(MARGIN_LEFT, top - markHeight, markHeight, 120);
  const textX = MARGIN_LEFT + (markWidth ? markWidth + 12 : 0);
  const textMiddle = top - markHeight / 2;
  doc.drawText(doc.clip(doc.brandName, PAGE_WIDTH - MARGIN_RIGHT - textX - 150, 15, "bold"), textX, textMiddle + 1, 15, "bold", INK);
  doc.drawText("Document interne", textX, textMiddle - 13, 8, "regular", MUTED);
  const right = PAGE_WIDTH - MARGIN_RIGHT;
  doc.drawRight(DOCUMENT_NAME, right, top - markHeight + 16, 9.5, "bold", INK);
  doc.drawRight(`Édité le ${doc.printedAt}`, right, top - markHeight + 3, 7.5, "regular", MUTED);
  const ruleY = top - markHeight - 10;
  doc.doubleRule(ruleY);
  doc.y = ruleY - 26;
}

function paintTitle(doc: ReportDocument, data: ReportsOverviewResponse): void {
  doc.drawText("Synthèse commerciale", MARGIN_LEFT, doc.y - 18, 22, "bold", INK);
  doc.y -= 34;
  const lead =
    "Ventes, marge, encaissements, stocks et caisses sur la période. Montants en dollars américains sauf mention contraire.";
  for (const line of wrap(doc, lead, CONTENT_WIDTH, 9, "regular")) {
    doc.drawText(line, MARGIN_LEFT, doc.y - 9, 9, "regular", MUTED);
    doc.y -= 13;
  }
  doc.y -= 10;

  // Fiche d'identification : bande teintée, filets entre colonnes.
  const facts = [
    { label: "Période", value: formatPeriod(data.period.from, data.period.to) },
    { label: "Périmètre", value: formatScope(data) },
    { label: "Taux de change", value: formatRates(data) ?? "Non renseignés" },
  ];
  const columnWidth = CONTENT_WIDTH / facts.length;
  const valueLines = facts.map((fact) => wrap(doc, fact.value, columnWidth - 20, 8.5, "bold").slice(0, 2));
  const height = 30 + Math.max(...valueLines.map((lines) => lines.length)) * 11;
  const top = doc.y;
  doc.page.drawRectangle({ x: MARGIN_LEFT, y: top - height, width: CONTENT_WIDTH, height, color: WASH });
  doc.hline(top, 0.5, LINE);
  doc.hline(top - height, 0.5, LINE);
  facts.forEach((fact, index) => {
    const x = MARGIN_LEFT + index * columnWidth;
    if (index > 0) {
      doc.page.drawLine({ start: { x, y: top }, end: { x, y: top - height }, thickness: 0.5, color: LINE });
    }
    doc.drawText(fact.label, x + 10, top - 14, 7, "regular", MUTED);
    valueLines[index].forEach((line, lineIndex) => {
      doc.drawText(line, x + 10, top - 27 - lineIndex * 11, 8.5, "bold", FG);
    });
  });
  doc.y = top - height - 18;
}

function paintKpis(doc: ReportDocument, data: ReportsOverviewResponse): void {
  const summary = data.financialSummary;
  const figures = [
    {
      label: "Chiffre d'affaires net",
      value: formatUsd(summary.revenueUsd),
      hint: `${formatQty(summary.salesCount)} vente(s), remises ${formatUsd(summary.discountsUsd)}`,
      color: INK,
    },
    { label: "Marge brute", value: formatUsd(summary.grossMarginUsd), hint: `Coût d'achat ${formatUsd(summary.costUsd)}`, color: moneyColor(summary.grossMarginUsd) },
    { label: "Résultat net", value: formatUsd(summary.netResultUsd), hint: `Dépenses ${formatUsd(summary.expensesUsd)}`, color: moneyColor(summary.netResultUsd) },
    {
      label: "Encaissements",
      value: formatUsd(summary.collectionsByCurrency.usd),
      hint: `dont ${formatCdf(summary.collectionsByCurrency.cdf)} en espèces`,
      color: INK,
    },
  ];
  const height = 58;
  doc.ensure(height + 10);
  const top = doc.y;
  const cell = CONTENT_WIDTH / figures.length;
  doc.hline(top, 1.6, INK);
  doc.hline(top - height, 0.5, LINE);
  figures.forEach((figure, index) => {
    const x = MARGIN_LEFT + index * cell;
    if (index > 0) {
      doc.page.drawLine({ start: { x, y: top - 1 }, end: { x, y: top - height }, thickness: 0.5, color: LINE });
    }
    doc.drawText(doc.clip(figure.label, cell - 20, 7.5, "regular"), x + 10, top - 16, 7.5, "regular", MUTED);
    const valueSize = doc.widthOf(figure.value, 13, "bold") > cell - 20 ? 11 : 13;
    doc.drawText(figure.value, x + 10, top - 33, valueSize, "bold", figure.color);
    doc.drawText(doc.clip(figure.hint, cell - 20, 6.8, "regular"), x + 10, top - 47, 6.8, "regular", MUTED);
  });
  doc.y = top - height - 22;
}

function paintStores(doc: ReportDocument, data: ReportsOverviewResponse): void {
  const rows = [...data.byStore].sort((a, b) => b.revenueUsd - a.revenueUsd || a.name.localeCompare(b.name, "fr"));
  sectionTitle(doc, "Ventes et dépenses par boutique", `${rows.length} boutique(s)`);
  const [code, name, count, revenue, expenses] = splitWidths([70, 190, 70, 96, 96]);
  const total = rows.reduce(
    (acc, row) => ({ sales: acc.sales + row.salesCount, revenue: acc.revenue + row.revenueUsd, expenses: acc.expenses + row.expensesUsd }),
    { sales: 0, revenue: 0, expenses: 0 },
  );
  drawTable(
    doc,
    rows,
    [
      { title: "Code", width: code, align: "left", value: (row: ReportsStoreRow) => row.code },
      { title: "Boutique", width: name, align: "left", value: (row) => row.name, bold: true },
      { title: "Ventes", width: count, align: "right", value: (row) => formatQty(row.salesCount) },
      { title: "CA", width: revenue, align: "right", value: (row) => formatUsd(row.revenueUsd) },
      { title: "Dépenses", width: expenses, align: "right", value: (row) => formatUsd(row.expensesUsd), tone: () => MUTED },
    ],
    rows.length > 0 ? ["Total", "", formatQty(total.sales), formatUsd(total.revenue), formatUsd(total.expenses)] : undefined,
  );
}

function paintPayments(doc: ReportDocument, data: ReportsOverviewResponse): void {
  const rows = paymentRows(data);
  const total = rows.reduce((sum, row) => sum + row.totalUsd, 0);
  sectionTitle(doc, "Encaissements par moyen de paiement");
  const [method, count, amount, share] = splitWidths([250, 90, 120, 70]);
  drawTable(
    doc,
    rows,
    [
      { title: "Moyen", width: method, align: "left", value: (row) => paymentLabel(row.method), bold: true },
      { title: "Lignes", width: count, align: "right", value: (row) => formatQty(row.count) },
      { title: "Montant", width: amount, align: "right", value: (row) => formatUsd(row.totalUsd) },
      { title: "Part", width: share, align: "right", value: (row) => formatShare(row.totalUsd, total), tone: () => MUTED },
    ],
    rows.length > 0 ? ["Total", "", formatUsd(total), "100 %"] : undefined,
  );
}

function paintProducts(doc: ReportDocument, data: ReportsOverviewResponse): void {
  sectionTitle(doc, "Produits par chiffre d'affaires", `${data.topProducts.length} produit(s)`);
  const [rank, reference, name, qty, revenue, margin] = splitWidths([42, 78, 192, 50, 84, 84]);
  drawTable(
    doc,
    data.topProducts.map((row, index) => ({ ...row, rank: index + 1 })),
    [
      { title: "Rang", width: rank, align: "right", value: (row) => String(row.rank), tone: () => MUTED },
      { title: "Référence", width: reference, align: "left", value: (row: ReportsTopProduct & { rank: number }) => row.reference },
      { title: "Produit", width: name, align: "left", value: (row) => row.name, bold: true },
      { title: "Qté", width: qty, align: "right", value: (row) => formatQty(row.qtySold) },
      { title: "CA", width: revenue, align: "right", value: (row) => formatUsd(row.revenueUsd) },
      {
        title: "Marge",
        width: margin,
        align: "right",
        value: (row) => formatUsd(row.marginUsd),
        tone: (row) => moneyColor(row.marginUsd),
      },
    ],
  );
}

function paintStock(doc: ReportDocument, data: ReportsOverviewResponse): void {
  if (!data.stock) {
    return;
  }
  const ranked = [...data.stock.rows].sort((a, b) => b.valuationUsd - a.valuationUsd || a.name.localeCompare(b.name, "fr"));
  const preview = ranked.slice(0, STOCK_PREVIEW);
  const hidden = data.stock.rows.length - preview.length;
  sectionTitle(
    doc,
    "Valorisation des stocks",
    `${formatUsd(data.stock.totalValuationUsd)} pour ${formatQty(data.stock.totalUnits)} unités`,
  );
  if (hidden > 0 || data.stock.truncated) {
    const note = data.stock.truncated
      ? `Extrait des ${preview.length} articles les plus valorisés. La source est limitée à 300 lignes ; le détail complet est dans l'export Excel.`
      : `Extrait des ${preview.length} articles les plus valorisés. ${hidden} autre(s) article(s) dans l'export Excel.`;
    paintNote(doc, note);
  }
  if (data.stock.showWarehouse) {
    const [reference, name, warehouse, stores, total, valuation] = splitWidths([68, 175, 62, 62, 58, 97]);
    drawTable(doc, preview, [
      { title: "Référence", width: reference, align: "left", value: (row: ReportsStockRow) => row.reference },
      { title: "Produit", width: name, align: "left", value: (row) => row.name, bold: true },
      { title: "Entrepôt", width: warehouse, align: "right", value: (row) => formatQty(row.warehouseQty) },
      { title: "Boutiques", width: stores, align: "right", value: (row) => formatQty(row.storesQty) },
      { title: "Total", width: total, align: "right", value: (row) => formatQty(row.totalQty), bold: true },
      { title: "Valeur", width: valuation, align: "right", value: (row) => formatUsd(row.valuationUsd) },
    ]);
    return;
  }
  const [reference, name, stores, total, valuation] = splitWidths([78, 215, 70, 62, 97]);
  drawTable(doc, preview, [
    { title: "Référence", width: reference, align: "left", value: (row: ReportsStockRow) => row.reference },
    { title: "Produit", width: name, align: "left", value: (row) => row.name, bold: true },
    { title: "Boutiques", width: stores, align: "right", value: (row) => formatQty(row.storesQty) },
    { title: "Total", width: total, align: "right", value: (row) => formatQty(row.totalQty), bold: true },
    { title: "Valeur", width: valuation, align: "right", value: (row) => formatUsd(row.valuationUsd) },
  ]);
}

function paintVariances(doc: ReportDocument, data: ReportsOverviewResponse): void {
  sectionTitle(doc, "Écarts de clôture de caisse", "Compté moins attendu");
  const [store, register, closed, usd, cdf] = splitWidths([130, 110, 118, 82, 82]);
  drawTable(doc, data.cashVariances, [
    { title: "Boutique", width: store, align: "left", value: (row: ReportsCashVariance) => row.storeName, bold: true },
    { title: "Caisse", width: register, align: "left", value: (row) => row.registerLabel },
    { title: "Clôture", width: closed, align: "left", value: (row) => formatDateTime(row.closedAt), tone: () => MUTED },
    {
      title: "Écart USD",
      width: usd,
      align: "right",
      value: (row) => formatUsd(row.varianceUsd),
      tone: (row) => varianceColor(row.varianceUsd, row.varianceCdf),
    },
    {
      title: "Écart CDF",
      width: cdf,
      align: "right",
      value: (row) => formatCdf(row.varianceCdf),
      tone: (row) => varianceColor(row.varianceUsd, row.varianceCdf),
    },
  ]);
}

function paintSales(doc: ReportDocument, data: ReportsOverviewResponse): void {
  sectionTitle(doc, "Dernières ventes de la période");
  const [number, store, when, total] = splitWidths([110, 190, 130, 92]);
  drawTable(doc, data.recentSales, [
    { title: "N° de vente", width: number, align: "left", value: (row: ReportsRecentSale) => row.saleNumber },
    { title: "Boutique", width: store, align: "left", value: (row) => row.storeName },
    { title: "Date", width: when, align: "left", value: (row) => formatDateTime(row.completedAt), tone: () => MUTED },
    { title: "Total", width: total, align: "right", value: (row) => formatUsd(row.totalUsd), bold: true },
  ]);
}

function paintTransfers(doc: ReportDocument, data: ReportsOverviewResponse): void {
  if (!data.activeTransfers) {
    return;
  }
  sectionTitle(doc, "Transferts en cours", `${data.activeTransfers.activeCount} dossier(s) ni reçus ni annulés`);
  const summary = transferSummary(data.activeTransfers.byStatus);
  if (summary) {
    paintNote(doc, summary);
  }
  const [reference, store, status, created] = splitWidths([110, 180, 130, 102]);
  drawTable(doc, data.activeTransfers.recent, [
    { title: "Référence", width: reference, align: "left", value: (row: ReportsActiveTransfer) => row.reference },
    { title: "Boutique", width: store, align: "left", value: (row) => row.storeName, bold: true },
    { title: "Statut", width: status, align: "left", value: (row) => transferStatusLabel(row.status) },
    { title: "Créé le", width: created, align: "left", value: (row) => formatDateTime(row.createdAt), tone: () => MUTED },
  ]);
}

function sectionTitle(doc: ReportDocument, title: string, hint?: string): void {
  // Titre jamais seul en bas de page : on garde la place du titre, de l'en-tête et de deux lignes.
  doc.ensure(84);
  const top = doc.y;
  doc.drawText(title, MARGIN_LEFT, top - 12, 11, "bold", INK);
  if (hint) {
    const size = 7.5;
    const clipped = doc.clip(hint, CONTENT_WIDTH * 0.5, size, "regular");
    doc.drawRight(clipped, PAGE_WIDTH - MARGIN_RIGHT, top - 11, size, "regular", MUTED);
  }
  doc.y = top - 22;
}

function paintNote(doc: ReportDocument, text: string): void {
  const size = 7.8;
  const lines = wrap(doc, text, CONTENT_WIDTH - 20, size, "regular");
  const height = lines.length * 11 + 10;
  doc.ensure(height + 6);
  const top = doc.y;
  doc.page.drawRectangle({ x: MARGIN_LEFT, y: top - height, width: CONTENT_WIDTH, height, color: NOTE_WASH });
  doc.page.drawRectangle({ x: MARGIN_LEFT, y: top - height, width: 1.6, height, color: ACCENT });
  lines.forEach((line, index) => {
    doc.drawText(line, MARGIN_LEFT + 10, top - 13 - index * 11, size, "regular", FG);
  });
  doc.y = top - height - 6;
}

function drawTable<T>(doc: ReportDocument, rows: T[], columns: Array<Column<T>>, totals?: string[]): void {
  const headerHeight = 19;
  const rowHeight = 17;
  const cellText = (text: string, column: Column<T>, x: number, y: number, size: number, kind: FontKind, color: Rgb) => {
    const label = doc.clip(text, column.width - 14, size, kind);
    const textX = column.align === "right" ? x + column.width - 7 - doc.widthOf(label, size, kind) : x + 7;
    doc.drawText(label, textX, y, size, kind, color);
  };
  const paintHeader = () => {
    doc.ensure(headerHeight + rowHeight);
    const top = doc.y;
    doc.page.drawRectangle({ x: MARGIN_LEFT, y: top - headerHeight, width: CONTENT_WIDTH, height: headerHeight, color: WASH });
    doc.hline(top - headerHeight, 1, INK);
    let x = MARGIN_LEFT;
    for (const column of columns) {
      cellText(column.title, column, x, top - 12.5, 7.5, "bold", INK);
      x += column.width;
    }
    doc.y = top - headerHeight;
  };

  paintHeader();
  if (rows.length === 0) {
    doc.drawText("Aucune donnée sur la période.", MARGIN_LEFT + 7, doc.y - 12, 8, "regular", MUTED);
    doc.hline(doc.y - rowHeight, 0.5, LINE);
    doc.y -= rowHeight + 20;
    return;
  }

  rows.forEach((row, index) => {
    if (doc.y - rowHeight < CONTENT_BOTTOM) {
      paintHeader();
    }
    const top = doc.y;
    if (index % 2 === 1) {
      doc.page.drawRectangle({ x: MARGIN_LEFT, y: top - rowHeight, width: CONTENT_WIDTH, height: rowHeight, color: ZEBRA });
    }
    doc.hline(top - rowHeight, 0.4, LINE);
    let x = MARGIN_LEFT;
    for (const column of columns) {
      const kind: FontKind = column.bold ? "bold" : "regular";
      cellText(column.value(row), column, x, top - 11.5, 8, kind, column.tone?.(row) ?? (column.bold ? INK : FG));
      x += column.width;
    }
    doc.y = top - rowHeight;
  });

  if (totals) {
    const height = 19;
    doc.ensure(height + 4);
    const top = doc.y;
    doc.page.drawRectangle({ x: MARGIN_LEFT, y: top - height, width: CONTENT_WIDTH, height, color: WASH });
    doc.hline(top, 1, INK);
    let x = MARGIN_LEFT;
    columns.forEach((column, index) => {
      if (totals[index]) cellText(totals[index], column, x, top - 12.5, 8, "bold", INK);
      x += column.width;
    });
    doc.hline(top - height, 0.8, INK);
    doc.hline(top - height - 2.2, 0.8, INK);
    doc.y = top - height - 2.2;
  }
  doc.y -= 22;
}

function wrap(doc: ReportDocument, text: string, maxWidth: number, size: number, kind: FontKind): string[] {
  const words = pdfSafe(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (doc.widthOf(next, size, kind) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function formatShare(part: number, total: number): string {
  if (total <= 0) return "-";
  const value = (part / total) * 100;
  return `${formatGrouped(value, 1)} %`;
}

function splitWidths(parts: number[]): number[] {
  const sum = parts.reduce((total, part) => total + part, 0);
  const scaled = parts.map((part) => Math.floor((part / sum) * CONTENT_WIDTH * 100) / 100);
  const used = scaled.reduce((total, part) => total + part, 0);
  scaled[scaled.length - 1] = Math.round((scaled[scaled.length - 1] + (CONTENT_WIDTH - used)) * 100) / 100;
  return scaled;
}

function paymentRows(data: ReportsOverviewResponse): Array<{ method: PaymentMethod; count: number; totalUsd: number }> {
  const methods: PaymentMethod[] = ["CASH", "MPESA", "ORANGE_MONEY", "AIRTEL_MONEY"];
  return methods
    .flatMap((method) => {
      const stats = data.financialSummary.collectionsByMethod[method];
      if (!stats) {
        return [];
      }
      return [{ method, count: stats.count, totalUsd: stats.totalUsd }];
    })
    .sort((a, b) => b.totalUsd - a.totalUsd);
}

function paymentLabel(method: PaymentMethod): string {
  switch (method) {
    case "CASH":
      return "Espèces";
    case "MPESA":
      return "M-Pesa";
    case "ORANGE_MONEY":
      return "Orange Money";
    case "AIRTEL_MONEY":
      return "Airtel Money";
    default: {
      const unexpected: never = method;
      return unexpected;
    }
  }
}

function transferStatusLabel(status: TransferStatus): string {
  switch (status) {
    case "DRAFT":
      return "Brouillon";
    case "PENDING":
      return "En attente";
    case "VALIDATED":
      return "Validé";
    case "PREPARING":
      return "En préparation";
    case "SHIPPED":
      return "Expédié";
    case "PARTIALLY_RECEIVED":
      return "Partiellement réceptionné";
    case "RECEIVED":
      return "Réceptionné";
    case "CANCELLED":
      return "Annulé";
    default: {
      const unexpected: never = status;
      return unexpected;
    }
  }
}

const TRANSFER_ORDER: TransferStatus[] = [
  "DRAFT",
  "PENDING",
  "VALIDATED",
  "PREPARING",
  "SHIPPED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
];

function transferSummary(byStatus: Partial<Record<TransferStatus, number>>): string {
  return TRANSFER_ORDER.filter((status) => (byStatus[status] ?? 0) > 0)
    .map((status) => `${transferStatusLabel(status)} ${byStatus[status]}`)
    .join("   ·   ");
}

function formatScope(data: ReportsOverviewResponse): string {
  if (!data.storeId) {
    return "Toutes les boutiques";
  }
  if (data.byStore.length === 1) {
    return `${data.byStore[0].code} · ${data.byStore[0].name}`;
  }
  const match = data.byStore.find((store) => store.storeId === data.storeId);
  return match ? `${match.code} · ${match.name}` : "Boutique sélectionnée";
}

function formatRates(data: ReportsOverviewResponse): string | null {
  const enc = data.exchangeRates.encaissementRate;
  const dec = data.exchangeRates.decaissementRate;
  if (enc == null && dec == null) {
    return null;
  }
  const encLabel = enc == null ? "-" : `${formatQty(enc)} CDF/USD`;
  const decLabel = dec == null ? "-" : `${formatQty(dec)} CDF/USD`;
  return `Encaissement ${encLabel}, décaissement ${decLabel}`;
}

function formatPeriod(from: string | null, to: string | null): string {
  if (!from && !to) {
    return "Tout l'historique";
  }
  return `${formatDay(from) ?? "..."} · ${formatDay(to) ?? "..."}`;
}

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

function formatDay(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${formatDay(iso)} ${hours}:${minutes}`;
}

function formatUsd(value: number): string {
  return `${formatGrouped(value, 2)} USD`;
}

function formatCdf(value: number): string {
  return `${formatGrouped(value, 0)} CDF`;
}

function formatQty(value: number): string {
  return formatGrouped(value, Number.isInteger(value) ? 0 : 2);
}

function formatGrouped(value: number, decimals: number): string {
  if (!Number.isFinite(value)) {
    return decimals === 0 ? "0" : "0,00";
  }
  const sign = value < 0 ? "-" : "";
  const fixed = Math.abs(value).toFixed(decimals);
  const [whole, fraction] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return fraction == null ? `${sign}${grouped}` : `${sign}${grouped},${fraction}`;
}

function moneyColor(value: number): Rgb {
  if (value < -0.004) {
    return NEGATIVE;
  }
  if (value > 0.004) {
    return POSITIVE;
  }
  return INK;
}

function varianceColor(usd: number, cdf: number): Rgb {
  if (usd < -0.004 || cdf < -0.5) {
    return NEGATIVE;
  }
  if (usd > 0.004 || cdf > 0.5) {
    return WARN;
  }
  return POSITIVE;
}

function pdfSafe(value: string): string {
  return value
    .replace(/\u202F/g, " ")
    .replace(/\u00A0/g, " ")
    .replace(/\u2019/g, "'")
    .replace(/\u2018/g, "'")
    .replace(/\u201C/g, '"')
    .replace(/\u201D/g, '"')
    .replace(/\u2013/g, "-")
    .replace(/\u2014/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u0152/g, "OE")
    .replace(/\u0153/g, "oe")
    .replace(/[^\u0020-\u00FF]/g, "?");
}
