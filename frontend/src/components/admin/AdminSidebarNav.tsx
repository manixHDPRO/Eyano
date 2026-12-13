import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import type { AdminNavGroup } from "../../lib/navigation/admin-nav";
import {
  findOpenGroupIdForPath,
  isItemActive,
  loadOpenGroupId,
  saveOpenGroupId,
} from "../../lib/navigation/admin-nav-accordion";
import { AdminNavGroupIcon } from "./AdminNavIcons";
import { AdminNavItemLink } from "./AdminNavItemLink";

type AdminSidebarNavProps = {
  groups: AdminNavGroup[];
  onNavigate?: () => void;
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`size-3.5 shrink-0 text-nav-muted transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-90" : "rotate-0"}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const nestedListClass = "ml-[1.1875rem] flex flex-col gap-px border-l border-nav-line py-0.5 pl-2.5";

function CollapsibleNavGroup({
  group,
  expanded,
  onToggle,
  onNavigate,
  pathname,
}: {
  group: AdminNavGroup;
  expanded: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
  pathname: string;
}) {
  const activeInGroup = group.items.some((item) => isItemActive(item, pathname));

  if (group.items.length === 1) {
    if (group.id === "overview" || group.id === "system" || group.id === "reports-exports") {
      return <AdminNavItemLink item={group.items[0]!} onNavigate={onNavigate} />;
    }
    return (
      <div>
        <p className="flex h-9 items-center gap-2.5 px-2.5 text-sm font-medium text-nav-fg">
          <AdminNavGroupIcon groupId={group.id} active={activeInGroup} />
          <span className="truncate">{group.label}</span>
        </p>
        <div className={nestedListClass}>
          <AdminNavItemLink item={group.items[0]!} onNavigate={onNavigate} nested />
        </div>
      </div>
    );
  }

  const panelId = `nav-group-${group.id}`;

  return (
    <section>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className={`flex h-9 w-full items-center justify-between gap-2 rounded-control px-2.5 text-left text-sm transition-colors ${
          activeInGroup || expanded
            ? "font-semibold text-nav-strong hover:bg-nav-hover"
            : "font-medium text-nav-fg hover:bg-nav-hover hover:text-nav-strong"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <AdminNavGroupIcon groupId={group.id} active={activeInGroup || expanded} />
          <span className="truncate">{group.label}</span>
        </span>
        {activeInGroup && !expanded ? <span className="size-1.5 shrink-0 rounded-full bg-signal" aria-hidden /> : null}
        <Chevron open={expanded} />
      </button>
      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden" inert={!expanded}>
          <div className={`${nestedListClass} mt-0.5 mb-1.5`}>
            {group.items.map((item) => (
              <AdminNavItemLink key={item.id} item={item} onNavigate={onNavigate} nested />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function resolveInitialOpenGroupId(groups: AdminNavGroup[], pathname: string): string | null {
  const stored = loadOpenGroupId();
  if (stored && groups.some((group) => group.id === stored && group.items.length > 1)) {
    return stored;
  }
  return findOpenGroupIdForPath(groups, pathname);
}

export function AdminSidebarNav({ groups, onNavigate }: AdminSidebarNavProps) {
  const { pathname } = useLocation();
  const [openGroupId, setOpenGroupId] = useState<string | null>(() => resolveInitialOpenGroupId(groups, pathname));

  useEffect(() => {
    const forPath = findOpenGroupIdForPath(groups, pathname);
    setOpenGroupId(forPath);
    saveOpenGroupId(forPath);
  }, [pathname, groups]);

  function toggleGroup(group: AdminNavGroup) {
    if (group.items.length <= 1) {
      return;
    }
    const next = openGroupId === group.id ? null : group.id;
    setOpenGroupId(next);
    saveOpenGroupId(next);
  }

  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-0.5">
      {groups.map((group) => (
        <CollapsibleNavGroup
          key={group.id}
          group={group}
          expanded={group.items.length > 1 && openGroupId === group.id}
          pathname={pathname}
          onNavigate={onNavigate}
          onToggle={() => toggleGroup(group)}
        />
      ))}
    </nav>
  );
}