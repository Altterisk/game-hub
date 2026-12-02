// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HomeHero, SectionHead, SectionTiles } from '../src/home';
import type { RenderLink } from '../src/page';

afterEach(cleanup);

const routed: RenderLink = ({ href, ...rest }) => <a href={`#route${href}`} data-routed="" {...rest} />;

describe('HomeHero', () => {
  it('renders the scene, the one h1 and the quick links through the site router', () => {
    const { container } = render(
      <HomeHero scene={{ src: '/bg.webp', pos: 'center 30%' }} eyebrow="Game" title="Site" sub="About"
        links={[{ href: '/units', label: 'Units' }, { href: '/events', label: 'Events' }]} linksLabel="Sections" renderLink={routed} />,
    );
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Site');
    expect(container.querySelector('.hub-hero__art')?.getAttribute('src')).toBe('/bg.webp');
    expect((container.querySelector('.hub-hero') as HTMLElement).style.getPropertyValue('--hub-hero-pos')).toBe('center 30%');
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    const links = nav.querySelectorAll('a.hub-glass-chip');
    expect([...links].map((a) => a.getAttribute('href'))).toEqual(['#route/units', '#route/events']);
    expect(container.querySelector('.hub-hero--chara')).toBeNull();
  });

  it('adds the character layer, and drops only that layer when all its sources fail', () => {
    const { container } = render(<HomeHero scene={{ src: '/bg.webp', soft: true }} chara={{ src: ['/a.png', '/b.png'] }} title="Site" />);
    expect(container.querySelector('.hub-hero--soft.hub-hero--chara')).not.toBeNull();
    const chara = () => container.querySelector('.hub-hero__chara');
    expect(chara()?.getAttribute('src')).toBe('/a.png');
    fireEvent.error(chara()!);
    expect(chara()?.getAttribute('src')).toBe('/b.png');
    fireEvent.error(chara()!);
    expect(chara()).toBeNull();
    expect(container.querySelector('.hub-hero__art')).not.toBeNull();
  });

  it('tries the next scene source when one fails', () => {
    const { container } = render(<HomeHero scene={{ src: ['/event.webp', '/default.webp'] }} title="Site" />);
    fireEvent.error(container.querySelector('.hub-hero__art')!);
    expect(container.querySelector('.hub-hero__art')?.getAttribute('src')).toBe('/default.webp');
  });
});

describe('SectionHead', () => {
  it('renders the label, note and "all" link at the chosen level', () => {
    const { container } = render(<SectionHead title="Now running" note="JST" more={{ href: '/events', label: 'All ›' }} level={3} renderLink={routed} />);
    expect(container.querySelector('.hub-section-head > h3')?.textContent).toBe('Now running');
    expect(container.querySelector('.hub-section-head__note')?.textContent).toBe('JST');
    expect(container.querySelector('a.hub-section-head__more')?.getAttribute('href')).toBe('#route/events');
  });
});

describe('SectionTiles', () => {
  it('gives every card its picture, fit and position', () => {
    const { container } = render(
      <SectionTiles renderLink={routed} items={[
        { href: '/units', title: 'Units', desc: 'All units', count: '412 units', art: { src: '/u.webp', pos: 'center 15%' } },
        { href: '/events', title: 'Events', art: { src: ['/missing.webp', '/logo.webp'], fit: 'contain' } },
      ]} />,
    );
    const tiles = container.querySelectorAll('a.hub-art-tile');
    expect(tiles).toHaveLength(2);
    expect(tiles[0].getAttribute('href')).toBe('#route/units');
    const art0 = tiles[0].querySelector('.hub-art-tile__art') as HTMLElement;
    expect(art0.getAttribute('src')).toBe('/u.webp');
    expect(art0.style.getPropertyValue('--hub-art-pos')).toBe('center 15%');
    expect(tiles[0].querySelector('.hub-art-tile__count')?.textContent).toBe('412 units');
    expect(tiles[1].className).toContain('hub-art-tile--contain');
    fireEvent.error(tiles[1].querySelector('.hub-art-tile__art')!);
    expect(tiles[1].querySelector('.hub-art-tile__art')?.getAttribute('src')).toBe('/logo.webp');
  });

  it('requires art on every card at the type level', () => {
    // @ts-expect-error a card without art does not type-check
    const items: Parameters<typeof SectionTiles>[0]['items'] = [{ href: '/dps', title: 'DPS' }];
    expect(items).toHaveLength(1);
  });
});
