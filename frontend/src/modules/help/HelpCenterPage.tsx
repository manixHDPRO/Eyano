import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DEVELOPER_CONTACT } from "../../components/admin/developer-contact";
import { fieldClassName } from "../../components/ui/form-styles";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import {
  HELP_ARTICLES,
  HELP_GROUP_ORDER,
  articleSearchText,
  findArticleForPath,
  normalizeHelpText,
  type HelpArticle,
  type HelpSpace,
} from "./help-content";

type HelpCenterPageProps = {
  space: HelpSpace;
};

/**
 * Centre d'aide. `?page=/admin/transfers` (bouton « Aide » de l'en-tête) ouvre l'article de la page
 * où se trouvait l'utilisateur ; `?article=transfers` ouvre un article précis.
 */
export function HelpCenterPage({ space }: HelpCenterPageProps) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");

  const articles = useMemo(
    () =>
      HELP_ARTICLES.filter(
        (article) =>
          article.space === space &&
          (!article.permissions || article.permissions.some((permission) => hasPermission(user, permission))),
      ),
    [space, user],
  );

  const fromPage = params.get("page");
  const contextual = fromPage ? findArticleForPath(articles, fromPage) : null;
  const requested = params.get("article");
  const selected =
    articles.find((article) => article.id === requested) ?? contextual ?? articles[0] ?? null;

  const normalizedQuery = normalizeHelpText(query.trim());
  const results = useMemo(() => {
    if (!normalizedQuery) return null;
    const words = normalizedQuery.split(/\s+/).filter(Boolean);
    return articles.filter((article) => {
      const text = articleSearchText(article);
      return words.every((word) => text.includes(word));
    });
  }, [articles, normalizedQuery]);

  function openArticle(id: string) {
    const next = new URLSearchParams(params);
    next.set("article", id);
    setParams(next, { replace: false });
    setQuery("");
    window.scrollTo({ top: 0 });
  }

  // Pendant une recherche, l'article affiché suit le premier résultat (sauf s'il fait déjà partie des résultats).
  const shown =
    results && results.length > 0 && !results.some((article) => article.id === selected?.id) ? results[0] : selected;

  const grouped = HELP_GROUP_ORDER[space]
    .map((group) => ({ group, items: articles.filter((article) => article.group === group) }))
    .filter((entry) => entry.items.length > 0);

  return (
    <div className={`mx-auto w-full ${space === "pos" ? "max-w-6xl px-4 py-6 lg:px-6" : "max-w-[1200px]"}`}>
      <div className="flex flex-col gap-1">
        <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">
          {space === "pos" ? "Aide de la caisse" : "Centre d’aide"}
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-fg-muted">
          {space === "pos"
            ? "Les gestes de la journée, de l’ouverture de caisse à la clôture. Cherchez ce que vous voulez faire ou choisissez un sujet."
            : "Comment faire, page par page. Cherchez ce que vous voulez faire ou choisissez une page dans la liste."}
        </p>
      </div>

      <div className="relative mt-5 max-w-2xl">
        <SearchIcon />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={space === "pos" ? "Ex. : rendre la monnaie, clôturer, réimprimer…" : "Ex. : créer un produit, annuler une vente, transfert…"}
          aria-label="Rechercher dans l’aide"
          className={`${fieldClassName} h-12 w-full pl-11 text-[0.9375rem]`}
        />
      </div>

      {contextual && shown?.id === contextual.id && !requested ? (
        <p className="mt-4 inline-flex items-center gap-2 rounded-control bg-selected px-3 py-1.5 text-[0.8125rem] text-fg">
          <span className="size-1.5 rounded-full bg-signal" aria-hidden />
          Aide de la page où vous étiez : <span className="font-semibold text-fg-strong">{contextual.title}</span>
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        {/* Sur téléphone : l'article d'abord, la liste des sujets ensuite (sauf pendant une recherche). */}
        <nav aria-label="Sujets d’aide" className={`lg:sticky lg:top-20 lg:order-1 ${results ? "order-1" : "order-2"}`}>
          {!results ? <p className="mb-3 text-[0.9375rem] font-semibold text-fg-strong lg:hidden">Tous les sujets</p> : null}
          {results ? (
            <div>
              <p className="mb-2 text-[0.8125rem] text-fg-muted">
                {results.length === 0
                  ? "Aucun sujet ne correspond. Essayez un autre mot."
                  : `${results.length} sujet${results.length > 1 ? "s" : ""} trouvé${results.length > 1 ? "s" : ""}`}
              </p>
              <ul className="flex flex-col gap-1">
                {results.map((article) => (
                  <li key={article.id}>
                    <TopicButton article={article} active={article.id === shown?.id} onSelect={openArticle} showGroup />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {grouped.map(({ group, items }) => (
                <div key={group}>
                  <p className="mb-1.5 px-3 text-xs font-semibold text-fg-muted">{group}</p>
                  <ul className="flex flex-col gap-0.5">
                    {items.map((article) => (
                      <li key={article.id}>
                        <TopicButton article={article} active={article.id === shown?.id} onSelect={openArticle} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </nav>

        <div className={`min-w-0 lg:order-2 ${results ? "order-2" : "order-1"}`}>
          {shown ? <ArticleView article={shown} /> : null}
          <ContactCard />
        </div>
      </div>
    </div>
  );
}

function TopicButton(props: {
  article: HelpArticle;
  active: boolean;
  onSelect: (id: string) => void;
  showGroup?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => props.onSelect(props.article.id)}
      aria-current={props.active ? "page" : undefined}
      className={`w-full rounded-control px-3 py-2 text-left text-[0.875rem] transition-colors ${
        props.active ? "bg-selected font-semibold text-fg-strong" : "text-fg hover:bg-wash hover:text-fg-strong"
      }`}
    >
      {props.article.title}
      {props.showGroup ? <span className="mt-0.5 block text-xs font-normal text-fg-muted">{props.article.group}</span> : null}
    </button>
  );
}

function ArticleView({ article }: { article: HelpArticle }) {
  return (
    <article className="rounded-panel border border-line bg-surface" aria-labelledby={`help-${article.id}`}>
      <header className="border-b border-line px-5 py-5 sm:px-7">
        <p className="text-xs font-medium text-fg-muted">{article.group}</p>
        <h2 id={`help-${article.id}`} className="mt-1 font-wide text-[1.375rem] leading-tight font-[650] text-fg-strong">
          {article.title}
        </h2>
        <p className="mt-2 max-w-3xl text-[0.9375rem] leading-relaxed text-fg">{article.summary}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.8125rem]">
          {article.where ? (
            <span className="text-fg-muted">
              Où : <span className="font-medium text-fg">{article.where}</span>
            </span>
          ) : null}
          {article.route ? (
            <Link to={article.route} className="font-semibold text-fg-strong underline underline-offset-4 hover:text-ink-hover">
              {article.route === "/pos" ? "Retour à l’écran de caisse" : "Ouvrir la page"}
            </Link>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-6 px-5 py-6 sm:px-7">
        {article.tasks.map((task) => (
          <section key={task.title}>
            <h3 className="text-[1rem] font-semibold text-fg-strong">{task.title}</h3>
            <ol className="mt-3 flex flex-col gap-2.5">
              {task.steps.map((step, index) => (
                <li key={step} className="flex gap-3 text-[0.9375rem] leading-relaxed text-fg">
                  <span
                    className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[0.75rem] font-semibold text-on-ink tabular-nums"
                    aria-hidden
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0">{step}</span>
                </li>
              ))}
            </ol>
            {task.note ? (
              <p className="mt-3 rounded-control border-l-2 border-signal bg-sunken px-3 py-2 text-[0.8125rem] leading-relaxed text-fg">
                {task.note}
              </p>
            ) : null}
          </section>
        ))}

        {article.faq && article.faq.length > 0 ? (
          <section>
            <h3 className="text-[1rem] font-semibold text-fg-strong">Problèmes fréquents</h3>
            <div className="mt-3 divide-y divide-line rounded-panel border border-line">
              {article.faq.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-3 px-4 py-3 text-[0.9375rem] font-medium text-fg-strong hover:bg-wash [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <svg className="mt-1 size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </summary>
                  <p className="px-4 pb-4 text-[0.9375rem] leading-relaxed text-fg">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </article>
  );
}

function ContactCard() {
  return (
    <aside className="mt-6 flex flex-col gap-3 rounded-panel border border-line bg-sunken px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
      <div>
        <p className="text-[0.9375rem] font-semibold text-fg-strong">Toujours bloqué ?</p>
        <p className="mt-0.5 text-[0.8125rem] text-fg-muted">
          Contactez d’abord votre responsable. Pour un problème technique : {DEVELOPER_CONTACT.name}.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 text-[0.8125rem]">
        <a
          href={`tel:${DEVELOPER_CONTACT.phone.replace(/\s/g, "")}`}
          className="rounded-control border border-line-strong bg-surface px-3 py-2 font-semibold text-fg-strong tabular-nums hover:bg-wash"
        >
          {DEVELOPER_CONTACT.phone}
        </a>
        <a
          href={`mailto:${DEVELOPER_CONTACT.email}`}
          className="rounded-control border border-line-strong bg-surface px-3 py-2 font-semibold text-fg-strong hover:bg-wash"
        >
          {DEVELOPER_CONTACT.email}
        </a>
      </div>
    </aside>
  );
}

function SearchIcon() {
  return (
    <svg className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-fg-muted" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16 16l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
