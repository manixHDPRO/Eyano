import { PrintDocumentPortal } from "../../components/print/PrintDocument";
import type { PurchaseOrderPrintPayload } from "./purchase-order-print-data";
import { PurchaseOrderFromSalesPrintSheet } from "./PurchaseOrderFromSalesPrintSheet";

type PurchaseOrderFromSalesPrintProps = {
  payload: PurchaseOrderPrintPayload;
  onPrinted: () => void;
};

export function PurchaseOrderFromSalesPrint({ payload, onPrinted }: PurchaseOrderFromSalesPrintProps) {
  return (
    <PrintDocumentPortal
      documentName="Bon de commande"
      generatedAt={payload.generatedAt}
      onPrinted={onPrinted}
    >
      <PurchaseOrderFromSalesPrintSheet payload={payload} />
    </PrintDocumentPortal>
  );
}
