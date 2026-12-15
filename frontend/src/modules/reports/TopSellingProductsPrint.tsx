import { PrintDocumentPortal } from "../../components/print/PrintDocument";
import type { TopSellingPrintPayload } from "./top-selling-print-data";
import { TopSellingProductsPrintSheet } from "./TopSellingProductsPrintSheet";

type TopSellingProductsPrintProps = {
  payload: TopSellingPrintPayload;
  onPrinted: () => void;
};

export function TopSellingProductsPrint({ payload, onPrinted }: TopSellingProductsPrintProps) {
  return (
    <PrintDocumentPortal
      documentName="Produits les plus vendus"
      generatedAt={payload.generatedAt}
      onPrinted={onPrinted}
    >
      <TopSellingProductsPrintSheet payload={payload} />
    </PrintDocumentPortal>
  );
}
