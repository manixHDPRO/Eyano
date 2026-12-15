"""
Migration des classes Tailwind « slate » vers les tokens du design system Registre.

Usage : python scripts/migrate-registre-classes.py <fichier.tsx> [...]

Ne touche que des classes utilitaires exactes (jamais du texte affiché) :
couleurs neutres -> tokens sémantiques, couleurs d'état -> success/warn/danger/info,
arrondis -> rounded-control / rounded-panel, ombres d'aplat supprimées,
libellés en capitales espacées -> casse normale, tableaux `w-full` -> `.ey-table`.
Les feuilles d'impression ne doivent pas être passées à ce script.
"""

from __future__ import annotations

import io
import re
import sys

# utilitaire exact -> remplacement (None = supprimer la classe)
BASE_MAP: dict[str, str | None] = {
    "text-slate-950": "text-fg-strong",
    "text-slate-900": "text-fg-strong",
    "text-slate-800": "text-fg-strong",
    "text-slate-700": "text-fg",
    "text-slate-600": "text-fg-muted",
    "text-slate-500": "text-fg-muted",
    "text-slate-400": "text-fg-subtle",
    "text-slate-300": "text-fg-subtle",
    "bg-white": "bg-surface",
    "bg-slate-50": "bg-sunken",
    "bg-slate-100": "bg-sunken",
    "bg-slate-900": "bg-ink",
    "border-slate-50": "border-line",
    "border-slate-100": "border-line",
    "border-slate-200": "border-line",
    "border-slate-300": "border-line-strong",
    "border-slate-400": "border-line-strong",
    "border-slate-900": "border-ink",
    "divide-slate-50": "divide-line",
    "divide-slate-100": "divide-line",
    "divide-slate-200": "divide-line",
    "ring-slate-100": "ring-line",
    "ring-slate-200": "ring-line",
    "ring-slate-300": "ring-line-strong",
    "accent-slate-900": "accent-ink",
    # états
    "text-red-600": "text-danger",
    "text-red-700": "text-danger",
    "text-red-800": "text-danger",
    "text-rose-700": "text-danger",
    "bg-red-50": "bg-danger-soft",
    "bg-rose-50": "bg-danger-soft",
    "border-red-200": "border-danger/25",
    "border-rose-200": "border-danger/25",
    "text-emerald-700": "text-success",
    "text-emerald-800": "text-success",
    "text-emerald-900": "text-success",
    "bg-emerald-50": "bg-success-soft",
    "border-emerald-200": "border-success/25",
    "text-amber-700": "text-warn",
    "text-amber-800": "text-warn",
    "text-amber-900": "text-warn",
    "bg-amber-50": "bg-warn-soft",
    "border-amber-200": "border-warn/25",
    "text-sky-700": "text-info",
    "text-sky-800": "text-info",
    "bg-sky-50": "bg-info-soft",
    "border-sky-200": "border-info/25",
    # formes
    "rounded-2xl": "rounded-panel",
    "rounded-xl": "rounded-panel",
    "rounded-lg": "rounded-control",
    "rounded-md": "rounded-control",
    "shadow-sm": None,
    "shadow": None,
    "shadow-md": "shadow-float",
    "shadow-lg": "shadow-float",
    "shadow-xl": "shadow-float",
    "shadow-2xl": "shadow-float",
}

# Avec une variante interactive, les fonds neutres deviennent le lavis de survol.
HOVER_MAP: dict[str, str] = {
    "bg-white": "bg-wash",
    "bg-slate-50": "bg-wash",
    "bg-slate-100": "bg-wash",
    "bg-slate-200": "bg-wash",
    "bg-slate-800": "bg-ink-hover",
    "bg-red-50": "bg-danger-soft",
    "bg-red-100": "bg-danger-soft",
    "border-slate-300": "border-line-strong",
    "border-slate-400": "border-fg-subtle",
    "text-slate-900": "text-fg-strong",
    "text-slate-800": "text-fg-strong",
    "text-slate-700": "text-fg-strong",
    "text-slate-600": "text-fg",
}

FOCUS_MAP: dict[str, str] = {
    "border-slate-300": "border-ink",
    "border-slate-400": "border-ink",
    "border-slate-900": "border-ink",
    "ring-slate-200": "ring-focus/20",
    "ring-slate-300": "ring-focus/20",
    "ring-slate-900": "ring-focus/30",
    "ring-slate-900/10": "ring-focus/20",
}

