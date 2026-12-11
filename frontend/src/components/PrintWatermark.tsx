import { useBranding } from "../modules/branding/BrandingProvider";

type PrintWatermarkProps = {
  className?: string;
};

/**
 * Filigrane documents imprimés : image rapports/factures, répétée sur chaque page.
 */
export function PrintWatermark({ className = "" }: PrintWatermarkProps) {
  const { documentImageSrc } = useBranding();
  if (!documentImageSrc) {
    return null;
  }

  return (
    <div className={`print-watermark ${className}`.trim()} aria-hidden="true">
      <img src={documentImageSrc} alt="" className="print-watermark__img" decoding="async" />
    </div>
  );
}
