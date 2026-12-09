import { tokens } from './tokens.js';
import { parseTierLabel, type TierLabelPart, type TierLabelStyle } from './tiers.js';

export interface TierImageItem {
  src: string | null;
  label: string;
}

export interface TierImageRow {
  label: string;
  color: string;
  items: TierImageItem[];
}

export interface TierImageOptions {
  title?: string;
  footer?: string;
  rows: TierImageRow[];
  size?: number;
  perLine?: number;
  font?: string;
  // Prints each item's label under its picture.
  names?: boolean;
}

const PAD = 16;
const GAP = 4;
const LABEL_W = 120;
const MIN_LINE = 6;
const NAME_H = 30;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Han and kana break between any two characters; everything else breaks at spaces.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const CJK_EDGE = /(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])|(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/u;
const LABEL_SIZE = 28;
const LABEL_SMALL = 18;

type Tok = { text: string; style: TierLabelStyle };
type Word = { toks: Tok[]; space: boolean; cjk: boolean };
type Line = { words: Word[]; width: number };

const fontOf = (style: TierLabelStyle, size: number, family: string, weight: number) =>
  `${style.italic ? 'italic ' : ''}${style.bold ? 800 : weight} ${size}px ${family}`;

// The pieces a line may break between, each keeping its parts' styles.
function toWords(parts: TierLabelPart[]): Word[] {
  const out: Word[] = [];
  let space = false;
  let cur: Word | null = null;
  for (const part of parts) {
    for (const piece of part.text.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) {
        space = true;
        cur = null;
        continue;
      }
      for (const chunk of piece.split(CJK_EDGE).filter(Boolean)) {
        const cjk = CJK.test(chunk);
        if (!cur || space || cjk || cur.cjk) {
          cur = { toks: [], space, cjk };
          out.push(cur);
          space = false;
        }
        cur.toks.push({ text: chunk, style: part });
      }
    }
  }
  return out;
}

interface Pen {
  g: CanvasRenderingContext2D;
  size: number;
  family: string;
  weight: number;
}

function measure({ g, size, family, weight }: Pen, toks: Tok[]): number {
  return toks.reduce((n, t) => {
    g.font = fontOf(t.style, size, family, weight);
    return n + g.measureText(t.text).width;
  }, 0);
}

function spaceWidth({ g, size, family, weight }: Pen): number {
  g.font = fontOf({}, size, family, weight);
  return g.measureText(' ').width;
}

// Fills lines word by word; a word wider than the line is cut into characters only when `cut` allows, else null.
function layout(pen: Pen, words: Word[], width: number, cut: boolean): Line[] | null {
  const lines: Line[] = [];
  const space = spaceWidth(pen);
  let line: Line = { words: [], width: 0 };
  const queue = [...words];
  while (queue.length) {
    const word = queue.shift()!;
    const w = measure(pen, word.toks);
    if (w > width && word.toks.reduce((n, t) => n + [...t.text].length, 0) > 1) {
      if (!cut) return null;
      const chars = word.toks.flatMap((t) => [...t.text].map((ch) => ({ text: ch, style: t.style })));
      queue.unshift(...chars.map((t, k) => ({ toks: [t], space: k === 0 && word.space, cjk: true })));
      continue;
    }
    const gap = line.words.length && word.space ? space : 0;
    if (line.words.length && line.width + gap + w > width) {
      lines.push(line);
      line = { words: [{ ...word, space: false }], width: w };
    } else {
      line.words.push(word);
      line.width += gap + w;
    }
  }
  if (line.words.length) lines.push(line);
  return lines;
}

// Full size; the smaller size if a word or a third line does not fit; then words may break.
function fitLabel(g: CanvasRenderingContext2D, text: string, family: string, width: number): { pen: Pen; lines: Line[] } {
  const words = toWords(parseTierLabel(text));
  const full = { g, size: LABEL_SIZE, family, weight: 500 };
  const big = layout(full, words, width, false);
  if (big && big.length <= 2) return { pen: full, lines: big };
  const small = { ...full, size: LABEL_SMALL };
  return { pen: small, lines: layout(small, words, width, false) ?? layout(small, words, width, true)! };
}

function drawLine(pen: Pen, line: Line, cx: number, y: number): void {
  const { g, size, family, weight } = pen;
  const space = spaceWidth(pen);
  const thick = Math.max(1, size / 16);
  let x = cx - line.width / 2;
  g.textAlign = 'left';
  line.words.forEach((word, i) => {
    if (i > 0 && word.space) x += space;
    for (const t of word.toks) {
      g.font = fontOf(t.style, size, family, weight);
      const w = g.measureText(t.text).width;
      g.fillText(t.text, x, y);
      if (t.style.strike) g.fillRect(x, y - size * 0.06, w, thick);
      if (t.style.underline) g.fillRect(x, y + size * 0.42, w, thick);
      x += w;
    }
  });
}

