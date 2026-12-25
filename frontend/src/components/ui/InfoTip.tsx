import { useId, useState } from "react";
import type { ReactNode } from "react";

/**
 * Petite icône « i » qui affiche une info-bulle au survol ou au focus clavier (un toucher sur mobile
 * donne aussi le focus). Le texte reste lu par les lecteurs d'écran via aria-describedby.
 */
export function InfoTip({ label = "Plus d’informations", children }: { label?: string; children: ReactNode }) {
  const tipId = useId();
  // Près du bord droit de l'écran (téléphone), la bulle s'ouvre vers la gauche pour rester visible.
  const [alignEnd, setAlignEnd] = useState(false);
  const place = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setAlignEnd(rect.left > window.innerWidth / 2);
  };
  return (
    <span
      className="group relative inline-flex align-middle"
      onPointerEnter={(event) => place(event.currentTarget)}
      onFocus={(event) => place(event.currentTarget)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={tipId}
        className="grid size-6 place-items-center rounded-full text-fg-subtle outline-none hover:bg-wash hover:text-fg-strong focus-visible:ring-2 focus-visible:ring-focus"
      >
        <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden>
          <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v3.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="8" cy="5" r="0.85" fill="currentColor" />
        </svg>
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`pointer-events-none absolute top-full z-30 mt-2 hidden w-max max-w-[min(24rem,calc(100vw-2rem))] rounded-control bg-ink px-3 py-2 text-[0.8125rem] leading-relaxed font-normal text-on-ink shadow-float group-hover:block group-focus-within:block ${
          alignEnd ? "-right-2" : "-left-2"
        }`}
      >
        {children}
      </span>
    </span>
  );
}
