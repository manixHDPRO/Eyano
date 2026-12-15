import { PrintDocumentPortal } from "../../components/print/PrintDocument";
import type { TransferShipPrintPayload } from "./transfer-ship-print-data";
import { TransferShipPrintSheet } from "./TransferShipPrintSheet";

type TransferShipPrintProps = {
  payload: TransferShipPrintPayload;
  onPrinted: () => void;
};

export function TransferShipPrint({ payload, onPrinted }: TransferShipPrintProps) {
  return (
    <PrintDocumentPortal
      documentName="Fiche de transfert"
      reference={payload.detail.reference}
      generatedAt={payload.generatedAt}
      onPrinted={onPrinted}
    >
      <TransferShipPrintSheet payload={payload} />
    </PrintDocumentPortal>
  );
}
