// The parts around a query box: how the query was read, its errors, the syntax table, and quick-search results.
import type { ReactNode } from 'react';
import type { CompiledQuery } from './query.js';
import type { SearchEntry } from './search.js';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

export interface QueryStatusLabels {
  /** "Searching for:" */
  searchingFor: string;
  /** after each error: "(ignored)" */
  ignored: string;
  /** while the query's data loads */
  loading: string;
}
export const QUERY_STATUS_LABELS: QueryStatusLabels = { searchingFor: 'Searching for:', ignored: '(ignored)', loading: 'Loading search data…' };

/** What QueryStatus needs of a compiled query. */
export type QueryReading = Pick<CompiledQuery<unknown>, 'label' | 'errors' | 'fields'>;

/** "Searching for: …" for a query with fields, each error, and a loading line. Shows nothing for a plain-word query. */
export function QueryStatus({ query, loading, labels, className }: {
  query: QueryReading;
  loading?: boolean;
  labels?: Partial<QueryStatusLabels>;
  className?: string;
}) {
  const l = { ...QUERY_STATUS_LABELS, ...labels };
  const showLabel = query.label && query.fields.size > 0;
  if (!loading && !showLabel && !query.errors.length) return null;
  return (
    <div className={cx('hub-query-status', className)} aria-live="polite">
      {loading && <span className="hub-muted">{l.loading}</span>}
      {showLabel && <span className="hub-muted">{l.searchingFor} {query.label}</span>}
      {query.errors.map((e) => <span key={e} className="hub-query-status__error">{e} {l.ignored}</span>)}
    </div>
  );
}

export interface QuerySyntaxRow {
  /** what to type: "r>=6  r:5" */
  code: string;
  /** what it does */
  text: ReactNode;
}
export interface QuerySyntaxLabels {
  summary: string;
  examples: string;
}

/** A collapsed syntax table, then example queries as buttons that `onPick` puts in the box. */
export function QuerySyntax({ rows, examples = [], onPick, labels, open, className }: {
  rows: readonly QuerySyntaxRow[];
  examples?: readonly string[];
  onPick?: (query: string) => void;
  labels?: Partial<QuerySyntaxLabels>;
  open?: boolean;
  className?: string;
}) {
  const l = { summary: 'Search syntax', examples: 'Examples:', ...labels };
  return (
    <details className={cx('hub-query-syntax', className)} open={open}>
      <summary className="hub-muted">{l.summary}</summary>
      <div className="hub-query-syntax__scroll">
        <table className="hub-table hub-query-syntax__table">
          <tbody>
            {rows.map((r) => <tr key={r.code}><td><code>{r.code}</code></td><td>{r.text}</td></tr>)}
          </tbody>
        </table>
      </div>
      {examples.length > 0 && (
        <p className="hub-query-syntax__examples">
          {l.examples}{' '}
          {examples.map((e) => <QueryCode key={e} query={e} onPick={onPick} />)}
        </p>
      )}
    </details>
  );
}

/** A query shown as code; a button that uses it when `onPick` is given. */
export function QueryCode({ query, onPick, children }: { query: string; onPick?: (query: string) => void; children?: ReactNode }) {
  if (!onPick) return <code className="hub-query-code">{children ?? query}</code>;
  return <button type="button" className="hub-query-code" onClick={() => onPick(query)}>{children ?? query}</button>;
}

export interface QuerySuggestOptions<T, D> {
  /** every item the query can find */
  items: () => readonly T[] | Promise<readonly T[]>;
  /** compiles the query; `data` is null for the first, cheap read and what `load` gave for the real one */
  compile: (text: string, items: readonly T[], data: D | null) => CompiledQuery<T>;
  /** loads what the fields the query uses need (CompiledQuery.fields) */
  load?: (probe: CompiledQuery<T>) => Promise<D | null>;
  /** items a match may list; the rest are left out */
  include?: (item: T) => boolean;
  /** order of the listed items, newest first usually */
  sort?: (a: T, b: T) => number;
  /** how many matched items to list (30) */
  limit?: number;
  /** the first entry, which opens the list page with the query: `label` is how it was read */
  list: (count: number, label: string) => Omit<SearchEntry, 'alt'>;
  entry: (item: T) => SearchEntry;
}

/**
 * Quick-search results for a typed query (SiteShell `search.suggest`): nothing for plain words, else one entry for the
 * whole list (its errors under it), then the items it matches. Data the query needs loads first.
 */
export async function querySuggest<T, D = unknown>(text: string, o: QuerySuggestOptions<T, D>): Promise<SearchEntry[]> {
  if (!/[:=<>]/.test(text)) return [];
  const all = await o.items();
  const probe = o.compile(text, all, null);
  if (!probe.fields.size) return [];
  const q = o.load ? o.compile(text, all, await o.load(probe)) : probe;
  const hits = all.filter((x) => (!o.include || o.include(x)) && q.test(x));
  if (o.sort) hits.sort(o.sort);
  return [
    { ...o.list(hits.length, q.label || text), alt: q.errors.length ? [q.errors.join(' ')] : undefined },
    ...hits.slice(0, o.limit ?? 30).map(o.entry),
  ];
}
