import { PrintDocumentPortal } from "../../components/print/PrintDocument";
import type { ProductsCatalogPrintPayload } from "./products-catalog-print-data";
import { ProductsCatalogPrintSheet } from "./ProductsCatalogPrintSheet";

type ProductsCatalogPrintProps = {
  payload: ProductsCatalogPrintPayload;
  onPrinted: () => void;
};

export function ProductsCatalogPrint({ payload, onPrinted }: ProductsCatalogPrintProps) {
  return (
    <PrintDocumentPortal
      documentName="Liste des produits"
      orientation="landscape"
      generatedAt={payload.generatedAt}
      onPrinted={onPrinted}
    >
      <ProductsCatalogPrintSheet payload={payload} />
    </PrintDocumentPortal>
  );
}
