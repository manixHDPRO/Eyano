import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import type { AdminNavGroup } from "../../lib/navigation/admin-nav";
import { renderNavIcon } from "./AdminNavIcons";

type PaletteItem = {
  id: string;
  label: string;
  section: string;
  to: string;
  description?: string;
  haystack: string;
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Recherche rapide des écrans (Ctrl+K / ⌘K).
 * Ne propose que les pages déjà autorisées par la navigation de l'utilisateur.
 */
export function CommandPalette({ groups }: { groups: AdminNavGroup[] }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ey-press group hidden h-10 w-full max-w-sm items-center gap-2.5 rounded-control border border-line bg-sunken px-3 text-left text-sm text-fg-muted hover:border-line-strong hover:bg-surface md:flex"
        aria-label="Rechercher une page"
      >
        <SearchIcon />
        <span className="flex-1 truncate">Rechercher une page…</span>
        <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-sans text-[0.6875rem] font-semibold text-fg-muted">
          {isMac ? "⌘" : "Ctrl"} K
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="grid size-10 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong md:hidden"
        aria-label="Rechercher une page"
      >
        <SearchIcon />
      </button>
      {open ? <PaletteDialog groups={groups} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PaletteDialog({ groups, onClose }: { groups: AdminNavGroup[]; onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const items = useMemo<PaletteItem[]>(
    () =>
      groups.flatMap((group) =>
        group.items.map((item) => ({
          id: item.id,
          label: item.label,
          section: group.label,
          to: item.to,
          description: item.description,
          haystack: normalize(`${item.label} ${group.label} ${item.description ?? ""}`),
        })),
      ),
    [groups],
  );

  const results = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    if (terms.length === 0) {
      return items;
    }
    return items.filter((item) => terms.every((term) => item.haystack.includes(term)));
  }, [items, query]);

  const safeCursor = Math.min(cursor, Math.max(0, results.length - 1));

  useEffect(() => {
    inputRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${safeCursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [safeCursor]);

  function go(item: PaletteItem | undefined) {
    if (!item) {
      return;
    }
    onClose();
    navigate(item.to);
  }

  function onKeyDown(event: ReactKeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((value) => Math.min(value + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((value) => Math.max(value - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[safeCursor]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  }

  return createPortal(
    <div className="eyano-dialog-backdrop fixed inset-0 z-[90] flex items-start justify-center bg-slate-950/45 px-4 pt-[12vh]">
      <button type="button" tabIndex={-1} aria-label="Fermer" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rechercher une page"
        className="eyano-dialog-panel relative w-full max-w-xl overflow-hidden rounded-dialog border border-line bg-surface shadow-float"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <SearchIcon className="size-5 text-fg-subtle" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
            }}
            placeholder="Aller à… (produits, transferts, dépenses)"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[safeCursor] ? `${listId}-${results[safeCursor].id}` : undefined}
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-fg-strong outline-none placeholder:text-fg-subtle"
          />
          <kbd className="rounded border border-line px-1.5 py-0.5 text-[0.6875rem] font-semibold text-fg-muted">Échap</kbd>
        </div>
        <ul ref={listRef} id={listId} role="listbox" className="max-h-[min(26rem,60vh)] overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-10 text-center text-sm text-fg-muted">Aucune page ne correspond à « {query} ».</li>
          ) : (
            results.map((item, index) => {
              const active = index === safeCursor;
              return (
                <li
                  key={item.id}
                  id={`${listId}-${item.id}`}
                  role="option"
                  aria-selected={active}
                  data-index={index}
                  onMouseMove={() => setCursor(index)}
                  onClick={() => go(item)}
                  className={`flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 ${
                    active ? "bg-selected" : ""
                  }`}
                >
                  <span
                    className={`grid size-8 shrink-0 place-items-center rounded-control ${
                      active ? "bg-ink text-on-ink" : "bg-sunken text-fg-muted"
                    }`}
                  >
                    {renderNavIcon(item.id)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg-strong">{item.label}</span>
                    {item.description ? (
                      <span className="block truncate text-xs text-fg-muted">{item.description}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-xs text-fg-subtle">{item.section}</span>
                </li>
              );
            })
          )}
        </ul>
        <div className="flex items-center gap-4 border-t border-line bg-sunken px-4 py-2 text-[0.6875rem] text-fg-muted">
          <span>
            <kbd className="font-semibold">↑ ↓</kbd> pour naviguer
          </span>
          <span>
            <kbd className="font-semibold">Entrée</kbd> pour ouvrir
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SearchIcon({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
