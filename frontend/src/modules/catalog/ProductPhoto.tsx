type ProductPhotoProps = {
  url: string | null;
  name: string;
  className?: string;
  /** "contain" montre la photo entière (bandes neutres si le format diffère du cadre). */
  fit?: "cover" | "contain";
};

export function ProductPhoto({ url, name, className = "", fit = "cover" }: ProductPhotoProps) {
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className={`h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"} ${className}`}
      />
    );
  }

  return (
    <div className={`grid h-full w-full place-items-center bg-sunken ${className}`}>
      <span className="flex flex-col items-center gap-2 text-fg-subtle">
        <PackageIcon />
        <span className="text-xs font-medium text-fg-muted">Sans visuel</span>
      </span>
    </div>
  );
}

function PackageIcon() {
  return (
    <svg className="size-10" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4.5 8.5 12 4l7.5 4.5v9L12 22l-7.5-4.5v-9z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M12 4v18M4.5 8.5 12 13l7.5-4.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}