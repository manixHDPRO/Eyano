import { NavLink } from "react-router-dom";
import type { AdminNavItem } from "../../lib/navigation/admin-nav";
import { AdminNavItemIcon } from "./AdminNavIcons";

/**
 * Lien de navigation de la barre latérale.
 * L'élément actif reçoit un fond teinté et un trait orange à gauche (rappel de la virgule du logo).
 */
function navLinkClass(isActive: boolean, nested: boolean) {
  const size = nested ? "h-[2.125rem] px-2.5" : "h-9 gap-2.5 px-2.5";
  return `group relative flex items-center justify-between gap-2 rounded-control ${size} text-sm leading-snug transition-colors ${
    isActive
      ? "bg-nav-active font-semibold text-nav-strong"
      : "font-medium text-nav-fg hover:bg-nav-hover hover:text-nav-strong"
  }`;
}

type AdminNavItemLinkProps = {
  item: AdminNavItem;
  onNavigate?: () => void;
  nested?: boolean;
};

export function AdminNavItemLink({ item, onNavigate, nested = false }: AdminNavItemLinkProps) {
  return (
    <NavLink to={item.to} end={item.end} onClick={onNavigate} className={({ isActive }) => navLinkClass(isActive, nested)}>
      {({ isActive }) => (
        <>
          {isActive ? (
            <span
              className={`absolute top-2 bottom-2 w-[3px] rounded-full bg-signal ${nested ? "-left-[11.5px]" : "left-0"}`}
              aria-hidden
            />
          ) : null}
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            {nested ? null : <AdminNavItemIcon itemId={item.id} active={isActive} />}
            <span className="truncate">{item.label}</span>
          </span>
          {item.palier && !item.implemented ? (
            <span className="shrink-0 rounded-full bg-nav-hover px-1.5 py-0.5 text-[0.6875rem] font-semibold text-nav-muted">
              P{item.palier}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );
}
