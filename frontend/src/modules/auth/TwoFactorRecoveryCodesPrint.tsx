import {
  DocFacts,
  DocLetterhead,
  DocNote,
  DocSection,
  DocTitle,
  PrintDocumentPortal,
  formatPrintedAt,
} from "../../components/print/PrintDocument";

export type RecoveryCodesPrintPayload = {
  codes: string[];
  holderName: string;
  holderEmail: string;
  generatedAt: string;
};

/** Codes de secours de la double authentification, au format des documents Eyano (logo, filigrane). */
export function TwoFactorRecoveryCodesPrint({
  payload,
  onPrinted,
}: {
  payload: RecoveryCodesPrintPayload;
  onPrinted: () => void;
}) {
  const printedAt = formatPrintedAt(payload.generatedAt);
  // Deux colonnes : 1 à n/2 à gauche, la suite à droite (ordre de lecture naturel sur papier).
  const half = Math.ceil(payload.codes.length / 2);
  const rows = Array.from({ length: half }, (_, index) => ({
    left: { n: index + 1, code: payload.codes[index] },
    right: payload.codes[index + half] ? { n: index + half + 1, code: payload.codes[index + half] } : null,
  }));

  return (
    <PrintDocumentPortal documentName="Codes de secours" generatedAt={payload.generatedAt} onPrinted={onPrinted}>
      <DocLetterhead kind="Document confidentiel" dateLabel={`Édité le ${printedAt}`} />
      <DocTitle
        title="Codes de secours"
        lead="Double authentification : chaque code remplace une seule fois le code de l’application d’authentification, si vous perdez votre téléphone."
      />
      <DocFacts
        items={[
          { label: "Titulaire du compte", value: payload.holderName },
          { label: "Adresse e-mail", value: payload.holderEmail, wide: true },
          { label: "Codes", value: `${payload.codes.length} codes à usage unique` },
        ]}
      />
      <DocSection title="Vos codes" keepTogether>
        <table className="doc-table doc-codes">
          <colgroup>
            <col style={{ width: "8%" }} />
            <col style={{ width: "42%" }} />
            <col style={{ width: "8%" }} />
            <col style={{ width: "42%" }} />
          </colgroup>
          <tbody>
            {rows.map((row) => (
              <tr key={row.left.n}>
                <td className="doc-muted doc-num">{row.left.n}.</td>
                <td className="doc-ref doc-codes__value">{row.left.code}</td>
                <td className="doc-muted doc-num">{row.right ? `${row.right.n}.` : ""}</td>
                <td className="doc-ref doc-codes__value">{row.right?.code ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DocSection>
      <DocNote>
        Rangez ce document en lieu sûr, hors du téléphone, et ne le photographiez pas. Barrez chaque code après usage. Si
        vous générez de nouveaux codes, les anciens cessent de fonctionner : détruisez alors cette feuille.
      </DocNote>
    </PrintDocumentPortal>
  );
}
