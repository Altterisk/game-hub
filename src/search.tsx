import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createSetting } from './persist.js';
import { SearchIcon } from './ui/icons.js';

export interface SearchEntry {
  /** Shown first and matched first. */
  name: string;
  /** Other names that also match (Japanese name, title, alias); the first is shown under the name. */
  alt?: string[];
  /** What it is, shown on the right: Unit, Enemy, Stage. */
  kind?: string;
  href: string;
  icon?: string;
}

export interface SiteSearchLabels {
  button: string;
  placeholder: string;
  recent: string;
  empty: string;
  loading: string;
  results: string;
}

const DEFAULT_LABELS: SiteSearchLabels = {
  button: 'Search', placeholder: 'Search units, items, stages…', recent: 'Recent', empty: 'Nothing matches', loading: 'Loading…',
  results: 'Results',
};

const recentSetting = createSetting<SearchEntry[]>({
  key: 'hub.search.recent',
  initial: [],
  sanitize: (raw) => (Array.isArray(raw)
    ? raw.filter((e): e is SearchEntry => !!e && typeof e.name === 'string' && typeof e.href === 'string').slice(0, 8)
    : []),
});

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\-_・·'’"()[\]【】「」]/g, '');

/** 0 exact, 1 starts with, 2 a word starts with, 3 contains; null for no match. */
function rank(e: SearchEntry, q: string, raw: string): number | null {
  let best: number | null = null;
  for (const [i, text] of [e.name, ...(e.alt ?? [])].entries()) {
    const f = fold(text);
    let r: number | null = null;
    if (f === q) r = 0;
    else if (f.startsWith(q)) r = 1;
    else if (text.toLowerCase().split(/[\s\-_・/]+/).some((w) => fold(w).startsWith(q)) || text.toLowerCase().includes(` ${raw}`)) r = 2;
    else if (f.includes(q)) r = 3;
    if (r !== null) { r += i === 0 ? 0 : 0.5; best = best === null ? r : Math.min(best, r); }
  }
  return best;
}

function isTyping(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

/**
 * Quick search for a site: a bar button, Ctrl+K (⌘K) or "/" opens a box that finds any unit, item, stage or page by
 * name in every language the site has. `load` runs on the first open. Recent picks are remembered in this browser.
 */
export function SiteSearch({ load, navigate, labels, limit = 40, suggest }: {
  load: () => Promise<SearchEntry[]>;
  /** Extra entries for the typed text, listed first (e.g. the units a search query matches); may load first. */
  suggest?: (text: string) => SearchEntry[] | Promise<SearchEntry[]>;
  /** The site's router; a plain page load by default. */
  navigate?: (href: string) => void;
  labels?: Partial<SiteSearchLabels>;
  limit?: number;
}) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = recentSetting.use();
  const loading = useRef<Promise<void>>();
  const listId = useId();

  const open = useCallback(() => {
    const d = dialog.current;
    if (!d || d.open) return;
    setQuery('');
    setActive(0);
    d.showModal();
    input.current?.focus();
    if (!loading.current) loading.current = load().then(setEntries, () => setEntries([]));
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); open(); }
      else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)) { e.preventDefault(); open(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const q = fold(query);
  // the site's suggestions for the typed text; a promise shows "loading" until it settles
  const [extra, setExtra] = useState<{ text: string; list: SearchEntry[] | null }>({ text: '', list: [] });
  useEffect(() => {
    const text = query.trim();
    if (!suggest || !text) { setExtra({ text, list: [] }); return; }
    const r = suggest(text);
    if (Array.isArray(r)) { setExtra({ text, list: r }); return; }
    let alive = true;
    setExtra({ text, list: null });
    r.then((list) => { if (alive) setExtra({ text, list }); }, () => { if (alive) setExtra({ text, list: [] }); });
    return () => { alive = false; };
  }, [query, suggest]);
  const pending = !!suggest && (extra.text !== query.trim() || extra.list === null);
  const results = useMemo(() => {
    if (!q) return recent;
    const extraList = extra.list ?? [];
    if (!entries) return extraList;
    const raw = query.trim().toLowerCase();
    const scored: [number, SearchEntry][] = [];
    for (const e of entries) { const r = rank(e, q, raw); if (r !== null) scored.push([r, e]); }
    scored.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length);
    return [...extraList, ...scored.slice(0, limit).map(([, e]) => e).filter((e) => !extraList.some((x) => x.href === e.href))];
  }, [q, query, entries, recent, limit, extra]);

  const pick = (e: SearchEntry) => {
    setRecent((prev) => [e, ...prev.filter((x) => x.href !== e.href)].slice(0, 8));
    dialog.current?.close();
    if (navigate) navigate(e.href); else window.location.assign(e.href);
  };

  const onInputKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); pick(results[active]); }
  };

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <>
      <button type="button" className="hub-quicksearch-btn" onClick={open} aria-keyshortcuts="Control+K Meta+K /">
        <SearchIcon />
        <span className="hub-quicksearch-btn__text">{l.button}</span>
        <kbd className="hub-quicksearch-btn__kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <dialog ref={dialog} className="hub-quicksearch" aria-label={l.button}
        onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <div className="hub-quicksearch__panel">
          <div className="hub-quicksearch__field">
            <SearchIcon />
            <input ref={input} className="hub-quicksearch__input" type="search" value={query} placeholder={l.placeholder}
              role="combobox" aria-expanded={results.length > 0} aria-controls={listId} aria-autocomplete="list"
              aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onInputKey} />
            <kbd className="hub-quicksearch-btn__kbd">Esc</kbd>
          </div>
          <div className="hub-quicksearch__label">{q ? l.results : recent.length ? l.recent : ''}</div>
          <ul id={listId} className="hub-quicksearch__list" role="listbox" aria-label={q ? l.results : l.recent}>
            {results.map((e, i) => (
              <li key={`${i}:${e.href}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                className="hub-quicksearch__item" onMouseMove={() => setActive(i)} onClick={() => pick(e)}>
                {e.icon ? <img className="hub-quicksearch__icon" src={e.icon} alt="" loading="lazy" /> : <span className="hub-quicksearch__icon" />}
                <span className="hub-quicksearch__names">
                  <span className="hub-quicksearch__name">{e.name}</span>
                  {e.alt?.[0] && e.alt[0] !== e.name && <span className="hub-quicksearch__alt">{e.alt[0]}</span>}
                </span>
                {e.kind && <span className="hub-quicksearch__kind">{e.kind}</span>}
              </li>
            ))}
          </ul>
          {q && !results.length && <div className="hub-quicksearch__empty">{entries && !pending ? l.empty : l.loading}</div>}
        </div>
      </dialog>
    </>
  );
}
