import { EYANO_LOGO_ALT, EYANO_LOGO_SRC } from "../lib/brand";
import { useBranding } from "../modules/branding/BrandingProvider";

type PrintBrandMarkProps = {
  className?: string;
  /** Variante compacte (pied de page / ticket). */
  compact?: boolean;
  alt?: string;
};

/**
 * Marque documents imprimés : image rapports/factures si uploadée, sinon logo.
 */
export function PrintBrandMark({ className = "", compact = false, alt }: PrintBrandMarkProps) {
  const { branding, logoSrc, documentImageSrc } = useBranding();
  const src = documentImageSrc ?? logoSrc ?? EYANO_LOGO_SRC;
  const label = alt ?? branding.legalName ?? EYANO_LOGO_ALT;

  return (
    <img
      src={src}
      alt={label}
      className={className}
      width={compact ? 72 : 140}
      height={compact ? 18 : 36}
      decoding="async"
    />
  );
}
