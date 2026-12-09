import { useEffect, useState, type ReactNode } from 'react';
import { browserLanguage, savedLanguage, type LanguageConfig } from './lang.js';

export interface LanguageSuggestLabels {
  /** "This page is also in 日本語." — written in the suggested language, so the reader can read it. */
  message: ReactNode;
  switchTo: ReactNode;
  keep: ReactNode;
}

/**
 * One line under the bar when the reader's browser prefers another language the site has, and they have not chosen
 * yet: switch, or keep this one. Either answer is saved, so it never shows again. Renders nothing on the server and
 * until mounted.
 */
export function LanguageSuggest<L extends string>({ config, current, labels, onSwitch, onKeep, className }: {
  config: LanguageConfig<L> & { savedKey: string };
  current: L;
  /** Labels for each language the bar may suggest, in that language. */
  labels: Partial<Record<L, LanguageSuggestLabels>>;
  /** Save the choice and go to the page in `lang`. */
  onSwitch: (lang: L) => void;
  /** Save `current` as the choice. */
  onKeep: (lang: L) => void;
  className?: string;
}) {
  const [want, setWant] = useState<L | null>(null);
  useEffect(() => {
    if (savedLanguage(config)) return;
    const b = browserLanguage(config);
    if (b && b !== current && labels[b]) setWant(b);
  }, [config, current, labels]);
  if (!want) return null;
  const l = labels[want]!;
  return (
    <div className={className ? `hub-lang-suggest ${className}` : 'hub-lang-suggest'} role="region" aria-label="Language" lang={want}>
      <span className="hub-lang-suggest__text">{l.message}</span>
      <button type="button" className="hub-btn hub-btn--sm hub-btn--primary" onClick={() => onSwitch(want)}>{l.switchTo}</button>
      <button type="button" className="hub-btn hub-btn--sm hub-btn--ghost" onClick={() => { onKeep(current); setWant(null); }}>{l.keep}</button>
    </div>
  );
}
