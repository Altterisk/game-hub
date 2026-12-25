import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { plainLink, type RenderLink } from './page.js';

/*
 * Walking a filtered list from a unit page. The list page records the order it shows (after filters and sort) under
 * a key; the unit page reads it to offer previous / next and a way back. Kept in sessionStorage: one tab, gone when
 * the tab closes, so an old order never leaks into a new visit.
 */

interface ListContext {
  ids: string[];
  /** The list's own address with its filters, to go back to. */
  href: string;
  /** Scroll position when the reader left the list. */
  scroll?: number;
}

const PREFIX = 'hub.list.';
/** Lists can be long; past this the order is not kept (prev/next simply does not show). */
const MAX_IDS = 5000;

function session(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function readContext(key: string): ListContext | null {
  try {
    const raw = JSON.parse(session()?.getItem(PREFIX + key) ?? 'null') as Partial<ListContext> | null;
    if (!raw || !Array.isArray(raw.ids) || typeof raw.href !== 'string') return null;
    return { ids: raw.ids.map(String), href: raw.href, scroll: typeof raw.scroll === 'number' ? raw.scroll : undefined };
  } catch {
    return null;
  }
}

function writeContext(key: string, ctx: ListContext) {
  try {
    session()?.setItem(PREFIX + key, JSON.stringify(ctx));
  } catch {
    // storage full or blocked: prev/next just does not show
  }
}

/**
 * On the list page: call with the ids in the order shown. Also saves the scroll position when the reader leaves,
 * and puts it back once `ready` (the list has rendered) after a return.
 */
export function useListContext(key: string, ids: readonly (string | number)[], href: string, ready = true) {
  const joined = ids.length <= MAX_IDS ? ids.join('\u0000') : '';
  useEffect(() => {
    if (!joined) return;
    const prev = readContext(key);
    writeContext(key, { ids: joined.split('\u0000'), href, scroll: prev?.href === href ? prev.scroll : undefined });
  }, [key, joined, href]);

  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const ctx = readContext(key);
    if (ctx?.href === href && ctx.scroll) window.scrollTo(0, ctx.scroll);
  }, [key, href, ready]);

  useEffect(() => {
    const save = () => {
      const ctx = readContext(key);
      if (ctx) writeContext(key, { ...ctx, scroll: window.scrollY });
    };
    window.addEventListener('pagehide', save);
    return () => {
      save();
      window.removeEventListener('pagehide', save);
    };
  }, [key]);
}

export interface Neighbors {
  prev?: string;
  next?: string;
  /** 1-based place in the list, and its length. */
  index: number;
  total: number;
  listHref: string;
}

const noop = () => () => {};

/** On the unit page: the units around `id` in the list the reader came from, or null when it came from elsewhere. */
export function useNeighbors(key: string, id: string | number): Neighbors | null {
  // read after mount only: the server render and hydration see no list
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  return useMemo(() => {
    if (!hydrated) return null;
    const ctx = readContext(key);
    if (!ctx) return null;
    const i = ctx.ids.indexOf(String(id));
    if (i < 0) return null;
    return { prev: ctx.ids[i - 1], next: ctx.ids[i + 1], index: i + 1, total: ctx.ids.length, listHref: ctx.href };
  }, [hydrated, key, id]);
}

export interface UnitNeighborsLabels {
  nav: string;
  prev: ReactNode;
  next: ReactNode;
  back: ReactNode;
  of: (index: number, total: number) => ReactNode;
}

const DEFAULT_LABELS: UnitNeighborsLabels = {
  nav: 'Units in this list',
  prev: 'Previous',
  next: 'Next',
  back: 'Back to the list',
  of: (i, n) => `${i} / ${n}`,
};

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Previous / next for a unit page, with ← and → keys (not while typing, in a dialog, or when a control such as a
 * tab row already used the key). Renders nothing when the reader did not come from a list.
 * `navigate` is the site's router push, used by the keys.
 */
