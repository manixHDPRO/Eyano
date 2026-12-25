import { useEffect } from "react";

/**
 * Sur téléphone, les tableaux `.ey-table` s'affichent en fiches (voir index.css) :
 * chaque cellule montre le titre de sa colonne. Ce composant, monté une seule fois,
 * recopie ces titres dans l'attribut `data-label` des cellules, pour tous les écrans,
 * sans que chaque page ait à le faire.
 *
 * Une colonne dont l'en-tête porte `data-label=""` (actions, cases à cocher) reste sans titre.
 */
export function ResponsiveTables() {
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (frame) {
        return;
      }
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        document.querySelectorAll<HTMLTableElement>("table.ey-table").forEach(labelTable);
      });
    };

    schedule();
    // Seuls les ajouts de nœuds sont observés : poser les attributs ne relance pas l'observateur.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, []);

  return null;
}

function headerLabels(table: HTMLTableElement): string[] {
  const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!headRow) {
    return [];
  }
  const labels: string[] = [];
  for (const th of Array.from(headRow.cells)) {
    const explicit = th.getAttribute("data-label");
    const text = (explicit ?? th.textContent ?? "").replace(/\s+/g, " ").trim();
    for (let index = 0; index < Math.max(1, th.colSpan); index += 1) {
      labels.push(text);
    }
  }
  return labels;
}

function labelTable(table: HTMLTableElement): void {
  const labels = headerLabels(table);
  if (labels.length === 0) {
    return;
  }
  const sections = [...Array.from(table.tBodies), ...(table.tFoot ? [table.tFoot] : [])];
  for (const section of sections) {
    for (const row of Array.from(section.rows)) {
      let column = 0;
      for (const cell of Array.from(row.cells)) {
        const span = Math.max(1, cell.colSpan);
        // Ligne pleine largeur (message vide, chargement) ou cellule regroupée : pas de titre.
        const label = span === 1 && row.cells.length > 1 ? labels[column] ?? "" : "";
        if (label) {
          if (cell.getAttribute("data-label") !== label) {
            cell.setAttribute("data-label", label);
          }
        } else if (cell.hasAttribute("data-label")) {
          cell.removeAttribute("data-label");
        }
        column += span;
      }
    }
  }
}
