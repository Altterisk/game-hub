import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (file: string) => readFileSync(new URL(`../styles/${file}`, import.meta.url), 'utf8');
const rule = (file: string, selector: string) => {
  const text = css(file);
  const at = text.indexOf(`\n${selector} {`);
  return at < 0 ? '' : text.slice(at, text.indexOf('}', at));
};

describe('focus rings are not cut off', () => {
  it('Wrap spaces with gap and clips only outside the ring', () => {
    expect(rule('ui.css', '.ui-wrap')).toContain('min-width: 0');
    expect(rule('ui.css', '.ui-wrap')).not.toContain('overflow');
    expect(rule('ui.css', '.ui-wrap__list')).toContain('gap:');
    expect(css('ui.css')).toContain('.ui-wrap { overflow: clip; overflow-clip-margin: 6px; }');
  });

  it.each([
    ['ui.css', '.ui-tabs__tab:focus-visible'],
    ['ui.css', '.ui-accordion__button:focus-visible'],
    ['hub.css', '.hub-drawer__link:focus-visible'],
  ])('%s %s draws its ring inside', (file, selector) => {
    expect(rule(file, selector)).toContain('outline-offset: -2px');
  });

  it('a focused slider shows a ring on its thumb', () => {
    expect(rule('ui.css', '.ui-slider__container:has(input:focus-visible) .ui-slider__thumb')).toContain('outline: 2px solid');
  });
});
