// Ready-made query fields for compileQuery: the kinds every list page has (numbers, dates, named options, yes/no flags,
// free text). Each takes the field's label as the site wants it shown; errors use the spec's messages.
import { normalizeText, textMatch } from './filters.js';
import {
  QUERY_OP_LABEL, isQueryEquality, queryCompare, queryCompareText,
  type QueryFieldHandler,
} from './query.js';

/** One value a field can name: what it stands for, how it is shown, and every name it answers to. */
export interface QueryOption<V = string> {
  value: V;
  label: string;
  names: readonly string[];
}

/** Case, width and underscores ignored: "Crit_Rate" reads as "crit rate". */
export const queryNorm = (s: string) => normalizeText(s.replace(/_/g, ' ')).trim();

/** Quotes a value that holds a space or a bracket, so it can be added to a query as one term. */
export const quoteQueryValue = (s: string) => (/[\s()]/.test(s) ? `"${s}"` : s);

/** Plain strings as options. */
export const queryOptions = (values: readonly string[]): QueryOption[] => values.map((v) => ({ value: v, label: v, names: [v] }));

/** The options a value names: those it names exactly, else those a name starts with, else those a name contains. */
export function pickQueryOptions<O extends { names: readonly string[] }>(options: readonly O[], value: string): O[] {
  const w = queryNorm(value);
  if (!w) return [];
  const named = options.map((o) => [o, o.names.map(queryNorm)] as const);
  for (const test of [(n: string) => n === w, (n: string) => n.startsWith(w), (n: string) => n.includes(w)]) {
    const hit = named.filter(([, ns]) => ns.some(test)).map(([o]) => o);
    if (hit.length) return hit;
  }
  return [];
}

/** Labels of picked options, the first few then "…". */
export const queryOptionLabels = (hit: readonly { label: string }[], max = 4) =>
  hit.length > max ? `${hit.slice(0, max).map((x) => x.label).join(' / ')} …` : hit.map((x) => x.label).join(' / ');

/**
 * A field over named values (weapon, element, tag ...). `field:value` picks by name (exact, else start, else part),
 * `field=value` takes only an exact name, `field!=value` leaves them out. An item matches when any of its values is picked.
 */
export function queryOptionField<T, V>(
  name: string, options: () => readonly QueryOption<V>[], get: (item: T) => readonly V[], opts: { shown?: number } = {},
): QueryFieldHandler<T> {
  return (op, value, msg) => {
    if (!isQueryEquality(op)) return msg.equalityOnly;
    const all = options();
    const hit = op === '=' ? all.filter((x) => x.names.some((n) => queryNorm(n) === queryNorm(value))) : pickQueryOptions(all, value);
    if (!hit.length) return msg.noMatch(name, value, all.map((x) => x.label));
    const vs = new Set(hit.map((x) => x.value));
    const neg = op === '!=';
    return {
      test: (item) => get(item).some((v) => vs.has(v)) !== neg,
      label: `${name} ${neg ? `${msg.not} ` : ''}${queryOptionLabels(hit, opts.shown)}`,
    };
  };
}

/** A number compared with any operator: `atk>1500`, `cost<=10`. An item without the number never matches. */
export function queryNumberField<T>(name: string, get: (item: T) => number | null | undefined): QueryFieldHandler<T> {
  return (op, value, msg) => {
    const n = value.trim() === '' ? NaN : Number(value);
    if (!Number.isFinite(n)) return msg.needsNumber(name);
    return {
      test: (item) => { const x = get(item); return x != null && queryCompare(op, x, n); },
      label: `${name} ${QUERY_OP_LABEL[op] || '= '}${n}`,
    };
  };
}

/**
 * A YYYY-MM-DD date compared on as much of it as is given: `date:2024-06` is any day in June 2024, `date>=2025`
 * anything from 2025 on. `year: true` takes only a year.
 */
export function queryDateField<T>(name: string, get: (item: T) => string | null | undefined, opts: { year?: boolean } = {}): QueryFieldHandler<T> {
  return (op, value, msg) => {
    if (opts.year ? !/^\d{4}$/.test(value) : !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value)) return opts.year ? msg.badYear(name) : msg.badDate(name);
    return {
      test: (item) => { const d = get(item); return !!d && queryCompareText(op, d.slice(0, value.length), value); },
      label: `${name} ${QUERY_OP_LABEL[op]}${value}`,
    };
  };
}

/** Words that must all appear in the item's texts (case and width ignored). */
export function queryTextField<T>(name: string, hay: (item: T) => readonly (string | number | null | undefined)[]): QueryFieldHandler<T> {
  return (op, value, msg) => ({
    test: (item) => textMatch(value, hay(item)) !== (op === '!='),
    label: `${name} ${op === '!=' ? `${msg.not} ` : ''}"${value}"`,
  });
}

/** One yes/no property for `is:`. */
export interface QueryFlag<T> {
  label: string;
  test: (item: T) => boolean;
}

const flagKey = (s: string) => queryNorm(s).replace(/[\s_-]/g, '');

/** `is:limited`, `-is:collab`, `is!=npc`: named yes/no properties; `aliases` gives other spellings ({ collab: "crossover" }). */
export function queryFlagField<T>(flags: Record<string, QueryFlag<T>>, aliases: Record<string, string> = {}): QueryFieldHandler<T> {
  const byKey = new Map(Object.entries(flags).map(([k, f]) => [flagKey(k), f]));
  for (const [a, k] of Object.entries(aliases)) { const f = flags[k]; if (f) byKey.set(flagKey(a), f); }
  return (op, value, msg) => {
    const f = byKey.get(flagKey(value));
    if (!f || !isQueryEquality(op)) return msg.oneOf('is:', Object.keys(flags));
    const neg = op === '!=';
    return { test: (item) => f.test(item) !== neg, label: `${neg ? `${msg.not} ` : ''}${f.label}` };
  };
}
