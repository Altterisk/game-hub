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
}

// One unit card at three densities: row for long catalogues, portrait for art-first rosters, icon for compact grids.
export function UnitTile({
  density = 'row', href, art, title, subtitle, id, start, end, corner, badges, owned, accent, active,
  renderLink = plainLink, labels, className,
}: UnitTileProps) {
  const ownedMark = owned ? <span className="hub-unit-tile__owned" title={labels?.owned ?? 'Owned'}>✓</span> : null;
  const overlays = (
    <>
      {start && <span className="hub-unit-tile__start">{start}</span>}
      {(end || ownedMark) && <span className="hub-unit-tile__end">{end}{ownedMark}</span>}
      {corner && <span className="hub-unit-tile__corner">{corner}</span>}
    </>
  );
  const body = density === 'row'
    ? (
      <>
        {art && <span className="hub-unit-tile__art">{art}{overlays}</span>}
        <span className="hub-unit-tile__text">
          <span className="hub-unit-tile__head">
            <span className="hub-unit-tile__title">{title}</span>
            {id !== undefined && <span className="hub-unit-tile__id">{id}</span>}
          </span>
          {subtitle && <span className="hub-unit-tile__subtitle">{subtitle}</span>}
          {badges && <span className="hub-unit-tile__badges">{badges}</span>}
        </span>
      </>
    )
    : (
      <>
        <span className="hub-unit-tile__art">{art}{overlays}</span>
        <span className="hub-unit-tile__text">
          <span className="hub-unit-tile__title">{title}</span>
          {density === 'portrait' && <span className="hub-unit-tile__subtitle">{subtitle}</span>}
          {density === 'portrait' && (badges || id !== undefined) && (
            <span className="hub-unit-tile__foot">
              {badges && <span className="hub-unit-tile__badges">{badges}</span>}
              {id !== undefined && <span className="hub-unit-tile__id">{id}</span>}
            </span>
          )}
        </span>
      </>
    );
  const cls = cx('hub-unit-tile', `hub-unit-tile--${density}`, active && 'hub-unit-tile--active', owned && 'hub-unit-tile--owned', className);
  const style = accent ? ({ '--hub-unit-tile-accent': accent } as CSSProperties) : undefined;
  const box = <span className="hub-unit-tile__box" style={style}>{body}</span>;
  if (!href) return <div className={cls}>{box}</div>;
  return <Fragment>{renderLink({ href, className: cls, children: box })}</Fragment>;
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
