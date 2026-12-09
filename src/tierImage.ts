import { tokens } from './tokens.js';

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

function wrapLines(g: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of [...text]) {
    if (g.measureText(line + ch).width > width && line) {
      out.push(line);
      line = ch.trimStart();
      if (out.length === max) break;
    } else line += ch;
  }
  if (out.length < max && line) out.push(line);
  return out;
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
  const heights = rows.map((r) => {
    const lines = Math.max(1, Math.ceil(r.items.length / line));
    return lines * cell + (lines - 1) * GAP + GAP * 2;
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
    g.textAlign = 'center';
    const labelSize = row.label.length > 3 ? 16 : 28;
    g.font = `bold ${labelSize}px ${font}`;
    const lines = wrapLines(g, row.label, LABEL_W - 12, Math.max(1, Math.floor(h / (labelSize * 1.2))));
    lines.forEach((t, i) => g.fillText(t, PAD + LABEL_W / 2, y + h / 2 + (i - (lines.length - 1) / 2) * labelSize * 1.2));
    g.textAlign = 'left';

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
        g.font = `11px ${font}`;
        g.textAlign = 'center';
        const name = wrapLines(g, item.label, size - 8, 3);
        name.forEach((t, k) => g.fillText(t, x + size / 2, iy + size / 2 + (k - (name.length - 1) / 2) * 13));
        g.textAlign = 'left';
      }
      if (names) {
        g.fillStyle = c.textMuted;
        g.font = `11px ${font}`;
        g.textAlign = 'center';
        wrapLines(g, item.label, size, 2).forEach((t, k) => g.fillText(t, x + size / 2, iy + size + 8 + k * 13));
        g.textAlign = 'left';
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