export function UnitNeighbors({ listKey, id, hrefFor, titleFor, navigate, renderLink = plainLink, labels, className,
  buttons = true, swipe = false }: {
  listKey: string;
  id: string | number;
  hrefFor: (id: string) => string;
  /** The neighbour's name for the link's tooltip. */
  titleFor?: (id: string) => string | undefined;
  navigate?: (href: string) => void;
  renderLink?: RenderLink;
  labels?: Partial<UnitNeighborsLabels>;
  className?: string;
  /** false: only the way back and the place in the list; the keys (and `swipe`) still move. */
  buttons?: boolean;
  /** A horizontal swipe on a touch screen moves too: right to left is next, left to right previous. */
  swipe?: boolean;
}) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const n = useNeighbors(listKey, id);
  useEffect(() => {
    if (!n || !navigate) return;
    const onKey = (e: KeyboardEvent) => {
      // a control that used the key itself (a tab row, a slider) keeps it
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || typing(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const target = e.key === 'ArrowLeft' ? n.prev : e.key === 'ArrowRight' ? n.next : undefined;
      if (!target) return;
      e.preventDefault();
      navigate(hrefFor(target));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [n, navigate, hrefFor]);
  useEffect(() => {
    if (!n || !navigate || !swipe) return;
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && !swipeOwned(e.target) ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      const t = e.changedTouches[0];
      if (!s || !t || document.querySelector('[aria-modal="true"]')) return;
      const way = swipeDirection(t.clientX - s.x, t.clientY - s.y, e.timeStamp - s.t, window.innerWidth);
      const target = way === 'next' ? n.next : way === 'prev' ? n.prev : undefined;
      if (target) navigate(hrefFor(target));
    };
    const cancel = () => { start = null; };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', cancel);
    };
  }, [n, navigate, hrefFor, swipe]);
  if (!n) return null;
  const cls = ['hub-neighbors', buttons ? '' : 'hub-neighbors--compact', className].filter(Boolean).join(' ');
  return (
    <nav className={cls} aria-label={l.nav}>
      {renderLink({ href: n.listHref, className: 'hub-btn hub-btn--sm hub-btn--ghost hub-neighbors__back', children: <>← {l.back}</> })}
      <span className="hub-neighbors__pos">{l.of(n.index, n.total)}</span>
      {buttons && (n.prev
        ? renderLink({ href: hrefFor(n.prev), className: 'hub-btn hub-btn--sm', title: titleFor?.(n.prev), children: <>‹ {l.prev}</> })
        : <span className="hub-btn hub-btn--sm hub-neighbors__off" aria-disabled="true">‹ {l.prev}</span>)}
      {buttons && (n.next
        ? renderLink({ href: hrefFor(n.next), className: 'hub-btn hub-btn--sm', title: titleFor?.(n.next), children: <>{l.next} ›</> })
        : <span className="hub-btn hub-btn--sm hub-neighbors__off" aria-disabled="true">{l.next} ›</span>)}
    </nav>
  );
}

/**
 * A finished touch as a page swipe: mostly sideways, long enough (a fifth of the screen, at least 60px) and quick
 * (under 700ms), so a scroll, a tap or a slow drag never turns the page.
 */
export function swipeDirection(dx: number, dy: number, ms: number, width: number): 'next' | 'prev' | null {
  if (ms > 700 || Math.abs(dx) < Math.max(60, width / 5) || Math.abs(dy) > Math.abs(dx) / 2) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** A touch that starts on something that uses sideways moves itself: a field, a slider, a canvas, a sideways scroller. */
function swipeOwned(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (/^(INPUT|TEXTAREA|SELECT|CANVAS)$/.test(el.tagName) || (el as HTMLElement).isContentEditable) return true;
    if (el.getAttribute('role') === 'slider' || el.closest('[data-no-swipe]') === el) return true;
    const ox = getComputedStyle(el).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}
