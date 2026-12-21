/**
 * Montants en toutes lettres (français), pour les procès-verbaux et pièces à signer.
 * Règles usuelles : « vingt et un », « quatre-vingts », « deux cents », « mille » invariable.
 */

const UNITS = [
  "zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf",
  "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf",
];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];

function below100(n: number): string {
  if (n < 20) return UNITS[n];
  if (n < 70) {
    const ten = Math.floor(n / 10);
    const unit = n % 10;
    if (unit === 0) return TENS[ten];
    return unit === 1 ? `${TENS[ten]} et un` : `${TENS[ten]}-${UNITS[unit]}`;
  }
  if (n < 80) {
    // 70 à 79 : soixante-dix, soixante et onze, soixante-douze…
    return n === 71 ? "soixante et onze" : `soixante-${UNITS[n - 60]}`;
  }
  // 80 à 99 : quatre-vingts, quatre-vingt-un, quatre-vingt-dix…
  const rest = n - 80;
  return rest === 0 ? "quatre-vingts" : `quatre-vingt-${UNITS[rest]}`;
}

function below1000(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return below100(rest);
  const head = hundreds === 1 ? "cent" : `${UNITS[hundreds]} cent${rest === 0 ? "s" : ""}`;
  return rest === 0 ? head : `${head} ${below100(rest)}`;
}

/** Entier positif en lettres (jusqu'aux milliards). */
export function integerToFrenchWords(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return "zéro";

  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;

  if (billions) parts.push(`${integerToFrenchWords(billions)} milliard${billions > 1 ? "s" : ""}`);
  if (millions) parts.push(`${below1000(millions)} million${millions > 1 ? "s" : ""}`);
  if (thousands) {
    // « cent » et « vingt » ne prennent pas de « s » devant « mille » : deux cent mille, quatre-vingt mille.
    const words = thousands === 1 ? "mille" : `${below1000(thousands).replace(/(cent|vingt)s$/, "$1")} mille`;
    parts.push(words);
  }
  if (rest) parts.push(below1000(rest));
  return parts.join(" ");
}

/** « mille deux cent cinquante dollars américains et cinquante cents ». */
export function usdInWords(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100);
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  const main = `${integerToFrenchWords(dollars)} dollar${dollars > 1 ? "s" : ""} américain${dollars > 1 ? "s" : ""}`;
  return remainder ? `${main} et ${integerToFrenchWords(remainder)} cent${remainder > 1 ? "s" : ""}` : main;
}

/** « trois cent quatre-vingt-cinq mille francs congolais ». */
export function cdfInWords(amount: number): string {
  const francs = Math.round(Math.abs(amount));
  return `${integerToFrenchWords(francs)} franc${francs > 1 ? "s" : ""} congolais`;
}
