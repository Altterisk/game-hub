// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  browserLanguage, languageAlternates, languageBase, languageInitScript, languagePath, pickLanguage, savedLanguage, splitLanguagePath,
} from '../src/lang';
import { LanguageSuggest } from '../src/langSuggest';
import { applyHead } from '../src/metaDom';

const C = { languages: ['en', 'ja'] as const, savedKey: 't.lang' };

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('addresses', () => {
  it('splits and builds prefixed paths; the default has no prefix', () => {
    expect(splitLanguagePath(C, '/ja/units/1')).toEqual({ lang: 'ja', path: '/units/1', prefixed: true });
    expect(splitLanguagePath(C, '/ja')).toEqual({ lang: 'ja', path: '/', prefixed: true });
    expect(splitLanguagePath(C, '/units/1')).toEqual({ lang: 'en', path: '/units/1', prefixed: false });
    expect(splitLanguagePath(C, '/en/units')).toEqual({ lang: 'en', path: '/en/units', prefixed: false });
    expect(splitLanguagePath(C, '/jarvis')).toMatchObject({ lang: 'en', prefixed: false });
    expect(languagePath(C, 'ja', '/units/1')).toBe('/ja/units/1');
    expect(languagePath(C, 'ja', '/')).toBe('/ja/');
    expect(languagePath(C, 'en', '/units/1')).toBe('/units/1');
    expect(languageBase(C, 'ja')).toBe('/ja');
    expect(languageBase(C, 'en')).toBe('');
  });

  it('hreflang links for every language plus x-default', () => {
    const tags = languageAlternates(C, 'https://x.test/', '/units/1');
    expect(tags.map((t) => t.tag !== 'title' && t.attrs.href)).toEqual(['https://x.test/units/1', 'https://x.test/ja/units/1', 'https://x.test/units/1']);
    applyHead(tags);
    expect(document.head.querySelectorAll('link[rel="alternate"]').length).toBe(3);
    applyHead([]);
    expect(document.head.querySelectorAll('link[rel="alternate"]').length).toBe(0);
  });
});

describe('choosing', () => {
  it('reads the browser list, regional tags included', () => {
    expect(browserLanguage(C, ['fr-FR', 'ja-JP', 'en'])).toBe('ja');
    expect(browserLanguage(C, ['de'])).toBeNull();
  });

  it('reads the saved choice as a bare string or a setting envelope', () => {
    expect(savedLanguage(C)).toBeNull();
    localStorage.setItem('t.lang', JSON.stringify({ __v: 1, data: 'ja' }));
    expect(savedLanguage(C)).toBe('ja');
    localStorage.setItem('t.lang', 'en');
    expect(savedLanguage(C)).toBe('en');
    localStorage.setItem('t.lang', '"klingon"');
    expect(savedLanguage(C)).toBeNull();
  });

  it('address beats the saved choice, which beats the browser', () => {
    expect(pickLanguage(C, '/ja/x', { saved: 'en', browser: 'en' })).toEqual({ lang: 'ja', source: 'address' });
    expect(pickLanguage(C, '/x', { saved: 'en', browser: 'ja' })).toEqual({ lang: 'en', source: 'saved' });
    expect(pickLanguage(C, '/x', { browser: 'ja' })).toEqual({ lang: 'ja', source: 'browser' });
    expect(pickLanguage(C, '/x')).toEqual({ lang: 'en', source: 'default' });
  });
});

describe('init script', () => {
  function run(path: string, { langs = ['en-US'], ua = 'Mozilla/5.0', saved }: { langs?: string[]; ua?: string; saved?: string } = {}) {
    const replace = vi.fn();
    const store = new Map<string, string>(saved ? [['t.lang', saved]] : []);
    const fn = new Function('location', 'navigator', 'localStorage', languageInitScript(C));
    fn({ pathname: path, search: '?q=1', hash: '#h', replace }, { userAgent: ua, languages: langs, language: langs[0] }, { getItem: (k: string) => store.get(k) ?? null });
    return replace.mock.calls[0]?.[0] as string | undefined;
  }

  it('moves a Japanese browser to /ja/, keeping path, query and hash', () => {
    expect(run('/units/1', { langs: ['ja-JP'] })).toBe('/ja/units/1?q=1#h');
    expect(run('/', { langs: ['ja'] })).toBe('/ja/?q=1#h');
  });

  it('leaves prefixed addresses, English browsers, saved English and crawlers alone', () => {
    expect(run('/ja/units/1', { langs: ['en'] })).toBeUndefined();
    expect(run('/units/1', { langs: ['en-GB', 'ja'] })).toBeUndefined();
    expect(run('/units/1', { langs: ['ja'], saved: JSON.stringify({ __v: 1, data: 'en' }) })).toBeUndefined();
    expect(run('/units/1', { langs: ['ja'], ua: 'Googlebot/2.1' })).toBeUndefined();
  });

  it('a saved Japanese choice wins over an English browser', () => {
    expect(run('/units', { langs: ['en'], saved: '"ja"' })).toBe('/ja/units?q=1#h');
  });
});

describe('LanguageSuggest', () => {
  const labels = {
    ja: { message: 'このページは日本語でも読めます。', switchTo: '日本語にする', keep: 'English のまま' },
    en: { message: 'This page is also in English.', switchTo: 'Switch to English', keep: 'Keep 日本語' },
  };

  it('offers the browser language once, in that language', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ja-JP']);
    const onSwitch = vi.fn();
    render(<LanguageSuggest config={C} current="en" labels={labels} onSwitch={onSwitch} onKeep={() => {}} />);
    expect(screen.getByRole('region').getAttribute('lang')).toBe('ja');
    fireEvent.click(screen.getByRole('button', { name: '日本語にする' }));
    expect(onSwitch).toHaveBeenCalledWith('ja');
  });

  it('keeps quiet when the reader chose already, or the browser matches', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['ja-JP']);
    localStorage.setItem('t.lang', '"en"');
    const { container } = render(<LanguageSuggest config={C} current="en" labels={labels} onSwitch={() => {}} onKeep={() => {}} />);
    expect(container.innerHTML).toBe('');
    localStorage.clear();
    cleanup();
    const again = render(<LanguageSuggest config={C} current="ja" labels={labels} onSwitch={() => {}} onKeep={() => {}} />);
    expect(again.container.innerHTML).toBe('');
  });
});

describe('LinkBase', () => {
  it('prefixes same-site plain links only', async () => {
    const { LinkBase, withLinkBase, Breadcrumbs } = await import('../src/page');
    expect(withLinkBase('/ja', '/units')).toBe('/ja/units');
    expect(withLinkBase('/ja', '/ja/units')).toBe('/ja/units');
    expect(withLinkBase('/ja', '//cdn.test/x')).toBe('//cdn.test/x');
    expect(withLinkBase('/ja', 'https://x.test/a')).toBe('https://x.test/a');
    expect(withLinkBase('', '/units')).toBe('/units');
    render(<LinkBase base="/ja"><Breadcrumbs items={[{ label: 'Units', href: '/units' }, { label: 'Kirihara' }]} /></LinkBase>);
    expect(screen.getByRole('link', { name: 'Units' }).getAttribute('href')).toBe('/ja/units');
  });
});

describe('withHtmlLang', () => {
  it('sets or adds the page language', async () => {
    const { withHtmlLang } = await import('../src/build');
    expect(withHtmlLang('<html lang="en" data-game="x"><head>', 'ja')).toBe('<html lang="ja" data-game="x"><head>');
    expect(withHtmlLang('<html data-game="x">', 'ja')).toBe('<html lang="ja" data-game="x">');
  });
});
