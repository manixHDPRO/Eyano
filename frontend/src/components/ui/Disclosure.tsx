import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Zone dépliable animée (hauteur + fondu). Le contenu reste monté pendant la fermeture pour que l'animation se joue.
 * `onOpened` est appelé une fois l'ouverture terminée, par exemple pour amener le contenu à l'écran.
 */
export function Disclosure({
  open,
  onOpened,
  className = "",
  children,
}: {
  open: boolean;
  onOpened?: () => void;
  className?: string;
  children: ReactNode;
}) {
  // Premier rendu fermé, puis ouverture à l'image suivante : sans cela le navigateur n'a pas d'état de départ à animer.
  const [shown, setShown] = useState(false);
  const openedRef = useRef(onOpened);
  useEffect(() => {
    openedRef.current = onOpened;
  }, [onOpened]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(open));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!shown) return;
    // Sans animation (préférence système), aucun transitionend n'arrive : on prévient tout de suite.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) openedRef.current?.();
  }, [shown]);

  return (
    <div
      className={`ey-disclosure ${className}`}
      data-open={shown}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === "grid-template-rows" && shown) openedRef.current?.();
      }}
    >
      <div className="ey-disclosure-inner" inert={!shown || undefined}>
        <div className="ey-disclosure-content">{children}</div>
      </div>
    </div>
  );
}
