#!/usr/bin/env node
// Enforces DESIGN.md on a site. Config: "hubDesign" in the site's package.json.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const flags = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=')));
const list = (v) => (v === undefined ? undefined : v.split(',').filter(Boolean));
const config = { prefix: '', css: ['styles'], src: ['src'], chakra: false, ...(pkg.hubDesign ?? {}) };
if (flags.prefix) config.prefix = flags.prefix;
if (flags.css !== undefined) config.css = list(flags.css);
if (flags.src !== undefined) config.src = list(flags.src);
if (flags.chakra !== undefined) config.chakra = flags.chakra !== 'false';
if (!config.prefix) {
  console.error('hub-design-check: set "hubDesign": { "prefix": "<site>" } in package.json');
  process.exit(2);
}

const SKIP_DIRS = new Set(['node_modules', '.next', 'out', 'dist', '.git']);
const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const HUB_CLASS = /^(hub-|ui-|r-|is-)/;
const NAMED_COLOR = /(?<![\w-])(white|black|red|green|blue|yellow|orange|purple|pink|gray|grey)(?![\w-])/i;
const LITERAL_COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i;
const LOCAL_Z_MAX = 10;

const CODE_RULES = [
  ...(config.chakra ? [] : [{ id: 'no-chakra', re: /from\s+['"](?:@chakra-ui\/|@emotion\/|framer-motion)/, fix: 'import components from @altterisk/game-hub/ui' }]),
  { id: 'spine-atlas', re: /\bnew\s+(?:\w+\.)?TextureAtlas\(|\bSpineTexture\.from\(/, fix: 'loadSpineAtlas or loadSkeletonData from /spine' },
  { id: 'spine-skeleton', re: /\bnew\s+(?:\w+\.)?Skeleton(?:Binary|Json)\(/, fix: 'readSkeletonFile or loadSkeletonData from /spine' },
  { id: 'clipping-guard', re: /currentClippingSlot/, fix: 'guardClippingSlot from /spine' },
  { id: 'archive-texture', re: /Assets\.load\(\{\s*src:\s*urlFor\(/, fix: 'loadTexture from /spine' },
  { id: 'pixi-app', re: /\bnew\s+(?:\w+\.)?Application\(/, fix: 'createPixiApp from /spine' },
  { id: 'media-recorder', re: /\bnew\s+MediaRecorder\(/, fix: 'startCanvasVideo from /spine or useCanvasCapture from /capture' },
  { id: 'gif-encoder', re: /from\s+['"]gifenc['"]/, fix: 'encodeAnimation from /capture' },
  { id: 'blob-download', re: /\.download\s*=/, fix: 'saveBlob from /persist or downloadCanvas from /spine' },
  { id: 'z-index', re: /(?<![.\w])zIndex(?:=\{?|\s*:\s*)['"]?(\d+)/, test: (m) => Number(m[1]) > LOCAL_Z_MAX, fix: `local layers stay at ${LOCAL_Z_MAX} or below; page layers use var(--hub-z-*)` },
];

function walk(dir, out) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const violations = [];
const report = (file, index, text, rule, fix) => {
  const line = text.slice(0, index).split('\n').length;
  const source = text.split('\n')[line - 1] ?? '';
  const previous = text.split('\n')[line - 2] ?? '';
  if (source.includes(`design-allow ${rule}`) || previous.includes(`design-allow ${rule}`)) return;
  const path = relative(root, file).split('\\').join('/');
  violations.push({ key: `${path} ${rule}`, text: `${path}:${line}  ${rule}  ${fix}` });
};

const blank = (text, re) => text.replace(re, (m) => m.replace(/[^\n]/g, ' '));

function checkCss(file) {
  const raw = readFileSync(file, 'utf8');
  const text = blank(raw, /\/\*[\s\S]*?\*\//g);
  for (const m of text.matchAll(/@keyframes\s+([\w-]+)/g)) {
    if (!m[1].startsWith(`${config.prefix}-`)) report(file, m.index, raw, 'css-prefix', `keyframes ${m[1]} must start with ${config.prefix}-`);
  }
  const scrubbed = blank(text, /@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g);
  for (const m of scrubbed.matchAll(/([^{};]+)\{/g)) {
    const selector = m[1];
    if (selector.trim().startsWith('@')) continue;
    for (const c of selector.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) {
      const name = c[1];
      if (!HUB_CLASS.test(name) && !name.startsWith(`${config.prefix}-`)) {
        report(file, m.index + c.index, raw, 'css-prefix', `.${name} must start with ${config.prefix}- (or override a hub-/ui- class)`);
      }
    }
  }
  for (const m of scrubbed.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)) {
    const [, prop, value] = m;
    if (prop.startsWith('--')) continue;
    if (LITERAL_COLOR.test(value) || (NAMED_COLOR.test(value) && !/url\(/.test(value))) {
      report(file, m.index, raw, 'css-color', `${prop}: use var(--hub-*) tokens or a --${config.prefix}-* token defined once`);
    }
    if (prop === 'z-index' && /^-?\d+$/.test(value.trim()) && Math.abs(Number(value)) > LOCAL_Z_MAX) {
      report(file, m.index, raw, 'css-z-index', `z-index ${value.trim()}: local layers stay at ${LOCAL_Z_MAX} or below; page layers use var(--hub-z-*)`);
    }
  }
}

function checkCode(file) {
  const text = readFileSync(file, 'utf8');
  for (const rule of CODE_RULES) {
    const re = new RegExp(rule.re.source, rule.re.flags.includes('g') ? rule.re.flags : `${rule.re.flags}g`);
    for (const m of text.matchAll(re)) {
      if (!rule.test || rule.test(m)) report(file, m.index, text, rule.id, rule.fix);
    }
  }
}

for (const dir of config.css) for (const f of walk(join(root, dir), [])) if (extname(f) === '.css') checkCss(f);
for (const dir of config.src) {
  for (const f of walk(join(root, dir), [])) if (CODE_EXT.has(extname(f)) && !f.endsWith('.d.ts')) checkCode(f);
}

const BASELINE = join(root, 'hub-design-baseline.json');
const counts = {};
for (const v of violations) counts[v.key] = (counts[v.key] ?? 0) + 1;

if ('write-baseline' in flags) {
  writeFileSync(BASELINE, `${JSON.stringify(Object.fromEntries(Object.entries(counts).sort()), null, 2)}\n`);
  console.log(`baseline: ${violations.length} existing violation(s) recorded in hub-design-baseline.json`);
  process.exit(0);
}

const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
const over = new Set(Object.keys(counts).filter((key) => counts[key] > (baseline[key] ?? 0)));
const fresh = violations.filter((v) => over.has(v.key));
const shrunk = Object.keys(baseline).filter((key) => (counts[key] ?? 0) < baseline[key]);

if (fresh.length) {
  console.log(fresh.map((v) => v.text).join('\n'));
  console.log(`\n${over.size} file/rule pair(s) above the contract baseline. See node_modules/@altterisk/game-hub/DESIGN.md`);
  process.exit(1);
}
if (shrunk.length) console.log(`baseline can shrink for ${shrunk.length} file/rule pair(s): rerun with --write-baseline`);
console.log(violations.length ? `design contract: ok (${violations.length} baselined)` : 'design contract: ok');
