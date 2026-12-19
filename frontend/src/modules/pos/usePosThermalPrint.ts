import { useEffect, useRef } from "react";

/** Attente maximale des images (logo, filigrane) avant d'imprimer quand même. */
const IMAGE_WAIT_MS = 5000;

/**
 * Lance window.print() une seule fois après montage du portail d'impression, puis signale la fin
 * (événement afterprint, ou délai de secours).
 *
 * - L'impression attend que toutes les images du portail (`rootId`) soient chargées et décodées :
 *   sinon le navigateur fige la page avant l'arrivée du logo et du filigrane, qui manquent alors.
 * - `onPrinted` est lu via une référence : un nouvel affichage de la page parente (nouvelle fonction
 *   à chaque rendu) ne relance pas l'impression.
 */
export function usePosThermalPrint(onPrinted: () => void, resetKey: string, rootId?: string) {
  const onPrintedRef = useRef(onPrinted);
  useEffect(() => {
    onPrintedRef.current = onPrinted;
  }, [onPrinted]);

  useEffect(() => {
    let cancelled = false;
    let finished = false;
    let fallback: number | undefined;

    const finish = () => {
      if (finished) {
        return;
      }
      finished = true;
      onPrintedRef.current();
    };

    const onAfterPrint = () => finish();
    window.addEventListener("afterprint", onAfterPrint);

    const kickoff = window.setTimeout(() => {
      void waitForImages(rootId).then(() => {
        if (cancelled) {
          return;
        }
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (cancelled) {
              return;
            }
            window.print();
            // Navigateurs sans « afterprint » : on referme peu après la fin de l'impression.
            fallback = window.setTimeout(finish, 1500);
          });
        });
      });
    }, 50);

    return () => {
      cancelled = true;
      window.clearTimeout(kickoff);
      if (fallback !== undefined) {
        window.clearTimeout(fallback);
      }
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [resetKey, rootId]);
}

/** Attend le chargement et le décodage des images du portail ; une image en erreur ne bloque pas. */
function waitForImages(rootId: string | undefined): Promise<void> {
  const root = rootId ? document.getElementById(rootId) : null;
  const images = Array.from((root ?? document).querySelectorAll("img"));
  if (images.length === 0) {
    return Promise.resolve();
  }
  const loaded = Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(() => undefined);
  const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, IMAGE_WAIT_MS));
  return Promise.race([loaded, timeout]);
}
