/**
 * Styles de champs du design system Eyano.
 * Toutes les variantes partagent la même base (couleurs, bordure, focus, états) ;
 * seules la taille et la densité changent.
 */
const fieldSkin =
  "rounded-control border border-line-strong bg-surface text-fg placeholder:text-fg-subtle outline-none transition-[border-color,box-shadow] hover:border-fg-subtle focus:border-ink focus:ring-3 focus:ring-focus/20 aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/20 disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-70 read-only:bg-sunken";

const fieldBase = `w-full ${fieldSkin}`;

/**
 * Champ sans largeur ni marge, pour les barres d'outils et les cellules de tableau :
 * la largeur est fixée par l'appelant (w-24, flex-1…), sans conflit avec `w-full`.
 */
export const fieldClassName = `h-10 px-3 text-sm ${fieldSkin}`;

/** Variante haute (44 px) pour les saisies tactiles en caisse ou en réception. */
export const touchFieldClassName = `h-11 px-3 text-sm ${fieldSkin}`;

/** Champ standard des formulaires (40 px, 14 px). */
export const inputClassName = `mt-1.5 h-10 px-3 text-sm ${fieldBase}`;

export const textareaClassName = `mt-1.5 min-h-24 resize-y px-3 py-2.5 text-sm leading-relaxed ${fieldBase}`;

/** Champs de fiches admin un peu plus denses (boutiques, etc.). */
export const compactInputClassName = `mt-1 h-9 px-2.5 text-[0.8125rem] ${fieldBase}`;

export const compactTextareaClassName = `mt-1 min-h-[4.5rem] resize-y px-2.5 py-2 text-[0.8125rem] leading-relaxed ${fieldBase}`;

export const labelClassName = "text-[0.8125rem] font-semibold text-fg";

/** Texte d'aide sous un champ. */
export const hintClassName = "mt-1.5 text-xs text-fg-muted";

/** Message d'erreur sous un champ. */
export const errorTextClassName = "mt-1.5 text-xs font-medium text-danger";

/** Champs compacts pour modales (entrepôt, transferts). */
export const modalFieldClassName = `h-9 px-3 text-[0.8125rem] ${fieldBase}`;

/** Filtres de listes (barre d’outils au-dessus des tableaux). */
export const filterInputClassName = `mt-1 h-9 px-2.5 text-[0.8125rem] ${fieldBase}`;

/** Champs barre POS (scan code-barres + recherche catalogue). */
export const posScanInputClassName = `h-11 pl-9 pr-[5.75rem] font-mono text-[0.8125rem] ${fieldBase}`;

export const posSearchInputClassName = `h-11 pl-9 pr-3 text-[0.8125rem] ${fieldBase}`;

export const posInputActionButtonClassName =
  "ey-press absolute right-1.5 top-1/2 -translate-y-1/2 rounded-control bg-ink px-2.5 py-1.5 text-xs font-semibold text-on-ink hover:bg-ink-hover";

/** Select / champs compacts panneau panier POS. */
export const posSidebarFieldClassName = `mt-1 h-9 px-2.5 text-[0.8125rem] ${fieldBase}`;

export const filterLabelClassName = "text-xs font-semibold text-fg-muted";
