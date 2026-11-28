// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListToolbar } from '../src/page';
import { ChipSearch, InfoBox, UnitGrid, UnitTile } from '../src/units';

afterEach(cleanup);

describe('UnitTile', () => {
  it('links through renderLink and carries its density', () => {
    const renderLink = vi.fn(({ href, className, children }) => <a data-router href={href} className={className}>{children}</a>);
    render(<UnitTile density="portrait" href="/units/7" title="Lucia" subtitle="루시아" id="CH0001" renderLink={renderLink} owned />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/units/7');
    expect(link.className).toContain('hub-unit-tile--portrait');
    expect(link.className).toContain('hub-unit-tile--owned');
    expect(screen.getByTitle('Owned')).toBeTruthy();
    expect(screen.getByText('CH0001')).toBeTruthy();
  });

  it('icon density shows only the title under the art', () => {
    render(<UnitTile density="icon" title="Calypso" subtitle="hidden" id="x1" art={<img alt="" />} />);
    expect(screen.queryByText('hidden')).toBeNull();
    expect(screen.queryByText('x1')).toBeNull();
    expect(screen.getByText('Calypso')).toBeTruthy();
  });

  it('passes the accent to the box', () => {
    const { container } = render(<UnitTile title="A" accent="#f00" />);
    expect((container.querySelector('.hub-unit-tile__box') as HTMLElement).style.getPropertyValue('--hub-unit-tile-accent')).toBe('#f00');
  });

  it('grid names its density', () => {
    const { container } = render(<UnitGrid density="icon"><span /></UnitGrid>);
    expect(container.firstElementChild!.className).toBe('hub-unit-grid hub-unit-grid--icon');
  });
});

describe('InfoBox', () => {
  it('renders rows as a description list and skips empty parts', () => {
    const { container } = render(<InfoBox rows={[{ label: 'Rarity', value: 'Gold' }]} />);
    expect(screen.getByText('Rarity').tagName).toBe('DT');
    expect(screen.getByText('Gold').tagName).toBe('DD');
    expect(container.querySelector('.hub-infobox__art')).toBeNull();
    expect(container.querySelector('.hub-infobox__footer')).toBeNull();
  });
});

describe('ChipSearch', () => {
  const options = [
    { value: 'a', label: 'Ayane Sakura', count: 27 },
    { value: 'b', label: 'Tomoyo Kurosawa', count: 19 },
    { value: 'c', label: 'Mikako Komatsu', count: 18 },
  ];

  it('keeps chosen chips, limits the rest, and filters by the search', () => {
    const onToggle = vi.fn();
    render(<ChipSearch options={options} selected={['c']} onToggle={onToggle} limit={1} placeholder="Search voice actors" />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Mikako Komatsu18', 'Ayane Sakura27']);
    fireEvent.change(screen.getByLabelText('Search voice actors'), { target: { value: 'kuro' } });
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Mikako Komatsu18', 'Tomoyo Kurosawa19']);
    fireEvent.click(screen.getByText('Tomoyo Kurosawa'));
    expect(onToggle).toHaveBeenCalledWith('b');
  });
});

describe('ListToolbar sort slot', () => {
  it('places sort between the count and the actions', () => {
    const { container } = render(<ListToolbar count="12 units" sort={<select aria-label="Sort" />} actions={<button type="button">Act</button>} />);
    const end = container.querySelector('.hub-toolbar__end')!;
    expect([...end.children].map((c) => c.className || c.tagName)).toEqual(['hub-list-toolbar__count', 'hub-list-toolbar__sort', 'BUTTON']);
  });
});
