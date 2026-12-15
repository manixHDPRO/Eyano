import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { buttonClassName, type ButtonVariant } from "./button-styles";

export type MenuItem = {
  label: string;
  /** Texte secondaire (format, portée…). */
  hint?: string;
  onSelect: () => void;
  disabled?: boolean;
  busy?: boolean;
};

export type MenuSection = { title?: string; items: MenuItem[] };

/**
 * Menu déroulant d'actions (exports, actions secondaires).
 * Se ferme au clic extérieur, avec Échap ou après un choix.
 */
export function Menu({
  label,
  sections,
  variant = "secondary",
  icon,
  align = "end",
}: {
  label: string;
  sections: MenuSection[];
  variant?: ButtonVariant;
  icon?: ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const anyBusy = sections.some((section) => section.items.some((item) => item.busy));

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={buttonClassName({ variant })}
      >
        {icon}
        {anyBusy ? "Préparation…" : label}
        <svg
          className={`size-3.5 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          className={`eyano-dialog-panel absolute z-50 mt-2 w-64 overflow-hidden rounded-panel border border-line bg-surface p-1.5 shadow-float ${
            align === "end" ? "right-0" : "left-0"
          }`}
        >
          {sections.map((section, index) => (
            <div key={section.title ?? index} className={index > 0 ? "mt-1.5 border-t border-line pt-1.5" : ""}>
              {section.title ? (
                <p className="px-2.5 pt-1 pb-1.5 text-xs font-semibold text-fg-muted">{section.title}</p>
              ) : null}
              {section.items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled || item.busy}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-control px-2.5 py-2 text-left text-sm text-fg hover:bg-wash disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="font-medium">{item.busy ? `${item.label}…` : item.label}</span>
                  {item.hint ? <span className="text-xs text-fg-muted">{item.hint}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
