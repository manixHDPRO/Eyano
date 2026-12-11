import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import {
  clearAuthBackground,
  clearBrandingLogo,
  fetchPublicBranding,
  type PublicBranding,
  uploadAuthBackground,
  uploadBrandingLogo,
} from "../../lib/api/branding";
import { EYANO_LOGO_LIGHT_SRC, EYANO_LOGO_SRC } from "../../lib/brand";

export const BRANDING_QUERY_KEY = ["settings", "branding"] as const;

const FALLBACK_BRANDING: PublicBranding = {
  legalName: "Eyano",
  logoUrl: null,
  authBackgroundUrl: null,
  idleLockMinutes: 15,
};

type BrandingContextValue = {
  branding: PublicBranding;
  ready: boolean;
  logoSrc: string;
  logoLightSrc: string;
  /** Image documents (rapports / factures), uploadée côté paramètres. */
  documentImageSrc: string | null;
  refreshBranding: () => Promise<void>;
  uploadLogo: (file: File) => Promise<PublicBranding>;
  clearLogo: () => Promise<PublicBranding>;
  uploadDocumentImage: (file: File) => Promise<PublicBranding>;
  clearDocumentImage: () => Promise<PublicBranding>;
};

const BrandingContext = createContext<BrandingContextValue | null>(null);

type BrandingProviderProps = {
  children: ReactNode;
};

export function BrandingProvider({ children }: BrandingProviderProps) {
  const queryClient = useQueryClient();
  const brandingQuery = useQuery({
    queryKey: BRANDING_QUERY_KEY,
    queryFn: fetchPublicBranding,
    staleTime: 60_000,
    retry: 1,
  });

  const branding = brandingQuery.data ?? FALLBACK_BRANDING;

  const refreshBranding = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: BRANDING_QUERY_KEY });
  }, [queryClient]);

  const uploadLogo = useCallback(
    async (file: File) => {
      const next = await uploadBrandingLogo(file);
      queryClient.setQueryData(BRANDING_QUERY_KEY, next);
      return next;
    },
    [queryClient],
  );

  const clearLogo = useCallback(async () => {
    const next = await clearBrandingLogo();
    queryClient.setQueryData(BRANDING_QUERY_KEY, next);
    return next;
  }, [queryClient]);

  const uploadDocumentImage = useCallback(
    async (file: File) => {
      const next = await uploadAuthBackground(file);
      queryClient.setQueryData(BRANDING_QUERY_KEY, next);
      return next;
    },
    [queryClient],
  );

  const clearDocumentImage = useCallback(async () => {
    const next = await clearAuthBackground();
    queryClient.setQueryData(BRANDING_QUERY_KEY, next);
    return next;
  }, [queryClient]);

  const value = useMemo<BrandingContextValue>(
    () => ({
      branding,
      ready: brandingQuery.isFetched || brandingQuery.isError,
      logoSrc: branding.logoUrl ?? EYANO_LOGO_SRC,
      logoLightSrc: branding.logoUrl ?? EYANO_LOGO_LIGHT_SRC,
      documentImageSrc: branding.authBackgroundUrl,
      refreshBranding,
      uploadLogo,
      clearLogo,
      uploadDocumentImage,
      clearDocumentImage,
    }),
    [
      branding,
      brandingQuery.isError,
      brandingQuery.isFetched,
      clearDocumentImage,
      clearLogo,
      refreshBranding,
      uploadDocumentImage,
      uploadLogo,
    ],
  );

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): BrandingContextValue {
  const context = useContext(BrandingContext);
  if (!context) {
    throw new Error("useBranding doit être utilisé dans BrandingProvider.");
  }
  return context;
}

/** Fallback statique pour écrans hors provider (ex. impressions hors app). */
export function resolveDefaultLogoSrc(onDark = false): string {
  return onDark ? EYANO_LOGO_LIGHT_SRC : EYANO_LOGO_SRC;
}
