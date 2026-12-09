// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TierBoard } from '../src/tierBoard';
import {
  addTierRow, defaultTierRows, moveTierItem, placedTierItems, removeTierRow, sanitizeTierRows, shiftTierRow,
  TIER_COLORS, TIER_LABEL_MAX, parseTierLabel, tierLabelText, updateTierRow, type TierRow,
} from '../src/tiers';

afterEach(cleanup);

describe('tier label markup', () => {
  it('reads bold, italic, strike and underline, nested', () => {
    expect(parseTierLabel('**S** tier')).toEqual([{ bold: true, text: 'S' }, { text: ' tier' }]);
    expect(parseTierLabel('*a **b** c*')).toEqual([
      { italic: true, text: 'a ' }, { italic: true, bold: true, text: 'b' }, { italic: true, text: ' c' },
    ]);
    expect(parseTierLabel('~~old~~ __new__')).toEqual([{ strike: true, text: 'old' }, { text: ' ' }, { underline: true, text: 'new' }]);
  });

  it('keeps a marker with no partner as text', () => {
    expect(parseTierLabel('5* units')).toEqual([{ text: '5* units' }]);
    expect(parseTierLabel('****')).toEqual([{ text: '****' }]);
    expect(tierLabelText('**Must** pull')).toBe('Must pull');
  });
});

const rows = (): TierRow[] => [
  { id: 's', label: 'S', color: TIER_COLORS[0], items: ['a', 'b'] },
  { id: 'a', label: 'A', color: TIER_COLORS[1], items: ['c'] },
];

describe('tier list helpers', () => {
  it('starts with five empty rows, each its own colour and id', () => {
    const d = defaultTierRows();
    expect(d.map((r) => r.label)).toEqual(['S', 'A', 'B', 'C', 'D']);
    expect(new Set(d.map((r) => r.id)).size).toBe(5);
    expect(new Set(d.map((r) => r.color)).size).toBe(5);
    expect(d.every((r) => r.items.length === 0)).toBe(true);
  });

  it('moves within a row, across rows and back to the pool', () => {
    expect(moveTierItem(rows(), 'b', 's', 0)[0].items).toEqual(['b', 'a']);
    const across = moveTierItem(rows(), 'a', 'a', 0);
    expect(across[0].items).toEqual(['b']);
    expect(across[1].items).toEqual(['a', 'c']);
    expect(moveTierItem(rows(), 'c', 's')[0].items).toEqual(['a', 'b', 'c']);
    const pooled = moveTierItem(rows(), 'a', null);
    expect(placedTierItems(pooled).has('a')).toBe(false);
    expect(moveTierItem(rows(), 'new', 'a', 5)[1].items).toEqual(['c', 'new']);
  });

  it('keeps untouched rows as the same objects', () => {
    const before = rows();
    expect(moveTierItem(before, 'b', 's', 0)[1]).toBe(before[1]);
  });

  it('adds, renames, recolours, reorders and removes rows', () => {
    const added = addTierRow(rows(), 'B');
    expect(added).toHaveLength(3);
    expect(added[2].color).toBe(TIER_COLORS[2]);
    const renamed = updateTierRow(added, 's', { label: 'x'.repeat(60), color: '#000000' });
    expect(renamed[0].label).toHaveLength(TIER_LABEL_MAX);
    expect(renamed[0].color).toBe('#000000');
    expect(shiftTierRow(added, 'a', -1).map((r) => r.id)).toEqual(['a', 's', added[2].id]);
    expect(shiftTierRow(added, 's', -1).map((r) => r.id)).toEqual(['s', 'a', added[2].id]);
    expect(placedTierItems(removeTierRow(rows(), 's'))).toEqual(new Set(['c']));
  });

  it('sanitizes stored rows: duplicates, unknown items, bad colours', () => {
    const clean = sanitizeTierRows([
      { id: 's', label: 'S', color: 'red', items: ['a', 'b', 'a', 7] },
      { id: 's', label: 5, color: '#123456', items: ['b', 'gone', 'c'] },
      null,
    ], (id) => id !== 'gone');
    expect(clean).toHaveLength(2);
    expect(clean[0].items).toEqual(['a', 'b']);
    expect(clean[0].color).toBe(TIER_COLORS[0]);
    expect(clean[1].id).not.toBe('s');
    expect(clean[1].label).toBe('');
    expect(clean[1].color).toBe('#123456');
    expect(clean[1].items).toEqual(['c']);
    expect(sanitizeTierRows('nope')).toEqual([]);
  });
});

