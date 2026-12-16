import { DocFacts, DocLetterhead, DocTitle, formatPrintedAt } from "../../components/print/PrintDocument";
import type { ProductStatus } from "../../lib/api/types";
import { formatUsd } from "./money";
import { categoryPath, productStatusLabel } from "./product-status";
import type { ProductsCatalogPrintPayload } from "./products-catalog-print-data";

type ProductsCatalogPrintSheetProps = {
  payload: ProductsCatalogPrintPayload;
};

const STATUS_TAG: Record<ProductStatus, string> = {
  ACTIVE: "doc-tag doc-tag--positive",
  DRAFT: "doc-tag doc-tag--warn",
  INACTIVE: "doc-tag",
  ARCHIVED: "doc-tag doc-tag--muted",
};

export function ProductsCatalogPrintSheet({ payload }: ProductsCatalogPrintSheetProps) {
  const printedAt = formatPrintedAt(payload.generatedAt);
  const selection = [
    payload.filters.search ? `Recherche « ${payload.filters.search} »` : null,
    payload.filters.categoryLabel,
  ]
    .filter(Boolean)
    .join(", ");
  const count = payload.items.length;
  const totalStock = payload.items.reduce((sum, product) => sum + product.warehouseStock, 0);

  return (
    <>
      <DocLetterhead kind="Catalogue produits" dateLabel={`Édité le ${printedAt}`} />
      <DocTitle
        title="Liste générale des produits"
        lead="Prix en dollars américains. Le stock indiqué est celui de l'entrepôt au moment de l'impression."
      />
      <DocFacts
        items={[
          { label: "Sélection", value: selection || "Catalogue complet", wide: true },
          { label: "Produits listés", value: `${count.toLocaleString("fr-FR")} sur ${payload.total.toLocaleString("fr-FR")}` },
          { label: "Stock entrepôt", value: `${totalStock.toLocaleString("fr-FR")} unités` },
        ]}
      />

      <table className="doc-table">
        <colgroup>
          <col style={{ width: "10%" }} />
          <col style={{ width: "26%" }} />
          <col style={{ width: "17%" }} />
          <col style={{ width: "9.5%" }} />
          <col style={{ width: "9.5%" }} />
          <col style={{ width: "6.5%" }} />
          <col style={{ width: "8.5%" }} />
          <col style={{ width: "13%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Référence</th>
            <th scope="col">Désignation</th>
            <th scope="col">Catégorie</th>
            <th scope="col" className="doc-num">
              Prix d&apos;achat
            </th>
            <th scope="col" className="doc-num">
              Prix de vente
            </th>
            <th scope="col" className="doc-num">
              Stock
            </th>
            <th scope="col">Statut</th>
            <th scope="col">Code-barres</th>
          </tr>
        </thead>
        <tbody>
          {payload.items.map((product) => {
            const origin = [product.brand, product.originCountry].filter(Boolean).join(", ");
            return (
              <tr key={product.id}>
                <td className="doc-ref">{product.reference}</td>
                <td>
                  <span className="doc-strong">{product.name}</span>
                  {origin ? <span className="doc-sub">{origin}</span> : null}
                </td>
                <td>{categoryPath(product.category.parentName, product.category.name)}</td>
                <td className="doc-num doc-muted">{formatUsd(product.purchasePrice)}</td>
                <td className="doc-num">
                  <span className="doc-strong">{formatUsd(product.finalPrice)}</span>
                  {product.discountPercent > 0 ? (
                    <span className="doc-sub">remise {formatPercent(product.discountPercent)}</span>
                  ) : null}
                </td>
                <td className="doc-num">{product.warehouseStock.toLocaleString("fr-FR")}</td>
                <td>
                  <span className={STATUS_TAG[product.status]}>{productStatusLabel(product.status)}</span>
                </td>
                <td className="doc-ref">{product.barcode?.code ?? "-"}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5} className="doc-total-label">
              {count.toLocaleString("fr-FR")} produit{count > 1 ? "s" : ""}, stock entrepôt total
            </td>
            <td className="doc-num">{totalStock.toLocaleString("fr-FR")}</td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </>
  );
}

function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(value)} %`;
}
