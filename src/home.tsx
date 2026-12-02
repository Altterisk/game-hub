import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { FallbackImage } from './components.js';
import { plainLink, type RenderLink } from './page.js';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
const list = (src: string | readonly string[]) => (typeof src === 'string' ? [src] : src);
const artPos = (pos?: string) => (pos ? ({ '--hub-art-pos': pos } as CSSProperties) : undefined);

/** A picture: one URL, or several tried in order. End the list with a file the site ships, so it never ends blank. */
export type ArtSource = string | readonly string[];

export interface HomeHeroLink {
  href: string;
  label: ReactNode;
}

export interface HomeHeroProps {
  /** The scene behind everything: a cutscene still, or a story background or stage map. */
  scene: { src: ArtSource; /** CSS object-position */ pos?: string; /** Blur a small source (under ~900px wide). */ soft?: boolean };
  /** A unit standing in the scene on the right, when the scene is a background rather than a full still. */
  chara?: { src: ArtSource; alt?: string };
  /** The game's title, above the site name. */
  eyebrow?: ReactNode;
  /** The site name: the page's only h1. */
  title: ReactNode;
  sub?: ReactNode;
  /** Quick links to the most used sections (up to about 7). */
  links?: HomeHeroLink[];
  /** Name of the links' navigation landmark. */
  linksLabel?: string;
  renderLink?: RenderLink;
  className?: string;
}

/** The top of a site's home page: the game's art, the site name, and the main sections one tap away. */
export function HomeHero({ scene, chara, eyebrow, title, sub, links, linksLabel = 'Sections', renderLink = plainLink, className }: HomeHeroProps) {
  return (
    <header
      className={cx('hub-hero', scene.soft && 'hub-hero--soft', chara && 'hub-hero--chara', className)}
      style={scene.pos ? ({ '--hub-hero-pos': scene.pos } as CSSProperties) : undefined}
    >
      <FallbackImage className="hub-hero__art" srcs={list(scene.src)} alt="" loading="eager" missing={null} />
      {chara && <FallbackImage className="hub-hero__chara" srcs={list(chara.src)} alt={chara.alt ?? ''} loading="eager" missing={null} />}
      <div className="hub-hero__body">
        {eyebrow && <p className="hub-hero__eyebrow">{eyebrow}</p>}
        <h1 className="hub-hero__title">{title}</h1>
        {sub && <p className="hub-hero__sub">{sub}</p>}
        {links && links.length > 0 && (
          <nav className="hub-hero__links" aria-label={linksLabel}>
            {links.map((l) => (
              <Fragment key={l.href}>{renderLink({ href: l.href, className: 'hub-glass-chip', children: l.label })}</Fragment>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}

/** A home page block's heading: a small label, an optional one-line note and an "all ›" link. */
export function SectionHead({ title, note, more, level = 2, renderLink = plainLink, className }: {
  title: ReactNode;
  note?: ReactNode;
  more?: { href: string; label: ReactNode };
  level?: 2 | 3;
  renderLink?: RenderLink;
  className?: string;
}) {
  const H = level === 3 ? 'h3' : 'h2';
  return (
    <div className={cx('hub-section-head', className)}>
      <H>{title}</H>
      {note && <span className="hub-section-head__note">{note}</span>}
      {more && renderLink({ href: more.href, className: 'hub-section-head__more', children: more.label })}
    </div>
  );
}

export interface SectionTileArt {
  src: ArtSource;
  /** `contain` for a picture that must not be cropped (a logo, a pixel sprite). */
  fit?: 'cover' | 'contain';
  /** CSS object-position; `center 15%` keeps a standing unit's face in frame. */
  pos?: string;
}

export interface SectionTile {
  href: string;
  title: ReactNode;
  desc?: ReactNode;
  /** A live count shown under the text ("412 units"). */
  count?: ReactNode;
  /** Required: every card shows a picture. Fill order: a cutscene, the game's key art, then a unit. */
  art: SectionTileArt;
}

/** Every section of the site as a card with its own picture. `art` is required, so no card can ship empty. */
export function SectionTiles({ items, renderLink = plainLink, className }: {
  items: SectionTile[];
  renderLink?: RenderLink;
  className?: string;
}) {
  return (
    <div className={cx('hub-art-grid', className)}>
      {items.map((t) => (
        <Fragment key={t.href}>
          {renderLink({
            href: t.href,
            className: cx('hub-art-tile', t.art.fit === 'contain' && 'hub-art-tile--contain'),
            children: (
              <>
                <FallbackImage className="hub-art-tile__art" srcs={list(t.art.src)} alt="" style={artPos(t.art.pos)} missing={null} />
                <span className="hub-art-tile__title">{t.title}</span>
                {t.desc && <span className="hub-art-tile__desc">{t.desc}</span>}
                {t.count && <span className="hub-art-tile__count">{t.count}</span>}
              </>
            ),
          })}
        </Fragment>
      ))}
    </div>
  );
}
