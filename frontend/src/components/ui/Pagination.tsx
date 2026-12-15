type PaginationProps = {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
};

export function Pagination({
  page,
  totalPages,
  totalItems,
  onPageChange,
  itemLabel = "éléments",
}: PaginationProps) {
  if (totalItems === 0) {
    return null;
  }

  const safeTotalPages = Math.max(1, totalPages);
  const tokens = paginationTokens(page, safeTotalPages);

  const navButton =
    "ey-press inline-flex h-8 items-center rounded-control border border-line-strong bg-surface px-3 font-semibold text-fg-strong hover:bg-wash disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="flex flex-col gap-3 text-[0.8125rem] text-fg-muted sm:flex-row sm:items-center sm:justify-between">
      <p className="tabular-nums">
        {totalItems.toLocaleString("fr-FR")} {itemLabel}
        {safeTotalPages > 1 ? `, page ${page} sur ${safeTotalPages}` : ""}
      </p>
      {safeTotalPages <= 1 ? null : (
      <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className={navButton}
        >
          Précédente
        </button>
        {tokens.map((token, index) =>
          token === "gap" ? (
            <span key={`gap-${index}`} className="px-1.5 text-fg-subtle" aria-hidden>
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              aria-current={token === page ? "page" : undefined}
              aria-label={`Page ${token}`}
              onClick={() => onPageChange(token)}
              className={`ey-press h-8 min-w-8 rounded-control px-2 font-semibold tabular-nums ${
                token === page ? "bg-ink text-on-ink" : "text-fg hover:bg-wash"
              }`}
            >
              {token}
            </button>
          ),
        )}
        <button
          type="button"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
          className={navButton}
        >
          Suivante
        </button>
      </nav>
      )}
    </div>
  );
}

type PageToken = number | "gap";

function paginationTokens(current: number, total: number): PageToken[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  const tokens: PageToken[] = [1];
  if (start > 2) {
    tokens.push("gap");
  }
  for (let page = start; page <= end; page += 1) {
    tokens.push(page);
  }
  if (end < total - 1) {
    tokens.push("gap");
  }
  tokens.push(total);
  return tokens;
}
