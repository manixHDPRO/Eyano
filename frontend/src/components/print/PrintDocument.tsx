import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { EYANO_LOGO_ALT, EYANO_LOGO_SRC } from "../../lib/brand";
import { useBranding } from "../../modules/branding/BrandingProvider";
import { usePosThermalPrint } from "../../modules/pos/usePosThermalPrint";

/**
 * Gabarit commun des documents imprimés A4 (rapports, bons, fiches).
 *
 * Le portail est le seul élément visible à l'impression (voir « Documents imprimés » dans index.css) :
 * fond de page répété (filet de marge + image rapports, ou logo), en-tête de lettre sur la première page,
 * en-tête et pied courants dans les marges des pages suivantes, numérotation « Page n / N ».
 */

export const PRINT_DOC_ID = "eyano-print-doc";

type PrintDocumentPortalProps = {
  /** Nom court du document, répété en haut des pages suivantes (ex. « Bon de commande »). */
  documentName: string;
  /** Référence affichée à côté du nom dans l'en-tête courant. */
  reference?: string;
  generatedAt: string;
  orientation?: "portrait" | "landscape";
  onPrinted: () => void;
  children: ReactNode;
};

export function PrintDocumentPortal({
  documentName,
  reference,
  generatedAt,
  orientation = "portrait",
  onPrinted,
  children,
}: PrintDocumentPortalProps) {
  usePosThermalPrint(onPrinted, `${documentName}-${generatedAt}`, PRINT_DOC_ID);
  const { branding } = useBranding();
  const pageName = orientation === "landscape" ? "eyano-doc-wide" : "eyano-doc";
  // Raison sociale toujours définie : un paramétrage incomplet ne doit jamais bloquer une impression.
  const legalName = branding.legalName?.trim() || "Eyano";
  const runningRight = reference ? `${documentName} · ${reference}` : documentName;
  const runningFoot = `${legalName} · document interne · imprimé le ${formatPrintedAt(generatedAt)}`;

  // Textes des marges : seul le contenu varie, la mise en forme est dans index.css.
  // La règle « :first » vient après : la première page porte l'en-tête de lettre, pas l'en-tête courant.
  const pageStyle = `@page ${pageName} {
  @top-left { content: ${cssString(legalName)}; }
  @top-right { content: ${cssString(runningRight)}; }
  @bottom-left { content: ${cssString(runningFoot)}; }
}
@page ${pageName}:first {
  @top-left { content: none; }
  @top-right { content: none; }
}`;

  return createPortal(
    <div id={PRINT_DOC_ID} className="print-doc" data-orientation={orientation} lang="fr">
      <style>{pageStyle}</style>
      <PrintPageBackground />
      <div className="print-doc__body">{children}</div>
    </div>,
    document.body,
  );
}

/** Fond répété sur chaque page : filet de marge et image rapports (à défaut le logo), derrière le texte. */
function PrintPageBackground() {
  const { documentImageSrc, logoSrc } = useBranding();
  const src = documentImageSrc ?? logoSrc ?? EYANO_LOGO_SRC;
  return (
    <div className="print-doc__bg" aria-hidden="true">
      <span className="print-doc__spine" />
      <img src={src} alt="" className="print-doc__wm" decoding="async" />
    </div>
  );
}

type DocLetterheadProps = {
  /** Nature du document, à droite de l'en-tête (ex. « Rapport de caisse »). */
  kind: string;
  reference?: string;
  /** Ligne sous la référence (date d'édition par défaut). */
  dateLabel: string;
};

/** En-tête de lettre : marque et raison sociale à gauche, nature et référence du document à droite. */
export function DocLetterhead({ kind, reference, dateLabel }: DocLetterheadProps) {
  const { branding, documentImageSrc, logoSrc } = useBranding();
  const markSrc = documentImageSrc ?? logoSrc ?? EYANO_LOGO_SRC;
  return (
    <div className="doc-letterhead">
      <div className="doc-letterhead__brand">
        <img src={markSrc} alt={branding.legalName || EYANO_LOGO_ALT} className="doc-letterhead__mark" decoding="async" />
        <div>
          <p className="doc-letterhead__name">{branding.legalName}</p>
          <p className="doc-letterhead__tag">Document interne</p>
        </div>
      </div>
      <div className="doc-letterhead__doc">
        <p className="doc-letterhead__kind">{kind}</p>
        {reference ? <p className="doc-letterhead__ref">{reference}</p> : null}
        <p className="doc-letterhead__date">{dateLabel}</p>
      </div>
    </div>
  );
}

export function DocTitle({ title, lead }: { title: string; lead?: ReactNode }) {
  return (
    <div className="doc-title">
      <h1>{title}</h1>
      {lead ? <p>{lead}</p> : null}
    </div>
  );
}

export type DocFact = { label: string; value: ReactNode; wide?: boolean };

/** Fiche d'identification : libellé discret au-dessus de la valeur. */
export function DocFacts({ items }: { items: DocFact[] }) {
  return (
    <dl className="doc-facts">
      {items.map((item) => (
        <div key={item.label} className={item.wide ? "doc-facts__item doc-facts__item--wide" : "doc-facts__item"}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type DocFigure = {
  label: string;
  value: string;
  hint?: string;
  tone?: "positive" | "negative" | "neutral";
};

/** Chiffres clés : une bande unique séparée par des filets, comme le haut d'une page de registre. */
export function DocFigures({ items }: { items: DocFigure[] }) {
  return (
    <div className="doc-figures" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => (
        <div key={item.label} className="doc-figures__item">
          <p className="doc-figures__label">{item.label}</p>
          <p className={`doc-figures__value doc-tone--${item.tone ?? "neutral"}`}>{item.value}</p>
          {item.hint ? <p className="doc-figures__hint">{item.hint}</p> : null}
        </div>
      ))}
    </div>
  );
}

type DocSectionProps = {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  /** Garde la section entière sur une page (petits blocs). */
  keepTogether?: boolean;
};

export function DocSection({ title, aside, children, keepTogether = false }: DocSectionProps) {
  return (
    <section className={keepTogether ? "doc-section doc-section--keep" : "doc-section"}>
      <div className="doc-section__head">
        <h2>{title}</h2>
        {aside ? <p>{aside}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function DocNote({ children }: { children: ReactNode }) {
  return <p className="doc-note">{children}</p>;
}

export function DocEmpty({ children }: { children: ReactNode }) {
  return <p className="doc-empty">{children}</p>;
}

export type DocSigner = { role: string; name?: string | null };

export function DocSignatures({ signers }: { signers: DocSigner[] }) {
  return (
    <div className="doc-signatures" style={{ gridTemplateColumns: `repeat(${signers.length}, minmax(0, 1fr))` }}>
      {signers.map((signer) => (
        <div key={signer.role} className="doc-signatures__box">
          <p className="doc-signatures__role">{signer.role}</p>
          <p className="doc-signatures__name">{signer.name || "\u00a0"}</p>
          <div className="doc-signatures__line" aria-hidden="true" />
          <p className="doc-signatures__hint">Nom, date et signature</p>
        </div>
      ))}
    </div>
  );
}

export function formatPrintedAt(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${day} à ${time}`;
}

/** Chaîne CSS sûre pour la propriété « content » des marges de page. */
function cssString(value: string): string {
  // « < » échappé aussi : le texte est injecté dans une balise <style>.
  return `"${value.replace(/[\\"]/g, "\\$&").replace(/</g, "\\3c ").replace(/[\r\n]+/g, " ")}"`;
}
