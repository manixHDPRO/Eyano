import { EYANO_LOGO_ALT } from "../lib/brand";
import { useBranding } from "../modules/branding/BrandingProvider";
import { isDarkTheme } from "../modules/theme/theme";
import { useTheme } from "../modules/theme/ThemeProvider";

type EyanoLogoProps = {
  compact?: boolean;
  className?: string;
  /** Conservé pour compatibilité API (charte sur fond clair). */
  onLight?: boolean;
  tone?: "auto" | "onDark";
};

export function EyanoLogo({ compact = false, className = "", tone = "auto" }: EyanoLogoProps) {
  const { themeId } = useTheme();
  const { branding, logoSrc, logoLightSrc } = useBranding();
  const dark = tone === "onDark" || (tone === "auto" && isDarkTheme(themeId));

  return (
    <div className={`flex min-w-0 items-center ${className}`}>
      <img
        src={dark ? logoLightSrc : logoSrc}
        alt={branding.legalName || EYANO_LOGO_ALT}
        width={compact ? 112 : 280}
        height={compact ? 40 : 72}
        decoding="async"
        className={
          compact
            ? "h-8 w-auto max-w-[8.5rem] shrink-0 object-contain object-left"
            : "h-auto w-full max-w-[13.5rem] shrink-0 object-contain object-left"
        }
      />
    </div>
  );
}
