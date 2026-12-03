import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface EntityPreviewProps<T> {
  /** The preview key for a link, or null for links that get none (`/units/12` -> `unit:12`). */
  match: (url: URL, link: HTMLAnchorElement) => string | null;
  /** The data for a key; null shows nothing. Each key loads once per page. */
  load: (key: string) => Promise<T | null>;
  render: (data: T, key: string) => ReactNode;
  /** Wait before showing, so a pointer passing over a list opens nothing. */
  delay?: number;
  loadingLabel?: string;
}

interface Shown<T> { key: string; link: HTMLAnchorElement; data: T | null | undefined }

const WIDTH = 300;
const GAP = 8;

/**
 * A small card for any site link that names an entity (unit, item, enemy, stage), shown on mouse hover or keyboard
 * focus. Mount it once; it finds the links itself, so no link has to change. Touch screens get nothing: a tap
 * still just opens the page.
 */
export function EntityPreview<T>({ match, load, render, delay = 350, loadingLabel = 'Loading…' }: EntityPreviewProps<T>) {
  const [shown, setShown] = useState<Shown<T> | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, Promise<T | null>>());
  const results = useRef(new Map<string, T | null>());
  const showTimer = useRef<number>();
  const hideTimer = useRef<number>();
  const fns = useRef({ match, load });
  fns.current = { match, load };
  const id = useId();

  useEffect(() => {
    // What asked for the card, and whether one is on screen: focusing a link scrolls it into view, and that
    // scroll must not cancel the card the focus asked for.
    let source: 'pointer' | 'focus' = 'pointer';
    let visible = false;
    const clear = () => { window.clearTimeout(showTimer.current); window.clearTimeout(hideTimer.current); };
    const hide = (now = false) => {
      window.clearTimeout(showTimer.current);
      window.clearTimeout(hideTimer.current);
      if (now) { visible = false; setShown(null); }
      else hideTimer.current = window.setTimeout(() => { visible = false; setShown(null); }, 150);
    };
    const keyOf = (a: HTMLAnchorElement): string | null => {
      if (a.closest('.hub-preview')) return null;
      try {
        const url = new URL(a.href, window.location.href);
        if (url.origin !== window.location.origin) return null;
        return fns.current.match(url, a);
      } catch { return null; }
    };
    const enter = (a: HTMLAnchorElement, from: 'pointer' | 'focus') => {
      const key = keyOf(a);
      if (!key) return;
      clear();
      source = from;
      showTimer.current = window.setTimeout(() => {
        // The link may be gone by now (a click opened its page): a card for it would sit at the window's corner.
        if (!a.isConnected) return;
        visible = true;
        let p = cache.current.get(key);
        if (!p) {
          p = fns.current.load(key).catch(() => null);
          cache.current.set(key, p);
          p.then((d) => { results.current.set(key, d); setShown((s) => (s && s.key === key && s.data !== d ? { ...s, data: d } : s)); });
        }
        setShown({ key, link: a, data: results.current.has(key) ? results.current.get(key) : undefined });
      }, delay);
    };
    const linkFrom = (t: EventTarget | null) => (t instanceof Element ? t.closest('a[href]') as HTMLAnchorElement | null : null);
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (e.target instanceof Element && e.target.closest('.hub-preview')) { clear(); return; }
      const a = linkFrom(e.target);
      if (a) enter(a, 'pointer');
    };
    const onOut = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const from = e.target instanceof Element ? e.target.closest('a[href], .hub-preview') : null;
      const to = e.relatedTarget instanceof Element ? e.relatedTarget.closest('a[href], .hub-preview') : null;
      if (from && from !== to) hide();
    };
    // Only keyboard focus opens a card: a mouse click focuses its link too, and that page is already opening.
    const onFocus = (e: FocusEvent) => {
      const a = linkFrom(e.target);
      if (!a) { hide(true); return; }
      let keyboard = true;
      try { keyboard = a.matches(':focus-visible'); } catch { /* no :focus-visible: treat as keyboard */ }
      if (keyboard) enter(a, 'focus');
    };
    // Following a link (click or Enter) closes the card and drops a pending one.
    const onClick = (e: MouseEvent) => { if (linkFrom(e.target)) hide(true); };
    const onBlur = () => hide(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(true); };
    const onDown = () => hide(true);
    // A card on screen goes on scroll (its link moved); a card still pending from focus waits out the focus scroll.
    const onScroll = () => { if (visible || source === 'pointer') hide(true); };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onClick, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('popstate', onBlur);
    return () => {
      clear();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('popstate', onBlur);
    };
  }, [delay]);

  // Ties the card to its link for screen readers while it shows.
  const described = shown && shown.data !== null ? shown.link : null;
  useEffect(() => {
    if (!described) return;
    const before = described.getAttribute('aria-describedby');
    described.setAttribute('aria-describedby', before ? `${before} ${id}` : id);
    return () => { if (before) described.setAttribute('aria-describedby', before); else described.removeAttribute('aria-describedby'); };
  }, [described, id]);

  // Below the link, or above it when there is no room; never past the window's edges. Keyed on the link and on
  // whether the data has arrived (the card's height changes then), not on the state object: a new object with the
  // same content must not run this again, or setting the position would re-render it forever.
  const link = shown?.link ?? null;
  const ready = shown ? shown.data !== undefined : false;
  useIsoLayoutEffect(() => {
    if (!link || !card.current) { setPos(null); return; }
    if (!link.isConnected) { setShown(null); return; }
    const r = link.getBoundingClientRect();
    const h = card.current.offsetHeight;
    const left = Math.max(GAP, Math.min(r.left, window.innerWidth - WIDTH - GAP));
    const below = r.bottom + GAP;
    const top = below + h > window.innerHeight - GAP && r.top - GAP - h > GAP ? r.top - GAP - h : below;
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
  }, [link, ready]);

  if (!shown || shown.data === null || typeof document === 'undefined') return null;
  return createPortal(
    <div ref={card} id={id} role="tooltip" className="hub-preview"
      style={{ width: WIDTH, left: pos?.left ?? -9999, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}>
      {shown.data === undefined ? <div className="hub-preview__loading">{loadingLabel}</div> : render(shown.data, shown.key)}
    </div>,
    document.body,
  );
}

/** The usual card body: art on the left, a title, a subtitle, and a few label/value facts. */
export function PreviewCard({ art, title, subtitle, badges, facts, note }: {
  art?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  badges?: ReactNode;
  facts?: [label: ReactNode, value: ReactNode][];
  note?: ReactNode;
}) {
  return (
    <div className="hub-preview__card">
      <div className="hub-preview__head">
        {art && <div className="hub-preview__art">{art}</div>}
        <div className="hub-preview__titles">
          <div className="hub-preview__title">{title}</div>
          {subtitle && <div className="hub-preview__subtitle">{subtitle}</div>}
          {badges && <div className="hub-preview__badges">{badges}</div>}
        </div>
      </div>
      {facts && facts.length > 0 && (
        <dl className="hub-preview__facts">
          {facts.map(([k, v], i) => (
            <div key={i} className="hub-preview__fact"><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      )}
      {note && <div className="hub-preview__note">{note}</div>}
    </div>
  );
}