function Board({ edit = false, names = false }: { edit?: boolean; names?: boolean }) {
  const [state, setState] = useState(rows());
  const placed = placedTierItems(state);
  const pool = ['a', 'b', 'c', 'd', 'e'].filter((x) => !placed.has(x));
  return (
    <TierBoard rows={state} pool={pool} itemLabel={(id) => `Unit ${id}`} renderItem={(id) => <span>{id}</span>}
      onMove={(id, row, index) => setState((s) => moveTierItem(s, id, row, index))}
      onRowsChange={edit ? setState : undefined} showNames={names} />
  );
}

const zoneOf = (label: string) => screen.getByRole('button', { name: label }).closest('[data-tier-zone]') as HTMLElement;
const itemsIn = (el: HTMLElement) => [...el.querySelectorAll('[data-tier-item]')].map((x) => x.getAttribute('data-tier-item'));

describe('TierBoard', () => {
  it('renders rows and the pool', () => {
    render(<Board />);
    expect(itemsIn(zoneOf('S'))).toEqual(['a', 'b']);
    expect(itemsIn(zoneOf('A'))).toEqual(['c']);
    expect(screen.getByRole('button', { name: /Unranked/ }).textContent).toContain('2');
    expect(screen.queryByRole('button', { name: 'Edit tiers' })).toBeNull();
  });

  it('formats tier names and the B button wraps the selection', () => {
    render(<Board edit />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit tiers' }));
    const name = screen.getAllByRole('textbox', { name: 'Tier name' })[0] as HTMLInputElement;
    name.setSelectionRange(0, 1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Bold' })[0]);
    expect(name.value).toBe('**S**');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    const label = screen.getByRole('button', { name: 'S' });
    expect(label.querySelector('.is-bold')?.textContent).toBe('S');
  });

  it('showNames prints each label under the item', () => {
    const { container, rerender } = render(<Board />);
    expect(container.querySelector('.hub-tier-board__caption')).toBeNull();
    rerender(<Board names />);
    expect(screen.getByRole('button', { name: 'Unit a' }).querySelector('.hub-tier-board__caption')?.textContent).toBe('Unit a');
  });

  it('tap a unit, then a tier label, moves it to the end of that tier', () => {
    render(<Board />);
    fireEvent.click(screen.getByRole('button', { name: 'Unit d' }));
    expect(screen.getByRole('button', { name: 'Unit d' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Move here: A' }));
    expect(itemsIn(zoneOf('A'))).toEqual(['c', 'd']);
  });

  it('tap a unit, then a placed unit, puts it before that unit', () => {
    render(<Board />);
    fireEvent.click(screen.getByRole('button', { name: 'Unit e' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unit b' }));
    expect(itemsIn(zoneOf('S'))).toEqual(['a', 'e', 'b']);
  });

  it('tapping a placed unit and then Unranked returns it; Escape and a second tap deselect', () => {
    render(<Board />);
    fireEvent.click(screen.getByRole('button', { name: 'Unit a' }));
    fireEvent.click(screen.getByRole('button', { name: /Move here: Unranked/ }));
    expect(itemsIn(zoneOf('S'))).toEqual(['b']);
    fireEvent.click(screen.getByRole('button', { name: 'Unit c' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Unit c' }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Unit c' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Unit c' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unit c' }));
    expect(screen.getByRole('button', { name: 'Unit c' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('edits rows: rename, add, reorder, and remove with a confirm when it holds units', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<Board edit />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit tiers' }));
    const names = () => screen.getAllByRole('textbox', { name: 'Tier name' }).map((x) => (x as HTMLInputElement).value);
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Tier name' })[0], { target: { value: 'Top' } });
    expect(names()).toEqual(['Top', 'A']);
    fireEvent.click(screen.getByRole('button', { name: 'Add tier' }));
    expect(names()).toEqual(['Top', 'A', '']);
    fireEvent.click(screen.getAllByRole('button', { name: 'Move up' })[1]);
    expect(names()).toEqual(['A', 'Top', '']);
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove tier' })[2]);
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove tier' })[1]);
    expect(confirm).toHaveBeenCalledOnce();
    expect(names()).toEqual(['A']);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: /Unranked/ }).textContent).toContain('4');
    confirm.mockRestore();
  });
});
