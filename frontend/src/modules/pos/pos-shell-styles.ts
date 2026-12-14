/** Panneaux de la caisse POS : mêmes surfaces que l'administration (design system Registre). */

export const posPanelClassName = "overflow-hidden rounded-panel border border-line bg-surface";

export const posPanelHeaderClassName =
  "flex items-center justify-between gap-2 border-b border-line px-4 py-3.5";

export const posPanelBodyClassName = "p-4";

export const posToolbarButtonClassName =
  "ey-press inline-flex h-10 items-center gap-2 rounded-control border border-line-strong bg-surface px-3.5 text-[0.8125rem] font-semibold text-fg-strong hover:bg-wash";

export const posToolbarButtonAccentClassName =
  "ey-press inline-flex h-10 items-center gap-2 rounded-control border px-3.5 text-[0.8125rem] font-semibold";

export const posStickyAsideClassName =
  "flex w-full flex-col gap-3 xl:sticky xl:top-20 xl:w-[22rem] xl:max-w-[22rem]";

/** Bouton d'action sur la barre encre de la caisse. */
export function posBarButtonClassName(tone: "default" | "warn" | "danger" = "default") {
  const tones = {
    default: "border-nav-line bg-nav-hover text-nav-strong hover:bg-white/12",
    warn: "border-[#fcd34d]/35 bg-[#fcd34d]/12 text-[#fde68a] hover:bg-[#fcd34d]/18",
    danger: "border-[#fca5a5]/35 bg-[#fca5a5]/10 text-[#fecaca] hover:bg-[#fca5a5]/16",
  } as const;
  return `ey-press relative h-11 items-center gap-2 rounded-panel border px-3.5 text-[0.8125rem] font-semibold disabled:opacity-50 ${tones[tone]}`;
}
