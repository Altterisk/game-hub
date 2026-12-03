// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SiteSearch, type SearchEntry } from '../src/search';

afterEach(cleanup);
beforeAll(() => {
  // jsdom has no <dialog> methods
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  Element.prototype.scrollIntoView ??= () => {};
});

const entries: SearchEntry[] = [
  { name: 'Alice', kind: 'Unit', href: '/units/1' },
  { name: 'Alicia', kind: 'Unit', href: '/units/2' },
];

describe('SiteSearch', () => {
  it('lists suggestions first, then name matches, and opens the picked one', async () => {
    const navigate = vi.fn();
    const suggest = (text: string): SearchEntry[] =>
      (text.includes(':') ? [{ name: `Units matching: ${text}`, kind: 'Search', href: `/units?q=${encodeURIComponent(text)}` }] : []);
    render(<SiteSearch load={async () => entries} navigate={navigate} suggest={suggest} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /search/i })); });
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'ali' } });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['AliceUnit', 'AliciaUnit']);
    fireEvent.change(input, { target: { value: 'r:black' } });
    expect(screen.getAllByRole('option')[0].textContent).toBe('Units matching: r:blackSearch');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(navigate).toHaveBeenCalledWith('/units?q=r%3Ablack');
  });

  it('waits for a promise of suggestions, showing loading meanwhile', async () => {
    let resolve!: (list: SearchEntry[]) => void;
    const suggest = () => new Promise<SearchEntry[]>((r) => { resolve = r; });
    render(<SiteSearch load={async () => entries} suggest={suggest} labels={{ loading: 'Loading…' }} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /search/i })); });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zz:1' } });
    expect(screen.getByText('Loading…')).toBeTruthy();
    await act(async () => { resolve([{ name: 'Alice', kind: 'Unit', href: '/units/1' }]); });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['AliceUnit']);
  });
});
