import type { PosCatalogItem } from "../../lib/api/types";
import { formatUsd } from "../catalog/money";
import { ProductPhoto } from "../catalog/ProductPhoto";
import { ALL_FAMILIES, PROMO_FAMILY, type PosFamily } from "./pos-catalog-filters";

/** Teintes douces attribuées aux familles, pour distinguer les vignettes sans photo. */
const FAMILY_TINTS = [
  "bg-[linear-gradient(140deg,#f6ede4,#ecdccb)] text-[#7a5134]",
  "bg-[linear-gradient(140deg,#efe9f4,#ddd2ea)] text-[#5b3f7a]",
  "bg-[linear-gradient(140deg,#e8f1ec,#d3e6db)] text-[#2f6047]",
  "bg-[linear-gradient(140deg,#eaeef7,#d8e0f0)] text-[#24407e]",
  "bg-[linear-gradient(140deg,#fbefe2,#f3dcc2)] text-[#8a4b12]",
] as const;

function familyTint(familyId: string | undefined): string {
  if (!familyId) {
    return FAMILY_TINTS[3];
  }
  let hash = 0;
  for (const char of familyId) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return FAMILY_TINTS[hash % FAMILY_TINTS.length]!;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase();
}

/** Colonne des familles de produits : un geste pour filtrer le catalogue. */
export function PosCategoryRail({
  families,
  total,
  promoCount,
  selected,
  onSelect,
}: {
  families: PosFamily[];
  total: number;
  promoCount: number;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const item = (active: boolean) =>
    `ey-press flex w-full flex-col items-center gap-1 rounded-panel px-1 py-2.5 text-center text-xs font-semibold transition-colors ${
      active ? "bg-ink text-on-ink" : "text-fg-muted hover:bg-wash hover:text-fg-strong"
    }`;
  return (
    <nav aria-label="Familles de produits" className="flex h-full flex-col gap-1 overflow-y-auto border-r border-line bg-surface px-2 py-3">
      <button type="button" className={item(selected === ALL_FAMILIES)} aria-pressed={selected === ALL_FAMILIES} onClick={() => onSelect(ALL_FAMILIES)}>
        <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
        Tout
        <span className="text-[0.6875rem] font-medium opacity-70 tabular-nums">{total}</span>
      </button>
      {families.map((family) => {
        const active = selected === family.id;
        return (
          <button key={family.id} type="button" className={item(active)} aria-pressed={active} onClick={() => onSelect(family.id)} title={family.name}>
            <span
              className={`grid size-8 place-items-center rounded-control text-[0.75rem] font-bold ${
                active ? "bg-white/15" : familyTint(family.id)
              }`}
              aria-hidden
            >
              {initials(family.name)}
            </span>
            <span className="line-clamp-2 w-full hyphens-auto [overflow-wrap:break-word]" lang="fr">
              {family.name}
            </span>
            <span className="text-[0.6875rem] font-medium opacity-70 tabular-nums">{family.count}</span>
          </button>
        );
      })}
      {promoCount > 0 ? (
        <button
          type="button"
          className={`${item(selected === PROMO_FAMILY)} mt-auto ${selected === PROMO_FAMILY ? "" : "text-success!"}`}
          aria-pressed={selected === PROMO_FAMILY}
          onClick={() => onSelect(PROMO_FAMILY)}
        >
          <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M20 12l-8 8-9-9V3h8z" />
            <circle cx="7.5" cy="7.5" r="1.3" />
          </svg>
          Promos
          <span className="text-[0.6875rem] font-medium opacity-70 tabular-nums">{promoCount}</span>
        </button>
      ) : null}
    </nav>
  );
}

/** Carte produit tactile : prix lisible, stock, remise et quantité déjà au ticket. */
export function PosProductTile({
  product,
  inCart,
  onAdd,
}: {
  product: PosCatalogItem;
  inCart: number;
  onAdd: () => void;
}) {
  const blocked = !product.isAuthorized || product.stock <= 0;
  const lowStock = !blocked && product.stock <= 5;
  const discounted = product.discountPercent > 0 && product.isAuthorized;
  return (
    <button
      type="button"
      onClick={onAdd}
      aria-label={`Ajouter ${product.name}${inCart ? `, ${inCart} déjà au ticket` : ""}`}
      className={`ey-press group relative flex h-full flex-col overflow-hidden rounded-[12px] border bg-surface text-left transition-[border-color,box-shadow] ${
        inCart > 0 ? "border-ink shadow-[0_0_0_1px_var(--ey-ink)]" : "border-line hover:border-ink"
      }`}
    >
      {/* Photo entière dans un cadre carré (format des photos produit) : rien ne la recadre ni ne la recouvre, hors remise et quantité au ticket. */}
      <div
        className={`relative aspect-square w-full shrink-0 overflow-hidden ${product.photoUrl ? "bg-sunken" : familyTint(product.category?.familyId)} ${
          blocked ? "opacity-70" : ""
        }`}
      >
        {product.photoUrl ? (
          <ProductPhoto url={product.photoUrl} name={product.name} fit="contain" className={blocked ? "grayscale-[0.85]" : ""} />
        ) : (
          <span className="grid size-full place-items-center font-wide text-xl font-bold opacity-55" aria-hidden>
            {initials(product.category?.familyName ?? product.name)}
          </span>
        )}
        {discounted ? (
          <span className="absolute top-2 left-2 rounded-full bg-[#fff] px-2 py-0.5 text-[0.6875rem] font-bold text-[#1e6b44] shadow-raised">
            −{product.discountPercent} %
          </span>
        ) : null}
        {inCart > 0 ? (
          <span className="absolute top-2 right-2 grid h-7 min-w-7 place-items-center rounded-full bg-ink px-2 text-[0.8125rem] font-bold text-on-ink tabular-nums">
            {inCart}
          </span>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-2.5 pt-2 pb-2.5">
        <p className={`line-clamp-2 min-h-[2.6em] text-[0.8125rem] leading-[1.3] font-semibold ${blocked ? "text-fg-muted" : "text-fg-strong"}`}>
          {product.name}
        </p>
        <PosTileStock product={product} lowStock={lowStock} />
        {/* Le prix n'est jamais tronqué : sur une carte étroite, l'ancien prix barré passe au-dessus. */}
        <p className={`mt-auto flex flex-wrap items-baseline gap-x-1.5 leading-tight ${blocked ? "opacity-60" : ""}`}>
          {discounted ? (
            <span className="text-[0.6875rem] text-fg-subtle line-through tabular-nums">{formatUsd(product.officialPrice)}</span>
          ) : null}
          <span className="text-[0.9375rem] font-bold whitespace-nowrap text-fg-strong tabular-nums">
            {product.isAuthorized ? formatUsd(product.finalPrice) : "Non autorisé"}
          </span>
        </p>
      </div>
    </button>
  );
}

/** Ligne de stock de la carte : point de couleur + libellé, sous le nom. */
function PosTileStock({ product, lowStock }: { product: PosCatalogItem; lowStock: boolean }) {
  const [dot, tone, label] = !product.isAuthorized
    ? ["bg-danger", "text-danger", "Bloqué"]
    : product.stock <= 0
      ? ["bg-danger", "text-danger", "Rupture"]
      : lowStock
        ? ["bg-warn", "text-warn", `${product.stock} en stock`]
        : ["bg-success", "text-fg-muted", `${product.stock} en stock`];
  return (
    <p className={`flex items-center gap-1.5 text-[0.71875rem] leading-tight font-semibold tabular-nums ${tone}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />
      <span className="truncate">{label}</span>
    </p>
  );
}

/** Ligne produit (vue liste), pour les catalogues très longs. */
export function PosProductListRow({ product, inCart, onAdd }: { product: PosCatalogItem; inCart: number; onAdd: () => void }) {
  const blocked = !product.isAuthorized || product.stock <= 0;
  return (
    <button
      type="button"
      onClick={onAdd}
      className={`ey-press flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-b-0 hover:bg-wash ${
        blocked ? "opacity-60" : ""
      } ${inCart > 0 ? "bg-selected" : ""}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fg-strong">{product.name}</span>
        <span className="block truncate font-mono text-[0.6875rem] text-fg-muted">
          {product.reference}
          {product.barcode ? `  ${product.barcode}` : ""}
        </span>
      </span>
      {inCart > 0 ? (
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-xs font-bold text-on-ink tabular-nums">{inCart}</span>
      ) : null}
      <span className="w-24 text-right text-xs tabular-nums">
        {!product.isAuthorized ? (
          <span className="font-semibold text-danger">Bloqué</span>
        ) : product.stock <= 0 ? (
          <span className="font-semibold text-danger">Rupture</span>
        ) : (
          <span className={product.stock <= 5 ? "font-semibold text-warn" : "text-fg-muted"}>{product.stock} en stock</span>
        )}
      </span>
      <span className="w-24 text-right text-sm font-bold text-fg-strong tabular-nums">
        {product.isAuthorized ? formatUsd(product.finalPrice) : "-"}
      </span>
    </button>
  );
}
