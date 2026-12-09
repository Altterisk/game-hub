export interface TierRow {
  id: string;
  label: string;
  color: string;
  items: string[];
}

export const TIER_COLORS = ['#e8676b', '#ec9a5b', '#e8c95e', '#a3d265', '#62c2b8', '#6fa3e8', '#9d8ae6', '#d77fc0', '#8a93a3'] as const;

export const TIER_LABEL_MAX = 40;

let seq = 0;
export interface TierLabelStyle {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
}

export type TierLabelPart = TierLabelStyle & { text: string };

/** The markers a tier name may use, longest first so `**` wins over `*`. */
export const TIER_LABEL_MARKS = [['**', 'bold'], ['~~', 'strike'], ['__', 'underline'], ['*', 'italic']] as const;

/** Splits `**bold**`, `*italic*`, `~~strike~~` and `__underline__`; a marker with no partner stays text. */
export function parseTierLabel(text: string): TierLabelPart[] {
  const parts: TierLabelPart[] = [];
  const on: TierLabelStyle = {};
  let buf = '';
  const flush = () => {
    if (buf) parts.push({ ...on, text: buf });
    buf = '';
  };
  for (let i = 0; i < text.length;) {
    const mark = TIER_LABEL_MARKS.find(([m]) => text.startsWith(m, i));
    if (mark) {
      const [m, key] = mark;
      if (on[key]) {
        flush();
        delete on[key];
        i += m.length;
        continue;
      }
      if (text.indexOf(m, i + m.length) > i + m.length) {
        flush();
        on[key] = true;
        i += m.length;
        continue;
      }
    }
    buf += text[i];
    i += 1;
  }
  flush();
  return parts;
}

/** The name without its markers. */
export function tierLabelText(text: string): string {
  return parseTierLabel(text).map((p) => p.text).join('');
}

export function newTierRowId(): string {
  seq += 1;
  return `r${Date.now().toString(36)}${seq.toString(36)}`;
}

export function defaultTierRows(labels: readonly string[] = ['S', 'A', 'B', 'C', 'D']): TierRow[] {
  return labels.map((label, i) => ({ id: newTierRowId(), label, color: TIER_COLORS[i % TIER_COLORS.length], items: [] }));
}

export function placedTierItems(rows: readonly TierRow[]): Set<string> {
  return new Set(rows.flatMap((r) => r.items));
}

// `index` counts positions in the target row after the item has left its old place; a null row returns it to the pool.
export function moveTierItem(rows: readonly TierRow[], id: string, to: string | null, index = Infinity): TierRow[] {
  return rows.map((row) => {
    const items = row.items.filter((x) => x !== id);
    if (row.id !== to) return items.length === row.items.length ? row : { ...row, items };
    const at = Math.max(0, Math.min(items.length, index));
    return { ...row, items: [...items.slice(0, at), id, ...items.slice(at)] };
  });
}

export function addTierRow(rows: readonly TierRow[], label = ''): TierRow[] {
  const color = TIER_COLORS.find((c) => !rows.some((r) => r.color === c)) ?? TIER_COLORS[rows.length % TIER_COLORS.length];
  return [...rows, { id: newTierRowId(), label, color, items: [] }];
}

export function updateTierRow(rows: readonly TierRow[], id: string, patch: Partial<Pick<TierRow, 'label' | 'color'>>): TierRow[] {
  return rows.map((r) => (r.id === id ? { ...r, ...patch, label: (patch.label ?? r.label).slice(0, TIER_LABEL_MAX) } : r));
}

export function removeTierRow(rows: readonly TierRow[], id: string): TierRow[] {
  return rows.filter((r) => r.id !== id);
}

export function shiftTierRow(rows: readonly TierRow[], id: string, delta: number): TierRow[] {
  const from = rows.findIndex((r) => r.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= rows.length) return [...rows];
  const next = [...rows];
  const [row] = next.splice(from, 1);
  next.splice(to, 0, row);
  return next;
}

const COLOR = /^#[0-9a-f]{6}$/i;

// Keeps the first place of an item that appears twice and drops ids `keep` rejects.
export function sanitizeTierRows(raw: unknown, keep: (id: string) => boolean = () => true): TierRow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ids = new Set<string>();
  const rows: TierRow[] = [];
  for (const [i, value] of raw.entries()) {
    if (!value || typeof value !== 'object') continue;
    const r = value as Partial<Record<keyof TierRow, unknown>>;
    let id = typeof r.id === 'string' && r.id ? r.id : newTierRowId();
    if (ids.has(id)) id = newTierRowId();
    ids.add(id);
    const items: string[] = [];
    for (const x of Array.isArray(r.items) ? r.items : []) {
      if (typeof x !== 'string' || seen.has(x) || !keep(x)) continue;
      seen.add(x);
      items.push(x);
    }
    rows.push({
      id,
      label: typeof r.label === 'string' ? r.label.slice(0, TIER_LABEL_MAX) : '',
      color: typeof r.color === 'string' && COLOR.test(r.color) ? r.color : TIER_COLORS[i % TIER_COLORS.length],
      items,
    });
  }
  return rows;
}
