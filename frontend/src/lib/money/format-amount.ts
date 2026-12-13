/** Montants sans symbole, pour un affichage où la devise est posée à part (ex. « 48 920,50 USD »). */
const usdNumber = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cdfNumber = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export function formatUsdAmount(value: number): string {
  return usdNumber.format(Number.isFinite(value) ? value : 0);
}

export function formatCdfAmount(value: number): string {
  return cdfNumber.format(Number.isFinite(value) ? Math.round(value) : 0);
}
