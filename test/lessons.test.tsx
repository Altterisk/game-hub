// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackDialog, FEEDBACK_LIMITS, feedbackCooldown, sendFeedback, validateFeedback, type FeedbackPayload } from '../src/feedback';
import { UnitNeighbors, useListContext, useNeighbors } from '../src/neighbors';
import { FilterPanel, UrlTabs } from '../src/page';
import { createSeenStore } from '../src/persist';
import { motionSetting, SettingsButton, SettingsPanel, volumeFor, volumeSetting } from '../src/settings';
import { NotFound } from '../src/shell';
import { HubSidebar, sidebarFolded } from '../src/sidebar';
import { UnitTile } from '../src/units';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  motionSetting.reset();
  volumeSetting.reset();
  sidebarFolded.reset();
});
afterEach(cleanup);

const boxOf = (c: HTMLElement) => c.querySelector('.hub-unit-tile__box') as HTMLElement;

describe('UnitTile: tier, text on art, meta, hint', () => {
  it('renders exactly as before without the new props', () => {
    const { container } = render(<UnitTile density="portrait" title="Lucia" art={<img alt="" />} />);
    const tile = container.firstElementChild!;
    expect(tile.className).toBe('hub-unit-tile hub-unit-tile--portrait');
    expect(boxOf(container).getAttribute('style')).toBeNull();
    expect(tile.getAttribute('title')).toBeNull();
    // the empty subtitle line still keeps cards aligned
    expect(container.querySelector('.hub-unit-tile__subtitle')).toBeTruthy();
  });

  it('turns a tier into classes and variables', () => {
    const { container } = render(<UnitTile density="row" title="A" tier={{ frame: 'linear-gradient(red,blue)', glow: '#f0f', strength: 1.7, shine: true }} />);
    const tile = container.firstElementChild!;
    expect(tile.className).toContain('hub-unit-tile--tiered');
    expect(tile.className).toContain('hub-unit-tile--shine');
    const box = boxOf(container);
    expect(box.style.getPropertyValue('--hub-unit-tile-frame')).toBe('linear-gradient(red,blue)');
    expect(box.style.getPropertyValue('--hub-unit-tile-glow')).toBe('#f0f');
    expect(box.style.getPropertyValue('--hub-unit-tile-strength')).toBe('1');
  });

  it('glow only when the art has its own frame: no frame width, no shine', () => {
    const { container } = render(<UnitTile density="icon" title="A" tier={{ glow: '#fff', shine: true }} />);
    expect(container.firstElementChild!.className).not.toContain('hub-unit-tile--shine');
    expect(boxOf(container).style.getPropertyValue('--hub-unit-tile-frame-width')).toBe('0px');
  });

  it('puts text on the art only at portrait density, with the ratio and meta row', () => {
    const { container } = render(
      <UnitTile density="portrait" title="Lucia" textOnArt artRatio="3 / 4" meta={<span>★★</span>} hint="Lucia · 루시아 · CH0001" href="/c/1" />,
    );
    const tile = container.firstElementChild!;
    expect(tile.className).toContain('hub-unit-tile--text-on-art');
    expect(tile.getAttribute('title')).toBe('Lucia · 루시아 · CH0001');
    expect(boxOf(container).style.getPropertyValue('--hub-unit-tile-ratio')).toBe('3 / 4');
    expect(container.querySelector('.hub-unit-tile__meta')!.textContent).toBe('★★');
    expect(container.querySelector('.hub-unit-tile__subtitle')).toBeNull();
    cleanup();
    const row = render(<UnitTile density="row" title="B" textOnArt artRatio="3 / 4" />).container;
    expect(row.firstElementChild!.className).not.toContain('text-on-art');
    expect(boxOf(row).getAttribute('style')).toBeNull();
  });
});

