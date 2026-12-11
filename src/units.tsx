import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { FilterChip } from './components.js';
import { textMatch } from './filters.js';
import { plainLink, type RenderLink } from './page.js';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

export type UnitDensity = 'row' | 'portrait' | 'icon';

export interface UnitTileProps {
  density?: UnitDensity;
  href?: string;
  art?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  id?: ReactNode;
  // Overlays on the art: top-left, top-right, bottom-right.
  start?: ReactNode;
  end?: ReactNode;
  corner?: ReactNode;
  badges?: ReactNode;
  owned?: boolean;
  // Hover border colour, e.g. the unit's element.
  accent?: string;
  active?: boolean;
  renderLink?: RenderLink;
  labels?: { owned?: string };
  className?: string;
  /**
   * The unit's rank drawn as a frame around the art, with a glow in its colour behind the picture. Colours come from
   * the site's data constants. Leave `frame` out for art that already carries the game's own frame: then only the
   * glow shows.
   */
  tier?: UnitTier;
  /** Portrait density: the name and `meta` sit on the art, so the picture fills the card. */
  textOnArt?: boolean;
  /** Portrait density: the art's aspect ratio as CSS (`'3 / 4'`); defaults to square. */
  artRatio?: string;
  /** One short row of small icons or marks under the title (element, role, stars). */
  meta?: ReactNode;
  /** Tooltip for the whole tile: details that are not on its face. */
  hint?: string;
  /** A small tag beside the title (never on the art): a unit released lately (`new`) or not out yet (`upcoming`). */
  flag?: UnitFlag;
}

export interface UnitFlag {
  kind: 'new' | 'upcoming';
  /** The tag's text ("New", "Upcoming"). */
  label: ReactNode;
  /** Tooltip, e.g. the release date. */
  title?: string;
}

export interface UnitTier {
  /** CSS background for the 2px frame: a colour or a gradient. */
  frame?: string;
  /** The glow colour behind and around the art. */
  glow: string;
  /** 0 to 1; rarer units glow more. Defaults to 0.3. */
  strength?: number;
  /** A slowly turning frame for the top tier; still when motion is reduced. */
  shine?: boolean;
}

// One unit card at three densities: row for long catalogues, portrait for art-first rosters, icon for compact grids.
export function UnitTile({
  density = 'row', href, art, title, subtitle, id, start, end, corner, badges, owned, accent, active,
  renderLink = plainLink, labels, className, tier, textOnArt, artRatio, meta, hint, flag,
}: UnitTileProps) {
  const onArt = Boolean(textOnArt) && density === 'portrait';
  const ownedMark = owned ? <span className="hub-unit-tile__owned" title={labels?.owned ?? 'Owned'}>✓</span> : null;
  const overlays = (
    <>
      {start && <span className="hub-unit-tile__start">{start}</span>}
      {(end || ownedMark) && <span className="hub-unit-tile__end">{end}{ownedMark}</span>}
      {corner && <span className="hub-unit-tile__corner">{corner}</span>}
    </>
  );
  // Sits beside the title, never on the art, so it hides none of the picture.
  const flagMark = flag
    ? <span className={`hub-unit-tile__flag hub-unit-tile__flag--${flag.kind}`} title={flag.title}>{flag.label}</span>
    : null;
  const body = density === 'row'
    ? (
      <>
        {art && <span className="hub-unit-tile__art">{art}{overlays}</span>}
        <span className="hub-unit-tile__text">
          <span className="hub-unit-tile__head">
            <span className="hub-unit-tile__title">{title}</span>
            {flagMark}
            {id !== undefined && <span className="hub-unit-tile__id">{id}</span>}
          </span>
          {subtitle && <span className="hub-unit-tile__subtitle">{subtitle}</span>}
          {meta && <span className="hub-unit-tile__meta">{meta}</span>}
          {badges && <span className="hub-unit-tile__badges">{badges}</span>}
        </span>
      </>
    )
    : (
      <>
        <span className="hub-unit-tile__art">{art}{overlays}</span>
        <span className="hub-unit-tile__text">
          {flagMark
            ? <span className="hub-unit-tile__head"><span className="hub-unit-tile__title">{title}</span>{flagMark}</span>
            : <span className="hub-unit-tile__title">{title}</span>}
          {density === 'portrait' && (subtitle || !onArt) && <span className="hub-unit-tile__subtitle">{subtitle}</span>}
          {density === 'portrait' && meta && <span className="hub-unit-tile__meta">{meta}</span>}
          {density === 'portrait' && (badges || id !== undefined) && (
            <span className="hub-unit-tile__foot">
              {badges && <span className="hub-unit-tile__badges">{badges}</span>}
              {id !== undefined && <span className="hub-unit-tile__id">{id}</span>}
            </span>
          )}
        </span>
      </>
    );
  const cls = cx(
    'hub-unit-tile', `hub-unit-tile--${density}`, active && 'hub-unit-tile--active', owned && 'hub-unit-tile--owned',
    tier && 'hub-unit-tile--tiered', tier?.shine && tier.frame && 'hub-unit-tile--shine', onArt && 'hub-unit-tile--text-on-art',
    className,
  );
  const vars: Record<string, string> = {};
  if (accent) vars['--hub-unit-tile-accent'] = accent;
  if (tier) {
    if (tier.frame) vars['--hub-unit-tile-frame'] = tier.frame;
    else vars['--hub-unit-tile-frame-width'] = '0px';
    vars['--hub-unit-tile-glow'] = tier.glow;
    vars['--hub-unit-tile-strength'] = String(Math.min(1, Math.max(0, tier.strength ?? 0.3)));
  }
  if (artRatio && density === 'portrait') vars['--hub-unit-tile-ratio'] = artRatio;
  const style = Object.keys(vars).length ? (vars as CSSProperties) : undefined;
  const box = <span className="hub-unit-tile__box" style={style}>{body}</span>;
  if (!href) return <div className={cls} title={hint}>{box}</div>;
  return <Fragment>{renderLink({ href, className: cls, title: hint, children: box })}</Fragment>;
}

