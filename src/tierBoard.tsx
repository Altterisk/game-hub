import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  addTierRow, parseTierLabel, removeTierRow, shiftTierRow, TIER_LABEL_MARKS, TIER_LABEL_MAX, tierLabelText, updateTierRow,
  type TierLabelStyle, type TierRow,
} from './tiers.js';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const HANGUL = /\p{Script=Hangul}/u;

// Full size; a smaller size if a word or the third line does not fit; then words may break.
function TierLabel({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(0);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useIsoLayoutEffect(() => setFit(0), [text, width]);
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || fit >= 2) return;
    const lines = el.getBoundingClientRect().height / (parseFloat(getComputedStyle(el).lineHeight) || 1);
    if (el.scrollWidth > el.clientWidth + 1 || (fit === 0 && lines > 2.5)) setFit(fit + 1);
  });
  return (
    <span ref={ref} className={cx('hub-tier-board__label-text', fit > 0 && 'is-small', fit > 1 && 'is-break',
      HANGUL.test(text) && 'is-keep')}>
      {parseTierLabel(text).map((p, i) => (
        <span key={i} className={cx(p.bold && 'is-bold', p.italic && 'is-italic', p.strike && 'is-strike',
          p.underline && 'is-underline')}>{p.text}</span>
      ))}
    </span>
  );
}

// Wraps the selection (or the whole name) in a marker, or unwraps it if it already has one.
function toggleMark(input: HTMLInputElement, mark: string): { value: string; start: number; end: number } {
  const { value } = input;
  let start = input.selectionStart ?? 0;
  let end = input.selectionEnd ?? 0;
  if (start === end) {
    start = 0;
    end = value.length;
  }
  const k = mark.length;
  if (value.slice(start - k, start) === mark && value.slice(end, end + k) === mark) {
    return { value: value.slice(0, start - k) + value.slice(start, end) + value.slice(end + k), start: start - k, end: end - k };
  }
  if (value.slice(start, start + k) === mark && value.slice(end - k, end) === mark && end - start > 2 * k) {
    return { value: value.slice(0, start) + value.slice(start + k, end - k) + value.slice(end), start, end: end - 2 * k };
  }
  return { value: value.slice(0, start) + mark + value.slice(start, end) + mark + value.slice(end), start: start + k, end: end + k };
}

export interface TierBoardLabels {
  hint: string;
  unranked: string;
  empty: string;
  editRows: string;
  doneEditing: string;
  addRow: string;
  rowName: string;
  rowColor: string;
  moveUp: string;
  moveDown: string;
  removeRow: string;
  removeConfirm: (row: string, count: number) => string;
  selected: (item: string) => string;
  moveHere: (row: string) => string;
  format: string;
  bold: string;
  italic: string;
  strike: string;
  underline: string;
}

const DEFAULT_LABELS: TierBoardLabels = {
  hint: 'Drag a unit into a tier, or tap a unit and then a tier.',
  unranked: 'Unranked',
  empty: 'Nothing left to rank.',
  editRows: 'Edit tiers',
  doneEditing: 'Done',
  addRow: 'Add tier',
  rowName: 'Tier name',
  rowColor: 'Tier colour',
  moveUp: 'Move up',
  moveDown: 'Move down',
  removeRow: 'Remove tier',
  removeConfirm: (row, count) => `Remove ${row || 'this tier'}? Its ${count} units go back to Unranked.`,
  selected: (item) => `${item} selected. Choose a tier, or a unit to place it before.`,
  moveHere: (row) => `Move here: ${row}`,
  format: 'Format',
  bold: 'Bold',
  italic: 'Italic',
  strike: 'Strikethrough',
  underline: 'Underline',
};