// A plain name over at most `max` lines.
function nameLines(g: CanvasRenderingContext2D, text: string, family: string, width: number, max: number): { pen: Pen; lines: Line[] } {
  const pen = { g, size: 11, family, weight: 400 };
  return { pen, lines: (layout(pen, toWords([{ text }]), width, true) ?? []).slice(0, max) };
}

function cover(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, s: number): void {
  const k = Math.max(s / img.naturalWidth, s / img.naturalHeight);
  const w = s / k;
  const h = s / k;
  g.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, x, y, s, s);
}

// Draws the rows as a PNG; a missing picture becomes a tile with the item's name.
export async function tierListImage({ title, footer, rows, size = 80, perLine = 10, font = tokens.font.body, names = false }: TierImageOptions): Promise<Blob | null> {
  const c = tokens.color;
  const pictures = new Map<string, HTMLImageElement | null>();
  const srcs = new Set(rows.flatMap((r) => r.items.map((i) => i.src).filter((s): s is string => !!s)));
  await Promise.all([...srcs].map(async (s) => pictures.set(s, await loadImage(s))));

  const cell = size + (names ? NAME_H : 0);
  const line = Math.max(1, Math.min(perLine, Math.max(MIN_LINE, ...rows.map((r) => r.items.length))));
  const width = PAD * 2 + LABEL_W + GAP + line * size + (line - 1) * GAP + GAP * 2;
  const measurer = document.createElement('canvas').getContext('2d');
  if (!measurer) return null;
  const labels = rows.map((r) => fitLabel(measurer, r.label, font, LABEL_W - 12));
  const heights = rows.map((r, i) => {
    const lines = Math.max(1, Math.ceil(r.items.length / line));
    const label = labels[i].lines.length * labels[i].pen.size * 1.2 + 16;
    return Math.max(lines * cell + (lines - 1) * GAP + GAP * 2, label);
  });
  const top = title ? PAD + 40 : PAD;
  const bottom = footer ? PAD + 22 : PAD;
  const height = top + heights.reduce((a, b) => a + b + 1, 0) + bottom;

  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);
  g.fillStyle = c.bg;
  g.fillRect(0, 0, width, height);
  g.textBaseline = 'middle';

  if (title) {
    g.fillStyle = c.text;
    g.font = `bold 22px ${font}`;
    g.fillText(title, PAD, PAD + 14, width - PAD * 2);
  }

  let y = top;
  rows.forEach((row, ri) => {
    const h = heights[ri];
    g.fillStyle = c.surface;
    g.fillRect(PAD, y, width - PAD * 2, h);
    g.fillStyle = row.color;
    g.fillRect(PAD, y, LABEL_W, h);
    g.fillStyle = c.bg;
    const { pen, lines } = labels[ri];
    const label = { ...pen, g };
    lines.forEach((l, i) => drawLine(label, l, PAD + LABEL_W / 2, y + h / 2 + (i - (lines.length - 1) / 2) * pen.size * 1.2));

    row.items.forEach((item, i) => {
      const x = PAD + LABEL_W + GAP * 2 + (i % line) * (size + GAP);
      const iy = y + GAP + Math.floor(i / line) * (cell + GAP);
      const img = item.src ? pictures.get(item.src) : null;
      if (img) cover(g, img, x, iy, size);
      else if (names) {
        g.fillStyle = c.surfaceRaised;
        g.fillRect(x, iy, size, size);
      } else {
        g.fillStyle = c.surfaceRaised;
        g.fillRect(x, iy, size, size);
        g.fillStyle = c.textMuted;
        const { pen, lines: name } = nameLines(g, item.label, font, size - 8, 3);
        name.forEach((l, k) => drawLine(pen, l, x + size / 2, iy + size / 2 + (k - (name.length - 1) / 2) * 13));
      }
      if (names) {
        g.fillStyle = c.textMuted;
        const { pen, lines: name } = nameLines(g, item.label, font, size, 2);
        name.forEach((l, k) => drawLine(pen, l, x + size / 2, iy + size + 8 + k * 13));
      }
    });
    y += h + 1;
  });

  if (footer) {
    g.fillStyle = c.textSubtle;
    g.font = `12px ${font}`;
    g.textAlign = 'right';
    g.fillText(footer, width - PAD, height - PAD - 4);
  }

  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}
