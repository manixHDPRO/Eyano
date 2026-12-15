import { PrintDocumentPortal } from "../../components/print/PrintDocument";
import type { PosDailySalesReport } from "../../lib/api/types";
import { PosDailySalesReportPrintSheet } from "./PosDailySalesReportPrintSheet";

type PosDailySalesReportPrintProps = {
  report: PosDailySalesReport;
  onPrinted: () => void;
};

export function PosDailySalesReportPrint({ report, onPrinted }: PosDailySalesReportPrintProps) {
  return (
    <PrintDocumentPortal
      documentName="Rapport de caisse"
      reference={`${report.cashRegister.code} · ${new Date(`${report.reportDate}T12:00:00`).toLocaleDateString("fr-FR")}`}
      generatedAt={report.generatedAt}
      onPrinted={onPrinted}
    >
      <PosDailySalesReportPrintSheet report={report} />
    </PrintDocumentPortal>
  );
}
