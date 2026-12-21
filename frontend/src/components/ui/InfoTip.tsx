import { useId } from "react";
import type { ReactNode } from "react";

/**
 * Petite icône « i » qui affiche une info-bulle au survol ou au focus clavier (un toucher sur mobile
 * donne aussi le focus). Le texte reste lu par les lecteurs d'écran via aria-describedby.
 */
export function InfoTip({ label = "Plus d’informations", children }: { label?: string; children: ReactNode }) {
  const tipId = useId();
  return (
    <span className="group relative inline-flex align-middle">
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
        className="pointer-events-none invisible absolute top-full -left-2 z-30 mt-2 w-max max-w-[min(24rem,80vw)] rounded-control bg-ink px-3 py-2 text-[0.8125rem] leading-relaxed font-normal text-on-ink opacity-0 shadow-float transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 motion-reduce:transition-none"
      >
        {children}
      </span>
    </span>
  );
}