TOKEN_RE = re.compile(r"(?<![\w\-/:\[\]])((?:[a-z0-9\-\[\]=&>*]+:)*)([a-z][a-z0-9\-]*(?:/[0-9]+)?|text-\[[0-9]+px\])(?![\w\-/\]])")
STRING_RE = re.compile(r"\"([^\"\n]*)\"|`([^`]*)`")


FAMILY_TONE = {
    "emerald": "success", "green": "success", "teal": "success",
    "amber": "warn", "yellow": "warn", "orange": "warn",
    "red": "danger", "rose": "danger",
    "sky": "info", "blue": "info", "indigo": "info",
}

FAMILY_RE = re.compile(r"^(bg|text|border|ring|divide)-(emerald|green|teal|amber|yellow|orange|red|rose|sky|blue|indigo)-(\d{2,3})(?:/(\d+))?$")


def map_family(variants: str, util: str) -> str | None:
    """Couleurs d'état Tailwind -> tokens success / warn / danger / info."""
    match = FAMILY_RE.match(util)
    if not match:
        return None
    kind, family, shade_text, alpha_text = match.groups()
    tone = FAMILY_TONE[family]
    shade = int(shade_text)
    # Une teinte très transparente (ex. bg-red-500/5) est un fond doux, pas un aplat.
    if alpha_text is not None and int(alpha_text) <= 40:
        shade = 100
    interactive = "hover:" in variants
    if kind == "text":
        return f"text-{tone}"
    if kind == "bg":
        if shade >= 500:
            # Aplats pleins (boutons verts, ambres…) : action principale de l'encre.
            if tone == "danger":
                return "bg-danger"
            return "bg-ink-hover" if interactive else "bg-ink"
        return f"bg-{tone}-soft"
    return f"{kind}-{tone}/25"


NEUTRAL_EXTRA = {
    "bg-slate-200": "bg-line",
    "border-slate-500": "border-fg-subtle",
    "ring-slate-500": "ring-line-strong",
    "border-slate-800/10": "border-line",
    "divide-slate-200/70": "divide-line",
    "text-slate-600/70": "text-fg-subtle",
}


def map_token(variants: str, util: str) -> str | None:
    if util in NEUTRAL_EXTRA:
        return NEUTRAL_EXTRA[util]
    family = map_family(variants, util)
    if family is not None:
        return family
    base, _, alpha = util.partition("/")
    interactive = any(v in variants for v in ("hover:", "focus-within:", "active:"))
    focus = "focus:" in variants or "focus-visible:" in variants
    if focus and util in FOCUS_MAP:
        return FOCUS_MAP[util]
    if interactive and base in HOVER_MAP:
        return HOVER_MAP[base]
    if alpha and base in ("bg-slate-50", "bg-slate-100"):
        return "bg-sunken"
    if alpha:
        return util
    if util in BASE_MAP:
        return BASE_MAP[util]
    return util


def split_template(value: str) -> list[tuple[str, str]]:
    """Découpe un gabarit en morceaux ('lit', texte) et ('expr', contenu de ${...})."""
    pieces: list[tuple[str, str]] = []
    i = 0
    buf = ""
    while i < len(value):
        if value.startswith("${", i):
            if buf:
                pieces.append(("lit", buf))
                buf = ""
            depth = 1
            j = i + 2
            while j < len(value) and depth:
                if value[j] == "{":
                    depth += 1
                elif value[j] == "}":
                    depth -= 1
                j += 1
            pieces.append(("expr", value[i + 2 : j - 1]))
            i = j
        else:
            buf += value[i]
            i += 1
    if buf:
        pieces.append(("lit", buf))
    return pieces


def transform_tokens(value: str) -> str:
    leading = value[: len(value) - len(value.lstrip())]
    trailing = value[len(value.rstrip()) :] if value.strip() else ""
    out: list[str] = []
    for part in value.split():
        match = TOKEN_RE.fullmatch(part)
        if not match:
            out.append(part)
            continue
        variants, util = match.group(1), match.group(2)
        mapped = map_token(variants, util)
        if mapped is not None:
            out.append(variants + mapped)
    tokens = out
    if "uppercase" in tokens and "font-mono" not in tokens:
        tokens = [t for t in tokens if t != "uppercase" and not t.startswith("tracking-")]
        tokens = ["text-xs" if t in ("text-[10px]", "text-[11px]") else t for t in tokens]
    tokens = ["text-[0.6875rem]" if t == "text-[10px]" else t for t in tokens]
    tokens = ["text-xs" if t == "text-[11px]" else t for t in tokens]
    if "bg-ink" in tokens:
        tokens = ["text-on-ink" if t == "text-white" else t for t in tokens]
    if tokens[:1] == ["w-full"] and "border-collapse" in tokens:
        kept = [t for t in tokens if t.startswith("min-w-") or t.startswith("table-")]
        tokens = ["ey-table", *kept]
    if not value.strip():
        return value
    return leading + " ".join(tokens) + trailing


