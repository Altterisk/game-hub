// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackDialog } from '../src/feedback';
import {
  applyContrast, applyIds, contrastSetting, idsSetting, motionSetting, SettingsPanel, settingsInitScript,
} from '../src/settings';
import { SiteShell } from '../src/shell';
import { releasedWithin, TimeLeft } from '../src/time';
import { UnitTile } from '../src/units';

const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  motionSetting.reset();
  idsSetting.reset();
  contrastSetting.reset();
  for (const a of ['data-hub-motion', 'data-hub-ids', 'data-hub-contrast']) root.removeAttribute(a);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('settings: high contrast, internal ids, version', () => {
  it('high contrast is always offered and marks <html>', () => {
    render(<SettingsPanel open onClose={() => {}} />);
    const row = screen.getAllByRole('group', { name: 'High contrast' })[0];
    fireEvent.click(row.querySelector('button:first-child')!);
    expect(contrastSetting.get()).toBe('high');
    expect(root.getAttribute('data-hub-contrast')).toBe('high');
    fireEvent.click(row.querySelector('button:last-child')!);
    expect(root.hasAttribute('data-hub-contrast')).toBe(false);
  });

  it('the ids switch shows only when the site asks for it, and hides ids through <html>', () => {
    const { rerender } = render(<SettingsPanel open onClose={() => {}} />);
    expect(screen.queryAllByRole('group', { name: 'Internal IDs' })).toHaveLength(0);
    rerender(<SettingsPanel open onClose={() => {}} ids version="2026-12-09" />);
    fireEvent.click(screen.getAllByRole('group', { name: 'Internal IDs' })[0].querySelector('button:last-child')!);
    expect(idsSetting.get()).toBe(false);
    expect(root.getAttribute('data-hub-ids')).toBe('hide');
    expect(screen.getByText('Version 2026-12-09')).toBeTruthy();
    applyIds(true);
    expect(root.hasAttribute('data-hub-ids')).toBe(false);
  });

  it('the init script applies all three saved choices before React runs', () => {
    motionSetting.set('reduce');
    idsSetting.set(false);
    contrastSetting.set('high');
    for (const a of ['data-hub-motion', 'data-hub-ids', 'data-hub-contrast']) root.removeAttribute(a);
    new Function(settingsInitScript)();
    expect(root.getAttribute('data-hub-motion')).toBe('reduce');
    expect(root.getAttribute('data-hub-ids')).toBe('hide');
    expect(root.getAttribute('data-hub-contrast')).toBe('high');
    applyContrast('normal');
  });

  it('feedback carries the site version', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    render(<FeedbackDialog open onClose={() => {}} endpoint="https://example.test/f" site="taimanin" version="1.2.3"
      fetcher={f as unknown as typeof fetch} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'A unit is missing' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send feedback' })); });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.version).toBe('1.2.3');
  });
});

describe('UnitTile flag', () => {
  it('puts the tag beside the title, off the art, with its kind and tooltip', () => {
    const { container } = render(<UnitTile title="A" art={<img alt="" />} flag={{ kind: 'new', label: 'New', title: 'Released 2026-12-02' }} />);
    expect(container.querySelector('.hub-unit-tile__art .hub-unit-tile__flag')).toBeNull();
    const flag = container.querySelector('.hub-unit-tile__head .hub-unit-tile__flag--new')!;
    expect(flag.textContent).toBe('New');
    expect(flag.getAttribute('title')).toBe('Released 2026-12-02');
  });
});

describe('time left', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');

  it('releasedWithin: recent and past, never the future', () => {
    expect(releasedWithin('2026-12-02', now)).toBe(true);
    expect(releasedWithin('2026-11-20', now)).toBe(false);
    expect(releasedWithin('2026-12-20', now)).toBe(false);
    expect(releasedWithin(null, now)).toBe(false);
    expect(releasedWithin('2026-11-20', now, 30)).toBe(true);
  });

  it('a running event shows a bar filled by the time gone and the time to its end', () => {
    vi.useFakeTimers({ now, toFake: ['Date'] });
    const { container } = render(<TimeLeft window={{ start: '2026-12-08T12:00:00Z', end: '2026-12-12T12:00:00Z' }} />);
    expect(container.querySelector('.hub-time-left__bar > span')!.getAttribute('style')).toContain('width: 25%');
    expect(container.textContent).toBe('3d 0h left');
  });

  it('under a day turns to the warning look; upcoming says when it starts; ended shows nothing', () => {
    vi.useFakeTimers({ now, toFake: ['Date'] });
    const soon = render(<TimeLeft window={{ start: '2026-12-01T00:00:00Z', end: '2026-12-09T15:00:00Z' }} />);
    expect(soon.container.querySelector('.hub-time-left--soon')).toBeTruthy();
    soon.unmount();
    const up = render(<TimeLeft window={{ start: '2026-12-10T12:00:00Z', end: '2026-12-20' }} labels={{ startsIn: (t) => `in ${t}` }} />);
    expect(up.container.textContent).toBe('in 1d 0h');
    up.unmount();
    const noStart = render(<TimeLeft window={{ end: '2026-12-20' }} />);
    expect(noStart.container.querySelector('.hub-time-left__bar')).toBeNull();
    expect(noStart.container.textContent).toBe('11d 11h left');
    noStart.unmount();
    const done = render(<TimeLeft window={{ start: '2026-11-01', end: '2026-11-05' }} />);
    expect(done.container.innerHTML).toBe('');
  });
});

describe('SiteShell display font and ambience', () => {
  it('both are off unless asked for', () => {
    const { container } = render(<SiteShell game="taimanin"><p>page</p></SiteShell>);
    const shell = container.querySelector('.hub-shell')!;
    expect(shell.className).toBe('hub-shell');
    expect(container.querySelector('.hub-ambience')).toBeNull();
  });

  it('adds the classes and the art layer behind the page', () => {
    const { container } = render(
      <SiteShell game="taimanin" displayFont ambience={{ image: '/art/home/a "b".webp', opacity: 0.2, position: 'center 20%' }}>
        <p>page</p>
      </SiteShell>,
    );
    const shell = container.querySelector('.hub-shell')!;
    expect(shell.classList.contains('hub-shell--display')).toBe(true);
    expect(shell.classList.contains('hub-shell--ambient')).toBe(true);
    const art = container.querySelector('.hub-ambience') as HTMLElement;
    expect(art.getAttribute('aria-hidden')).toBe('true');
    expect(art.style.getPropertyValue('--hub-ambience-image')).toBe('url("/art/home/a b.webp")');
    expect(art.style.getPropertyValue('--hub-ambience-opacity')).toBe('0.2');
    expect(art.style.getPropertyValue('--hub-ambience-position')).toBe('center 20%');
  });
});
