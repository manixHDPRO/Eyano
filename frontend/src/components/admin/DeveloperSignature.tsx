/** Signature du développeur, en pied de la barre de menu gauche. */
const DEVELOPER_NAME = "Ir MANIX MAYINDA";
const DEVELOPER_PHONE = "+243 823620874";
const DEVELOPER_EMAIL = "manixmayinda11@gmail.com";

type DeveloperSignatureProps = {
  /** « nav » : couleurs du menu (thèmes) ; « atelier » : menu atelier, toujours foncé. */
  tone?: "nav" | "atelier";
};

export function DeveloperSignature({ tone = "nav" }: DeveloperSignatureProps) {
  const atelier = tone === "atelier";
  return (
    <p
      className={`shrink-0 border-t px-2 pt-3 text-[0.6875rem] leading-relaxed ${
        atelier ? "border-white/15 text-slate-400" : "border-nav-line text-nav-muted"
      }`}
    >
      Développé par{" "}
      <span className={`font-semibold ${atelier ? "text-slate-200" : "text-nav-fg"}`}>{DEVELOPER_NAME}</span>
      <br />
      Nous contacter au{" "}
      <a
        href={`tel:${DEVELOPER_PHONE.replace(/\s/g, "")}`}
        className={`font-medium tabular-nums underline-offset-2 hover:underline ${
          atelier ? "text-slate-300 hover:text-white" : "text-nav-fg hover:text-nav-strong"
        }`}
      >
        {DEVELOPER_PHONE}
      </a>
      <br />
      <a
        href={`mailto:${DEVELOPER_EMAIL}`}
        className={`font-medium break-all underline-offset-2 hover:underline ${
          atelier ? "text-slate-300 hover:text-white" : "text-nav-fg hover:text-nav-strong"
        }`}
      >
        {DEVELOPER_EMAIL}
      </a>
    </p>
  );
}
