import { Link } from "react-router-dom";
import { AdminNavItemIcon } from "../../components/admin/AdminNavIcons";
import { hasPermission } from "../../lib/auth/permissions";
import type { AuthUser } from "../../lib/api/types";
import { REPORT_CATALOG, REPORT_CATEGORY_LABELS, type ReportCatalogEntry } from "./reports-catalog";

type ReportsCatalogSectionProps = {
  user: AuthUser;
};

export function ReportsCatalogSection({ user }: ReportsCatalogSectionProps) {
  const entries = REPORT_CATALOG.filter((entry) =>
    entry.permissions.some((code) => hasPermission(user, code)),
  );

  if (entries.length === 0) {
    return null;
  }

  const groups = groupByCategory(entries);

  return (
    <section className="space-y-6 print:hidden">
      <div>
        <h2 className="text-base font-semibold text-fg-strong">Accès aux journaux détaillés</h2>
        <p className="mt-0.5 max-w-2xl text-sm text-fg-muted">
          Chaque rapport métier reste disponible en lecture détaillée ; cette page regroupe les synthèses et les exports.
        </p>
      </div>
      <div className="space-y-8">
        {groups.map(([category, items]) => (
          <div key={category}>
            <p className="text-xs font-medium text-fg-muted">
              {REPORT_CATEGORY_LABELS[category]}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((entry) => (
                <Link
                  key={entry.id}
                  to={entry.to}
                  className="group flex gap-3 rounded-panel border border-line bg-surface p-4 transition hover:border-line-strong hover:shadow-float"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-sunken text-fg group-hover:bg-ink group-hover:text-white">
                    <AdminNavItemIcon itemId={entry.navIconId ?? entry.id} active={false} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg-strong">{entry.title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-fg-muted">{entry.description}</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function groupByCategory(entries: ReportCatalogEntry[]): Array<[ReportCatalogEntry["category"], ReportCatalogEntry[]]> {
  const order: ReportCatalogEntry["category"][] = ["commercial", "stock", "controle"];
  const map = new Map<ReportCatalogEntry["category"], ReportCatalogEntry[]>();
  for (const entry of entries) {
    const list = map.get(entry.category) ?? [];
    list.push(entry);
    map.set(entry.category, list);
  }
  return order.filter((key) => map.has(key)).map((key) => [key, map.get(key)!]);
}