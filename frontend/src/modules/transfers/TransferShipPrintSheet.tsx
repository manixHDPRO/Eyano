import {
  DocFacts,
  DocLetterhead,
  DocNote,
  DocSignatures,
  DocTitle,
  formatPrintedAt,
} from "../../components/print/PrintDocument";
import type { TransferShipPrintPayload } from "./transfer-ship-print-data";
import { personName } from "./transfer-status";

type TransferShipPrintSheetProps = {
  payload: TransferShipPrintPayload;
};

export function TransferShipPrintSheet({ payload }: TransferShipPrintSheetProps) {
  const { detail } = payload;
  const printedAt = formatPrintedAt(payload.generatedAt);
  const shippedAt = formatPrintedAt(detail.shippedAt ?? payload.generatedAt);
  const shippedBy = personName(detail.shippedBy);

  return (
    <>
      <DocLetterhead kind="Fiche de transfert" reference={detail.reference} dateLabel={`Édité le ${printedAt}`} />
      <DocTitle
        title="Fiche de transfert"
        lead="Document d'accompagnement de la marchandise. À contrôler et signer à la réception."
      />

      <div className="doc-route">
        <div className="doc-route__stop">
          <p className="doc-route__label">Expédié depuis l&apos;entrepôt</p>
          <p className="doc-route__name">{detail.warehouse.name}</p>
          <p className="doc-route__code">{detail.warehouse.code}</p>
        </div>
        <div className="doc-route__arrow" aria-hidden="true">
          →
        </div>
        <div className="doc-route__stop">
          <p className="doc-route__label">À destination de la boutique</p>
          <p className="doc-route__name">{detail.store.name}</p>
          <p className="doc-route__code">{detail.store.code}</p>
        </div>
      </div>

      <DocFacts
        items={[
          { label: "Expédié le", value: shippedAt },
          { label: "Expédié par", value: shippedBy || "—" },
          {
            label: "Contenu",
            value: `${detail.lineCount} ligne${detail.lineCount > 1 ? "s" : ""}, ${detail.totalShipped.toLocaleString("fr-FR")} pièce${detail.totalShipped > 1 ? "s" : ""}`,
          },
        ]}
      />

      {detail.note ? (
        <DocNote>
          <strong>Note : </strong>
          {detail.note}
        </DocNote>
      ) : null}

      <table className="doc-table">
        <colgroup>
          <col style={{ width: "7%" }} />
          <col style={{ width: "22%" }} />
          <col />
          <col style={{ width: "15%" }} />
          <col style={{ width: "15%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="doc-center">
              N°
            </th>
            <th scope="col">Référence</th>
            <th scope="col">Désignation</th>
            <th scope="col" className="doc-num">
              Qté expédiée
            </th>
            <th scope="col" className="doc-num">
              Qté reçue
            </th>
          </tr>
        </thead>
        <tbody>
          {detail.items.map((line, index) => (
            <tr key={line.id}>
              <td className="doc-center doc-muted">{index + 1}</td>
              <td className="doc-ref">{line.productReference}</td>
              <td className="doc-strong">{line.productName}</td>
              <td className="doc-num doc-strong">{line.quantityShipped.toLocaleString("fr-FR")}</td>
              {/* Laissée vide : complétée à la main au contrôle de réception. */}
              <td />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3} className="doc-total-label">
              Total expédié
            </td>
            <td className="doc-num">{detail.totalShipped.toLocaleString("fr-FR")}</td>
            <td />
          </tr>
        </tfoot>
      </table>

      <DocSignatures
        signers={[
          { role: "Caissière" },
          { role: "Témoin" },
          { role: "Expéditeur", name: shippedBy },
        ]}
      />
    </>
  );
}
