import { PrintBrandMark } from "../../components/PrintBrandMark";
import { useBranding } from "../branding/BrandingProvider";

type ReceiptPreviewProps = {
  storeName: string;
  city?: string;
  header?: string;
  footer?: string;
};

export function ReceiptPreview({ storeName, city, header, footer }: ReceiptPreviewProps) {
  const title = header?.trim() || storeName.trim() || "Nom de la boutique";
  const closing = footer?.trim() || "Merci de votre visite";
  // Même règle que le ticket imprimé : le logo n'apparaît que si une image documents est configurée.
  const { documentImageSrc } = useBranding();

  return (
    <aside className="overflow-hidden rounded-panel border border-line bg-surface">
      <div className="border-b border-line px-4 py-3">
        <p className="text-xs font-medium text-fg-muted">Aperçu ticket</p>
        <p className="mt-0.5 text-sm font-semibold text-fg-strong">80 mm · POS</p>
      </div>
      <div className="bg-sunken px-4 py-6">
        <div className="pos-receipt-ticket-paper mx-auto w-[210px] rounded-control px-4 py-5 shadow-raised">
          <div className="border-b border-dashed border-line-strong pb-3 text-center">
            {documentImageSrc ? (
              <PrintBrandMark className="mx-auto mb-2 h-10 w-auto max-w-[80%] object-contain" alt={title} />
            ) : null}
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider">{title}</p>
            {city?.trim() ? <p className="mt-1 font-mono text-[10px] opacity-70">{city.trim()}</p> : null}
          </div>
          <div className="space-y-1.5 py-3 font-mono text-[10px]">
            <div className="flex justify-between gap-2">
              <span>Article exemple</span>
              <span>12.00</span>
            </div>
            <div className="flex justify-between opacity-70">
              <span>Qté 1</span>
              <span>USD</span>
            </div>
          </div>
          <div className="border-t border-dashed border-line-strong pt-3 font-mono text-[10px]">
            <div className="flex justify-between font-bold">
              <span>TOTAL</span>
              <span>12.00 USD</span>
            </div>
            <p className="mt-3 text-center text-[9px] leading-relaxed opacity-80">{closing}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
