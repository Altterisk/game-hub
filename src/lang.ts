import type { HeadTag } from './meta.js';

/*
 * Language in the address: the default language has no prefix (`/units/1`), every other language does
 * (`/ja/units/1`). The address decides the language of a page, so shared links and search engines get what they point
 * at. An address with no prefix is the default language; on a reader's first visit the init script may move it to
 * their language (saved choice, else the browser's), never for crawlers.
 *
 * Order: language in the address → saved choice → the browser's languages → the default.
 */

export interface LanguageConfig<L extends string = string> {
  /** Every language the site has, the default first: `['en', 'ja']`. */
  languages: readonly L[];
  /** localStorage key of the reader's saved choice (a bare string or a createSetting envelope). */
  savedKey?: string;
}

const defaultOf = <L extends string>(c: LanguageConfig<L>) => c.languages[0];

/** Splits `/ja/units/1` into `ja` and `/units/1`; an address without a known prefix is the default language. */
export function splitLanguagePath<L extends string>(c: LanguageConfig<L>, pathname: string): { lang: L; path: string; prefixed: boolean } {
  const m = /^\/([a-z]{2}(?:-[a-z]{2})?)(?=\/|$)/i.exec(pathname);
  const found = m && c.languages.find((l) => l !== defaultOf(c) && l.toLowerCase() === m[1].toLowerCase());
  if (!found) return { lang: defaultOf(c), path: pathname || '/', prefixed: false };
  return { lang: found, path: pathname.slice(m![0].length) || '/', prefixed: true };
}

/** The address of `path` in `lang`: `/units/1` in `ja` is `/ja/units/1`; the default language has no prefix. */
export function languagePath<L extends string>(c: LanguageConfig<L>, lang: L, path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  if (lang === defaultOf(c)) return p;
  return p === '/' ? `/${lang}/` : `/${lang}${p}`;
}

/** The router basename for a language: `/ja`, or '' for the default. */
export function languageBase<L extends string>(c: LanguageConfig<L>, lang: L): string {
  return lang === defaultOf(c) ? '' : `/${lang}`;
}

/** The first of the browser's languages the site has (`ja-JP` counts as `ja`), or null. */
export function browserLanguage<L extends string>(c: LanguageConfig<L>, list?: readonly string[]): L | null {
  const prefs = list ?? (typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);
  for (const raw of prefs) {
    const want = String(raw || '').toLowerCase();
    const hit = c.languages.find((l) => want === l.toLowerCase() || want.startsWith(`${l.toLowerCase()}-`));
    if (hit) return hit;
  }
  return null;
}

/** The saved choice, read like createSetting stores it (envelope or bare string). */
export function savedLanguage<L extends string>(c: LanguageConfig<L>, storage?: Storage | null): L | null {
  if (!c.savedKey) return null;
  try {
    const store = storage === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : storage;
    let v: unknown = store?.getItem(c.savedKey) ?? null;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* bare string */ } }
    if (v && typeof v === 'object' && 'data' in v) v = (v as { data: unknown }).data;
    return c.languages.find((l) => l === v) ?? null;
  } catch {
    return null;
  }
}

export interface LanguagePick<L extends string> {
  lang: L;
  /** Where it came from: an explicit address, the reader's choice, the browser, or nothing (the default). */
  source: 'address' | 'saved' | 'browser' | 'default';
}

export function pickLanguage<L extends string>(c: LanguageConfig<L>, pathname: string, opts: { saved?: L | null; browser?: L | null } = {}): LanguagePick<L> {
  const at = splitLanguagePath(c, pathname);
  if (at.prefixed) return { lang: at.lang, source: 'address' };
  if (opts.saved) return { lang: opts.saved, source: 'saved' };
  if (opts.browser) return { lang: opts.browser, source: 'browser' };
  return { lang: defaultOf(c), source: 'default' };
}

/** Crawlers and link previews: never redirected. */
export const BOT_PATTERN = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|lighthouse/i;

/**
 * Inline in `<head>` before anything paints. On an address without a prefix it moves the reader to their language
 * (saved choice, else the browser's), keeping the path, query and hash. Never for crawlers.
 */
export function languageInitScript(c: LanguageConfig): string {
  const langs = JSON.stringify(c.languages);
  const key = JSON.stringify(c.savedKey ?? '');
  return `(function(){try{var L=${langs},d=L[0],p=location.pathname,m=/^\\/([a-z]{2}(?:-[a-z]{2})?)(?=\\/|$)/i.exec(p);`
    + `if(m&&L.indexOf(m[1].toLowerCase())>0)return;if(${BOT_PATTERN}.test(navigator.userAgent))return;`
    + `var s=null,k=${key};if(k){var v=localStorage.getItem(k);try{v=JSON.parse(v)}catch(e){}if(v&&typeof v==='object'&&'data' in v)v=v.data;if(L.indexOf(v)>=0)s=v}`
    + `var l=s;if(!l){var a=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language];`
    + `for(var i=0;i<a.length&&!l;i++){var w=String(a[i]||'').toLowerCase();for(var j=0;j<L.length;j++){if(w===L[j]||w.indexOf(L[j]+'-')===0){l=L[j];break}}}}`
    + `if(l&&l!==d)location.replace('/'+l+(p==='/'?'/':p)+location.search+location.hash)}catch(e){}})()`;
}

/**
 * `hreflang` links for a page: one per language plus `x-default` (the default language). `origin` is the site's
 * address without a trailing slash; `path` the page's path without a language prefix.
 */
export function languageAlternates(c: LanguageConfig, origin: string, path: string): HeadTag[] {
  const base = origin.replace(/\/$/, '');
  const tags: HeadTag[] = c.languages.map((l) => ({
    tag: 'link' as const, key: `alternate:${l}`, attrs: { rel: 'alternate', hreflang: l, href: base + languagePath(c, l, path) },
  }));
  tags.push({ tag: 'link', key: 'alternate:x-default', attrs: { rel: 'alternate', hreflang: 'x-default', href: base + languagePath(c, c.languages[0], path) } });
  return tags;
}