export function UnitGrid({ density = 'row', children, className }: { density?: UnitDensity; children: ReactNode; className?: string }) {
  return <div className={cx('hub-unit-grid', `hub-unit-grid--${density}`, className)}>{children}</div>;
}

export interface InfoRow {
  label: ReactNode;
  value: ReactNode;
}

// The side card of a unit page: art, a variant switch, label/value rows, then any footer content.
export function InfoBox({ art, artHeight, variants, rows = [], accent, children, className }: {
  art?: ReactNode;
  artHeight?: string | number;
  variants?: ReactNode;
  rows?: readonly InfoRow[];
  accent?: string;
  children?: ReactNode;
  className?: string;
}) {
  const style = accent ? ({ '--hub-infobox-accent': accent } as CSSProperties) : undefined;
  return (
    <aside className={cx('hub-infobox', accent && 'hub-infobox--accent', className)} style={style}>
      {art && <div className="hub-infobox__art" style={artHeight !== undefined ? { height: artHeight } : undefined}>{art}</div>}
      {variants && <div className="hub-infobox__variants">{variants}</div>}
      {rows.length > 0 && (
        <dl className="hub-infobox__rows">
          {rows.map((row, i) => (
            <div key={i} className="hub-infobox__row"><dt>{row.label}</dt><dd>{row.value}</dd></div>
          ))}
        </dl>
      )}
      {children && <div className="hub-infobox__footer">{children}</div>}
    </aside>
  );
}

export interface ChipSearchOption {
  value: string;
  label: ReactNode;
  // Matched by the search box; defaults to the label when it is a string.
  text?: string;
  count?: number;
}

// A filter row for 100+ options: chosen chips first, then the top matches of a search box.
export function ChipSearch({ options, selected, onToggle, placeholder = 'Search', limit = 12, label, className }: {
  options: readonly ChipSearchOption[];
  selected: readonly string[];
  onToggle: (value: string) => void;
  placeholder?: string;
  limit?: number;
  label?: string;
  className?: string;
}) {
  const [query, setQuery] = useState('');
  const picked = useMemo(() => new Set(selected), [selected]);
  const shown = useMemo(() => {
    const text = (o: ChipSearchOption) => o.text ?? (typeof o.label === 'string' ? o.label : o.value);
    const chosen = options.filter((o) => picked.has(o.value));
    const rest = options.filter((o) => !picked.has(o.value) && (!query || textMatch(query, [text(o)])));
    return [...chosen, ...rest.slice(0, limit)];
  }, [options, picked, query, limit]);
  return (
    <div className={cx('hub-chip-search', className)}>
      <input type="search" className="hub-input hub-chip-search__input" value={query} placeholder={placeholder}
        aria-label={label ?? placeholder} onChange={(e) => setQuery(e.target.value)} />
      {shown.map((o) => (
        <FilterChip key={o.value} active={picked.has(o.value)} count={o.count} onClick={() => onToggle(o.value)}>{o.label}</FilterChip>
      ))}
    </div>
  );
}