describe('FilterPanel more', () => {
  const panel = (active = 0) => (
    <FilterPanel open onToggle={() => {}} more={{ content: <div>Faction row</div>, summary: 'Position, Faction', active }}>
      <div>Element row</div>
    </FilterPanel>
  );

  it('keeps the less used rows behind one button that names them', () => {
    render(panel());
    expect(screen.queryByText('Faction row')).toBeNull();
    const btn = screen.getByRole('button', { name: /More filters/ });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(btn.textContent).toContain('Position, Faction');
    fireEvent.click(btn);
    expect(screen.getByText('Faction row')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Fewer filters/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('opens by itself when a filter inside is set, and shows the count', () => {
    const { rerender } = render(panel());
    rerender(panel(2));
    expect(screen.getByText('Faction row')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Fewer filters/ }).textContent).toContain('2');
  });
});

describe('settings', () => {
  it('motion choice marks <html> and persists', () => {
    render(<SettingsPanel open onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reduced' }));
    expect(document.documentElement.getAttribute('data-hub-motion')).toBe('reduce');
    expect(motionSetting.get()).toBe('reduce');
    fireEvent.click(screen.getByRole('button', { name: 'Like my device' }));
    expect(document.documentElement.hasAttribute('data-hub-motion')).toBe(false);
  });

  it('volume: master times the kind, sliders only with sound', () => {
    expect(volumeFor('voice', { master: 0.5, voice: 0.5, music: 1 })).toBe(0.25);
    const { rerender } = render(<SettingsPanel open onClose={() => {}} />);
    expect(screen.queryByText('Master')).toBeNull();
    rerender(<SettingsPanel open onClose={() => {}} sound />);
    fireEvent.change(screen.getByLabelText(/Voice lines/), { target: { value: '40' } });
    expect(volumeSetting.get().voice).toBe(0.4);
  });

  it('site sections come first; the gear opens the panel and feedback from it', () => {
    render(<SettingsButton panel={{ sections: [{ title: 'Language', children: <span>EN / JA</span> }] }}
      feedback={{ endpoint: 'https://example.test/f', site: 'aigis' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const titles = [...document.querySelectorAll('.hub-settings__title')].map((t) => t.textContent);
    expect(titles[0]).toBe('Language');
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(screen.getByRole('dialog', { name: 'Feedback' })).toBeTruthy();
    expect(document.querySelector('.hub-settings')).toBeNull();
  });
});

describe('feedback', () => {
  const payload = (over: Partial<FeedbackPayload> = {}): FeedbackPayload => ({
    site: 'aigis', kind: 'bug', message: 'The DPS page is blank', page: '/dps', elapsed: 9000, website: '', ...over,
  });
  const ok = () => vi.fn(async () => new Response('{}', { status: 200 }));

  it('validates like the endpoint', () => {
    expect(validateFeedback({ message: 'hi' })).toBe('short');
    expect(validateFeedback({ message: 'x'.repeat(FEEDBACK_LIMITS.message + 1) })).toBe('long');
    expect(validateFeedback({ message: 'fine message', email: 'nope' })).toBe('email');
    expect(validateFeedback({ message: 'fine message', email: 'a@b.co' })).toBeNull();
  });

  it('sends JSON without cookies, then waits before the next send', async () => {
    const f = ok();
    expect(await sendFeedback('https://example.test/f', payload(), f as unknown as typeof fetch)).toEqual({ ok: true });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.test/f');
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body as string)).toMatchObject({ site: 'aigis', page: '/dps', website: '' });
    expect(feedbackCooldown()).toBeGreaterThan(0);
    const again = await sendFeedback('https://example.test/f', payload(), f as unknown as typeof fetch);
    expect(again).toMatchObject({ ok: false, reason: 'cooldown' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('reports the endpoint rate limit with its wait', async () => {
    const f = vi.fn(async () => new Response('', { status: 429, headers: { 'retry-after': '600' } }));
    expect(await sendFeedback('u', payload(), f as unknown as typeof fetch)).toEqual({ ok: false, reason: 'rate', retryAfter: 600 });
    expect(feedbackCooldown()).toBe(0);
  });

  it('reports a network failure', async () => {
    const f = vi.fn(async () => { throw new TypeError('offline'); });
    expect(await sendFeedback('u', payload(), f as unknown as typeof fetch)).toEqual({ ok: false, reason: 'network' });
  });

  it('the dialog sends the page and an empty honeypot, then thanks', async () => {
    const f = ok();
    render(<FeedbackDialog open onClose={() => {}} endpoint="https://example.test/f" site="mad" fetcher={f as unknown as typeof fetch} />);
    fireEvent.click(screen.getByRole('button', { name: 'Idea' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: '  Add a skin filter please  ' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send feedback' })); });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ site: 'mad', kind: 'idea', message: 'Add a skin filter please', website: '' });
    expect(body.email).toBeUndefined();
    expect(screen.getByText('Thanks, it arrived.')).toBeTruthy();
  });

  it('the dialog stops a too-short message before sending', async () => {
    const f = ok();
    render(<FeedbackDialog open onClose={() => {}} endpoint="u" site="mad" fetcher={f as unknown as typeof fetch} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'hm' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send feedback' })); });
    expect(f).not.toHaveBeenCalled();
    expect(screen.getByText('Write a few more words.')).toBeTruthy();
  });
});

describe('list neighbours', () => {
  it('the list records its order; the unit page reads prev, next and place', () => {
    renderHook(() => useListContext('units', [1, 2, 3], '/units?r=gold'));
    const { result } = renderHook(() => useNeighbors('units', '2'));
    expect(result.current).toEqual({ prev: '1', next: '3', index: 2, total: 3, listHref: '/units?r=gold' });
    expect(renderHook(() => useNeighbors('units', '9')).result.current).toBeNull();
    expect(renderHook(() => useNeighbors('other', '2')).result.current).toBeNull();
  });

  it('renders links and moves with the arrow keys, but not while typing', () => {
    renderHook(() => useListContext('units', ['a', 'b', 'c'], '/units'));
    const navigate = vi.fn();
    render(<><input aria-label="box" /><UnitNeighbors listKey="units" id="b" hrefFor={(id) => `/units/${id}`} navigate={navigate} /></>);
    expect(screen.getByText('2 / 3')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Next/ }).getAttribute('href')).toBe('/units/c');
    expect(screen.getByRole('link', { name: /Back to the list/ }).getAttribute('href')).toBe('/units');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(navigate).toHaveBeenLastCalledWith('/units/a');
    fireEvent.keyDown(screen.getByLabelText('box'), { key: 'ArrowRight' });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('leaves the arrow keys to a tab row that used them', () => {
    renderHook(() => useListContext('units', ['a', 'b', 'c'], '/units'));
    const navigate = vi.fn();
    const onTab = vi.fn();
    render(<>
      <UrlTabs tabs={[{ id: 'stats', label: 'Stats' }, { id: 'skills', label: 'Skills' }]} active="stats" onChange={onTab} />
      <UnitNeighbors listKey="units" id="b" hrefFor={(id) => `/units/${id}`} navigate={navigate} />
    </>);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Stats' }), { key: 'ArrowRight' });
    expect(onTab).toHaveBeenLastCalledWith('skills');
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(navigate).toHaveBeenLastCalledWith('/units/c');
  });

  it('shows nothing when the reader did not come from a list', () => {
    const { container } = render(<UnitNeighbors listKey="units" id="b" hrefFor={(id) => id} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('sidebar badges and folds', () => {
  const groups = [
    { title: 'Database', items: [{ href: '/units', label: 'Units', active: true }] },
    {
      title: 'Tools', fold: 'tools', items: [
        { href: '/dps', label: 'DPS' },
        { href: '/team', label: 'Team' },
      ],
    },
    { title: 'Site', items: [{ href: '/changelog', label: "What's new", badge: 3, badgeLabel: '3 unseen updates' }] },
  ];

  it('shows a badge with its spoken label', () => {
    render(<HubSidebar groups={groups} />);
    expect(screen.getByLabelText('3 unseen updates').textContent).toBe('3');
  });

  it('folds a group from its title and remembers it', () => {
    render(<HubSidebar groups={groups} />);
    const fold = screen.getByRole('button', { name: 'Tools' });
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(fold);
    expect(screen.queryByRole('link', { name: /DPS/ })).toBeNull();
    expect(sidebarFolded.get()).toEqual({ tools: true });
  });

  it('a folded group still shows its active item', () => {
    sidebarFolded.set({ tools: true });
    const active = groups.map((g) => (g.fold ? { ...g, items: g.items.map((i) => ({ ...i, active: i.href === '/team' })) } : g));
    render(<HubSidebar groups={active} />);
    expect(screen.getByRole('link', { name: /Team/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /DPS/ })).toBeNull();
  });
});

describe('unseen count', () => {
  it('counts releases before the first seen one; none for a fresh visitor', () => {
    const store = createSeenStore('t.seen');
    store.restore();
    const keys = ['r3', 'r2', 'r1'];
    expect(renderHook(() => store.useUnseenCount(keys)).result.current).toBe(0);
    localStorage.setItem('t.seen', JSON.stringify({ seen: { r1: true } }));
    store.restore();
    expect(renderHook(() => store.useUnseenCount(keys)).result.current).toBe(2);
    act(() => store.markSeen('r3'));
    expect(renderHook(() => store.useUnseenCount(keys)).result.current).toBe(0);
  });
});

describe('NotFound links', () => {
  it('offers the home page first, then the given lists', () => {
    render(<NotFound links={[{ href: '/units', label: 'Units' }, { href: '/stages', label: 'Stages' }]} />);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/', '/units', '/stages']);
  });
});