const MARK_GLYPH: Record<keyof TierLabelStyle, string> = { bold: 'B', italic: 'I', strike: 'S', underline: 'U' };
// Button order; TIER_LABEL_MARKS is ordered for parsing.
const MARK_BUTTONS = (['bold', 'italic', 'underline', 'strike'] as const)
  .map((key) => [TIER_LABEL_MARKS.find(([, k]) => k === key)![0], key] as const);

export interface TierBoardProps {
  rows: TierRow[];
  pool: string[];
  renderItem: (id: string) => ReactNode;
  itemLabel: (id: string) => string;
  // `index` counts positions in the row without the moved item; a null row is the pool.
  onMove: (id: string, row: string | null, index: number) => void;
  onRowsChange?: (rows: TierRow[]) => void;
  poolTools?: ReactNode;
  // Prints itemLabel under each item.
  showNames?: boolean;
  labels?: Partial<TierBoardLabels>;
  className?: string;
}

type Target = { row: string | null; index: number };

const POOL = ':pool';
const LONG_PRESS_MS = 280;
const DRAG_SLOP = 6;
const SCROLL_EDGE = 56;

const sameTarget = (a: Target | null, b: Target | null) => a?.row === b?.row && a?.index === b?.index;

function targetAt(root: HTMLElement | null, x: number, y: number, dragged: string): Target | null {
  const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tier-zone]');
  if (!zone || !root?.contains(zone)) return null;
  const row = zone.dataset.tierZone === POOL ? null : zone.dataset.tierZone ?? null;
  if (row === null) return { row, index: 0 };
  const items = [...zone.querySelectorAll<HTMLElement>('[data-tier-item]')].filter((el) => el.dataset.tierItem !== dragged);
  for (let i = 0; i < items.length; i += 1) {
    const r = items[i].getBoundingClientRect();
    if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) return { row, index: i };
  }
  return { row, index: items.length };
}