def transform_class_string(value: str, template: bool = False) -> str:
    if not template:
        return transform_tokens(value)
    result = ""
    for kind, text in split_template(value):
        if kind == "lit":
            result += transform_tokens(text)
        else:
            result += "${" + migrate(text)[0] + "}"
    return result


def looks_like_classes(value: str) -> bool:
    return bool(re.search(r"(^|\s)(?:[a-z\-]+:)*(?:bg|text|border|rounded|shadow|divide|ring|w|h|p[xytrbl]?|m[xytrbl]?|flex|grid|gap|font|uppercase|tracking)-?", value)) and not re.search(r"[A-ZÀ-ÿ]{2,}|[.!?]\s", value)


def migrate(source: str) -> tuple[str, int]:
    changes = 0

    def repl(match: re.Match[str]) -> str:
        nonlocal changes
        double, tpl = match.group(1), match.group(2)
        value = double if double is not None else tpl
        if tpl is not None:
            # Seuls les gabarits passés directement à className sont des listes de classes ;
            # les autres (messages, URL, gabarits imbriqués) restent intacts.
            if not match.string[max(0, match.start() - 11) : match.start()].endswith("className={"):
                return match.group(0)
            literal = " ".join(text for kind, text in split_template(value) if kind == "lit")
            new_value = transform_class_string(value, template=True) if looks_like_classes(literal) or "${" in value else value
            if new_value != value:
                changes += 1
            return f"`{new_value}`"
        if not looks_like_classes(value):
            return match.group(0)
        new_value = transform_class_string(value)
        if new_value != value:
            changes += 1
        quote = '"' if double is not None else "`"
        return f"{quote}{new_value}{quote}"

    return STRING_RE.sub(repl, source), changes


PAGE_TITLE = "font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]"


def structure(source: str) -> tuple[str, int]:
    """Passe structurelle : titres de page, tableaux, conteneur de page, surtitres."""
    changes = 0

    def h1(match: re.Match[str]) -> str:
        nonlocal changes
        classes = match.group(1).split()
        if "sr-only" in classes or "font-wide" in classes:
            return match.group(0)
        kept = [c for c in classes if re.match(r"^(mt|mb|my|truncate|min-w|max-w|flex|items|gap)", c)]
        changes += 1
        return '<h1 className="' + " ".join([PAGE_TITLE, *kept]) + '"'

    source = re.sub(r'<h1 className="([^"]*)"', h1, source)

    def table(match: re.Match[str]) -> str:
        nonlocal changes
        classes = match.group(1).split()
        if "ey-table" in classes:
            return match.group(0)
        kept = [c for c in classes if (c.startswith("min-w-") and c != "min-w-full") or c.startswith("table-")]
        changes += 1
        return '<table className="' + " ".join(["ey-table", *kept]) + '"'

    source = re.sub(r'<table className="([^"]*)"', table, source)

    container = '  return (\n    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">'
    for old in ('  return (\n    <div className="space-y-6">', '  return (\n    <div className="space-y-8">', '  return (\n    <div className="space-y-5">'):
        if old in source:
            source = source.replace(old, container, 1)
            changes += 1
            break

    stripped = re.sub(r'\n\s*eyebrow="[^"]*"', "", source)
    if stripped != source:
        changes += 1
        source = stripped
    return source, changes


def main(paths: list[str]) -> None:
    for path in paths:
        with io.open(path, encoding="utf-8") as handle:
            source = handle.read()
        updated, changes = migrate(source)
        updated, structural = structure(updated)
        changes += structural
        if updated != source:
            with io.open(path, "w", encoding="utf-8", newline="") as handle:
                handle.write(updated)
        print(f"{changes:4d}  {path}")


if __name__ == "__main__":
    main(sys.argv[1:])
