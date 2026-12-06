import { createPortal } from "react-dom";
import { usePosThermalPrint } from "../pos/usePosThermalPrint";
import type { PurchaseOrderPrintPayload } from "./purchase-order-print-data";
import { PurchaseOrderFromSalesPrintSheet } from "./PurchaseOrderFromSalesPrintSheet";

type PurchaseOrderFromSalesPrintProps = {
  payload: PurchaseOrderPrintPayload;
  onPrinted: () => void;
};

export function PurchaseOrderFromSalesPrint({ payload, onPrinted }: PurchaseOrderFromSalesPrintProps) {
  usePosThermalPrint(onPrinted, payload.generatedAt);

  return createPortal(
    <div id="eyano-purchase-order-print" className="top-selling-print-root">
      <PurchaseOrderFromSalesPrintSheet payload={payload} />
    </div>,
    document.body,
  );
}