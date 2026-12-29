import { useId, useSyncExternalStore } from 'react';
import type { HubMenuGroup } from './HubBar.js';
import { NAV_ICONS, NavIcon } from './navIcons.js';
import { plainLink, type RenderLink } from './page.js';
import { createSetting } from './persist.js';

export interface HubSidebarLabels {
  /** Name of the sidebar's navigation landmark. */
  nav: string;
  collapse: string;
  expand: string;
}

const DEFAULT_LABELS: HubSidebarLabels = { nav: 'Sections', collapse: 'Collapse sidebar', expand: 'Expand sidebar' };

/**
 * The reader's choice, kept per browser: collapsed, expanded, or `null` before the first use of the toggle, when the
 * window's width decides. One key for every site: a reader who wants icons only wants them everywhere.
 */
export const sidebarCollapsed = createSetting<boolean | null>({
  key: 'hub.sidebar.collapsed',
  initial: null,
  sanitize: (raw) => (typeof raw === 'boolean' ? raw : null),
});

/** Folded groups by their `fold` id, kept per browser. */
export const sidebarFolded = createSetting<Record<string, true>>({
  key: 'hub.sidebar.folded',
  initial: {},
  sanitize: (raw) => (raw && typeof raw === 'object'
    ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([, v]) => v === true).map(([k]) => [k, true as const]))
    : {}),
});

const COLLAPSED_ATTR = 'data-hub-sidebar';
/** Narrower windows start with the rail collapsed. */
const NARROW = '(max-width: 79.99em)';

const isCollapsed = () => sidebarCollapsed.get() ?? Boolean(window.matchMedia?.(NARROW).matches);

function subscribeCollapsed(onChange: () => void) {
  const update = () => {
    if (isCollapsed()) document.documentElement.setAttribute(COLLAPSED_ATTR, 'collapsed');
    else document.documentElement.removeAttribute(COLLAPSED_ATTR);
    onChange();
  };
  const narrow = window.matchMedia?.(NARROW);
  const unsubscribe = sidebarCollapsed.subscribe(update);
  narrow?.addEventListener('change', update);
  update();
  return () => {
    unsubscribe();
    narrow?.removeEventListener('change', update);
  };
}

/**
 * Inline this in `<head>` on server-rendered or prerendered sites: it marks `<html>` before the first paint, so a
 * collapsed rail does not paint wide and then shrink when the page hydrates.
 */
export const sidebarInitScript = `(function(){var c=null;try{var r=JSON.parse(localStorage.getItem('hub.sidebar.collapsed'));if(r&&typeof r==='object')r=r.data;if(typeof r==='boolean')c=r}catch(e){}if(c===null)c=!!window.matchMedia&&matchMedia('${NARROW}').matches;if(c)document.documentElement.setAttribute('${COLLAPSED_ATTR}','collapsed')})()`;

const PanelIcon = NAV_ICONS.sidebar;

/**
 * The site's sections as a left rail, at every width from 768px (phones have the bar's menu drawer). Uses the same
 * groups as that drawer. Until the reader uses the toggle it is collapsed below 1280px and expanded from there.
 * Collapsed, it shows icons only: the names stay in the page for screen readers and show as a tooltip on hover.
 */
export function HubSidebar({ groups, renderLink = plainLink, labels, className }: {
  groups: HubMenuGroup[];
  renderLink?: RenderLink;
  labels?: Partial<HubSidebarLabels>;
  className?: string;
}) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const collapsed = useSyncExternalStore(subscribeCollapsed, isCollapsed, () => false);
  const [folded, setFolded] = sidebarFolded.use();
  const navId = useId();
  return (
    <aside className={className ? `hub-sidebar ${className}` : 'hub-sidebar'} data-collapsed={collapsed ? 'true' : 'false'}>
      <nav id={navId} className="hub-sidebar__nav" aria-label={l.nav}>
        {groups.map((g, i) => {
          const canFold = Boolean(g.fold) && !collapsed;
          const isFolded = canFold && Boolean(folded[g.fold!]);
          const items = isFolded ? g.items.filter((item) => item.active) : g.items;
          const listId = `${navId}-g${i}`;
          return (
            <div key={i} className="hub-sidebar__group">
              {g.title && (canFold ? (
                <button type="button" className="hub-sidebar__title hub-sidebar__fold" aria-expanded={!isFolded} aria-controls={listId}
                  onClick={() => setFolded((f) => {
                    const next = { ...f };
                    if (next[g.fold!]) delete next[g.fold!];
                    else next[g.fold!] = true;
                    return next;
                  })}>
                  <span>{g.title}</span>
                  <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true" className="hub-sidebar__chevron">
                    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : <div className="hub-sidebar__title">{g.title}</div>)}
              <ul id={listId} className="hub-sidebar__list">
                {items.map((item) => {
                  const hasBadge = item.badge !== undefined && item.badge !== null && item.badge !== false;
                  return (
                    <li key={item.href}>
                      {renderLink({
                        href: item.href,
                        className: 'hub-sidebar__link',
                        'aria-current': item.active ? 'page' : undefined,
                        title: collapsed && typeof item.label === 'string' ? item.label : undefined,
                        children: (
                          <>
                            <span className="hub-sidebar__icon" aria-hidden="true">
                              {item.icon
                                ? <NavIcon name={item.icon} />
                                : <span className="hub-sidebar__letter">{typeof item.label === 'string' ? item.label.slice(0, 1) : '•'}</span>}
                              {hasBadge && <span className="hub-sidebar__dot" />}
                            </span>
                            <span className="hub-sidebar__label">{item.label}</span>
                            {hasBadge && <span className="hub-badge hub-badge--accent hub-sidebar__badge" aria-label={item.badgeLabel}>{item.badge}</span>}
                          </>
                        ),
                      })}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="hub-sidebar__foot">
        <button type="button" className="hub-sidebar__toggle" aria-controls={navId}
          title={collapsed ? l.expand : undefined} onClick={() => sidebarCollapsed.set(!collapsed)}>
          <span className="hub-sidebar__icon" aria-hidden="true"><PanelIcon /></span>
          <span className="hub-sidebar__label">{collapsed ? l.expand : l.collapse}</span>
        </button>
      </div>
    </aside>
  );
}