export function TierBoard({ rows, pool, renderItem, itemLabel, onMove, onRowsChange, poolTools, showNames, labels, className }: TierBoardProps) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const rootRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; w: number; h: number; x: number; y: number } | null>(null);
  const [over, setOver] = useState<Target | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const suppressClick = useRef(false);
  const stopDrag = useRef<(() => void) | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => {
    if (selected && !rows.some((r) => r.items.includes(selected)) && !pool.includes(selected)) setSelected(null);
  }, [rows, pool, selected]);

  const startPointer = (e: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    if (e.button !== 0 || stopDrag.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pid = e.pointerId;
    const start = { x: e.clientX, y: e.clientY };
    const touch = e.pointerType !== 'mouse';
    let last = start;
    let active = false;
    let timer = 0;
    let frame = 0;
    let target: Target | null = null;

    const place = () => {
      const ghost = ghostRef.current;
      if (ghost) ghost.style.transform = `translate(${last.x - rect.width / 2}px, ${last.y - rect.height / 2}px)`;
      const next = targetAt(rootRef.current, last.x, last.y, id);
      if (!sameTarget(next, target)) {
        target = next;
        setOver(next);
      }
    };
    const tick = () => {
      const h = window.innerHeight;
      const dy = last.y < SCROLL_EDGE ? last.y - SCROLL_EDGE : last.y > h - SCROLL_EDGE ? last.y - (h - SCROLL_EDGE) : 0;
      if (dy) {
        window.scrollBy(0, dy / 3);
        place();
      }
      frame = requestAnimationFrame(tick);
    };
    const begin = () => {
      active = true;
      setSelected(null);
      setDrag({ id, w: rect.width, h: rect.height, x: last.x - rect.width / 2, y: last.y - rect.height / 2 });
      place();
      frame = requestAnimationFrame(tick);
    };
    const end = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', block);
      stopDrag.current = null;
      if (active) {
        setDrag(null);
        setOver(null);
      }
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      last = { x: ev.clientX, y: ev.clientY };
      if (active) place();
      else if (Math.hypot(last.x - start.x, last.y - start.y) > DRAG_SLOP) {
        if (touch) end();
        else begin();
      }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      if (active) {
        if (target) onMoveRef.current(id, target.row, target.index);
        suppressClick.current = true;
        window.setTimeout(() => { suppressClick.current = false; }, 0);
      }
      end();
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pid) end();
    };
    const block = (ev: TouchEvent) => {
      if (active) ev.preventDefault();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', block, { passive: false });
    if (touch) timer = window.setTimeout(begin, LONG_PRESS_MS);
    stopDrag.current = end;
  };

  const rowItems = (row: string | null) => (row === null ? pool : rows.find((r) => r.id === row)?.items ?? []);

  const clickItem = (id: string, row: string | null) => {
    if (suppressClick.current) return;
    if (selected === id) setSelected(null);
    else if (selected && row !== null) {
      onMove(selected, row, rowItems(row).filter((x) => x !== selected).indexOf(id));
      setSelected(null);
    } else setSelected(id);
  };
  const moveSelected = (row: string | null) => {
    if (!selected) return;
    onMove(selected, row, Infinity);
    setSelected(null);
  };
  const clickZone = (row: string | null) => (e: ReactMouseEvent) => {
    if (!(e.target as HTMLElement).closest('[data-tier-item], input, button')) moveSelected(row);
  };

  const items = (row: string | null) => {
    const ids = rowItems(row);
    const rest = drag ? ids.filter((x) => x !== drag.id) : ids;
    const caret = row !== null && over?.row === row ? over.index : -1;
    return ids.map((id) => {
      const at = rest.indexOf(id);
      return (
        <button key={id} type="button" data-tier-item={id} title={itemLabel(id)} aria-label={itemLabel(id)}
          aria-pressed={selected === id}
          className={cx('hub-tier-board__item', selected === id && 'is-selected', drag?.id === id && 'is-dragging',
            at >= 0 && caret === at && 'is-drop-before', at >= 0 && caret === rest.length && at === rest.length - 1 && 'is-drop-after')}
          onPointerDown={(e) => startPointer(e, id)}
          onClick={() => clickItem(id, row)}
          onContextMenu={(e) => e.preventDefault()}>
          {showNames
            ? <><span className="hub-tier-board__art">{renderItem(id)}</span><span className="hub-tier-board__caption">{itemLabel(id)}</span></>
            : renderItem(id)}
        </button>
      );
    });
  };

  const setRows = (next: TierRow[]) => onRowsChange?.(next);
  const nameRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const format = (row: TierRow, mark: string) => {
    const input = nameRefs.current[row.id];
    if (!input) return;
    const next = toggleMark(input, mark);
    if (next.value.length > TIER_LABEL_MAX) return;
    setRows(updateTierRow(rows, row.id, { label: next.value }));
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(next.start, next.end);
    });
  };
  const remove = (row: TierRow) => {
    if (!row.items.length || window.confirm(l.removeConfirm(tierLabelText(row.label), row.items.length))) setRows(removeTierRow(rows, row.id));
  };

  return (
    <div ref={rootRef} className={cx('hub-tier-board', showNames && 'hub-tier-board--names', editing && 'hub-tier-board--editing', drag && 'is-dragging', className)}
      onKeyDown={(e) => { if (e.key === 'Escape') setSelected(null); }}>
      <div className="hub-tier-board__bar">
        <p className="hub-tier-board__hint">{l.hint}</p>
        {onRowsChange && (
          <span className="hub-tier-board__actions">
            {editing && <button type="button" className="hub-btn hub-btn--sm" onClick={() => setRows(addTierRow(rows))}>{l.addRow}</button>}
            <button type="button" className="hub-btn hub-btn--sm" aria-pressed={editing}
              onClick={() => setEditing(!editing)}>
              {editing ? l.doneEditing : l.editRows}
            </button>
          </span>
        )}
      </div>
      <div className="hub-tier-board__rows">
        {rows.map((row, i) => (
          <div key={row.id} data-tier-zone={row.id} onClick={clickZone(row.id)}
            className={cx('hub-tier-board__row', over?.row === row.id && 'is-over')}>
            {editing ? (
              <div className="hub-tier-board__edit" style={{ borderLeftColor: row.color }}>
                <input type="color" className="hub-tier-board__color" value={row.color} aria-label={l.rowColor}
                  onChange={(e) => setRows(updateTierRow(rows, row.id, { color: e.target.value }))} />
                <input type="text" className="hub-input hub-tier-board__name" value={row.label} maxLength={TIER_LABEL_MAX}
                  aria-label={l.rowName} placeholder={l.rowName} ref={(el) => { nameRefs.current[row.id] = el; }}
                  onChange={(e) => setRows(updateTierRow(rows, row.id, { label: e.target.value }))} />
                <span className="hub-tier-board__marks" role="group" aria-label={l.format}>
                  {MARK_BUTTONS.map(([mark, key]) => (
                    <button key={key} type="button" className={cx('hub-btn hub-btn--sm hub-btn--ghost', `is-${key}`)}
                      aria-label={l[key]} title={`${l[key]} (${mark}…${mark})`}
                      onMouseDown={(e) => e.preventDefault()} onClick={() => format(row, mark)}>{MARK_GLYPH[key]}</button>
                  ))}
                </span>
                <button type="button" className="hub-btn hub-btn--sm hub-btn--ghost" aria-label={l.moveUp} title={l.moveUp}
                  disabled={i === 0} onClick={() => setRows(shiftTierRow(rows, row.id, -1))}>↑</button>
                <button type="button" className="hub-btn hub-btn--sm hub-btn--ghost" aria-label={l.moveDown} title={l.moveDown}
                  disabled={i === rows.length - 1} onClick={() => setRows(shiftTierRow(rows, row.id, 1))}>↓</button>
                <button type="button" className="hub-btn hub-btn--sm hub-btn--ghost" aria-label={l.removeRow} title={l.removeRow}
                  onClick={() => remove(row)}>✕</button>
              </div>
            ) : (
              <button type="button" className="hub-tier-board__label" style={{ background: row.color }}
                aria-label={selected ? l.moveHere(tierLabelText(row.label)) : tierLabelText(row.label)} onClick={() => moveSelected(row.id)}>
                <TierLabel text={row.label} />
              </button>
            )}
            <div className={cx('hub-tier-board__zone', over?.row === row.id && !row.items.some((x) => x !== drag?.id) && 'is-drop-empty')}>
              {items(row.id)}
            </div>
          </div>
        ))}
      </div>
      <section data-tier-zone={POOL} onClick={clickZone(null)}
        className={cx('hub-tier-board__pool', over && over.row === null && 'is-over')}>
        <div className="hub-tier-board__pool-head">
          <button type="button" className="hub-tier-board__pool-title"
            aria-label={selected ? l.moveHere(l.unranked) : undefined} onClick={() => moveSelected(null)}>
            {l.unranked} <span className="hub-tier-board__count">{pool.length}</span>
          </button>
          {poolTools && <div className="hub-tier-board__tools">{poolTools}</div>}
        </div>
        <div className="hub-tier-board__zone hub-tier-board__zone--pool">
          {pool.length ? items(null) : <p className="hub-tier-board__empty">{l.empty}</p>}
        </div>
      </section>
      <div className="hub-visually-hidden" aria-live="polite">{selected ? l.selected(itemLabel(selected)) : ''}</div>
      {drag && typeof document !== 'undefined' && createPortal(
        <div ref={ghostRef} className="hub-tier-board__ghost" aria-hidden
          style={{ width: drag.w, height: drag.h, transform: `translate(${drag.x}px, ${drag.y}px)` }}>
          {renderItem(drag.id)}
        </div>,
        document.body,
      )}
    </div>
  );
}
