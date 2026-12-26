import { CaptionStyle, Layout } from '../../core/models/style.model';
import { CaptionSegment } from '../../core/models/caption.model';

export function tokens(c: CaptionSegment): CaptionSegment['words'] {
  return c.words.length ? c.words : [{ text: c.text, start: c.start, end: c.end }];
}

let context: CanvasRenderingContext2D | null = null;

// The short edge is always 480 design units. Word centers are relative to the pill center.
export function measure(c: CaptionSegment, s: CaptionStyle, ratio: number): Layout {
  const ctx = (context ??= document.createElement('canvas').getContext('2d')!);
  ctx.font = s.fontSize + 'px ' + s.fontFamily;
  ctx.letterSpacing = s.spacing + 'px';
  const w = 480 * Math.max(1, ratio);
  const h = 480 / Math.min(1, ratio);
  const pad = (s.showBackground ? s.padding : 0) + s.strokeWidth + s.shadow;
  const gap = Math.max(1, ctx.measureText(' ').width);
  const line = s.fontSize * 1.25;
  const rows: number[][] = [[]];
  let used = 0;
  for (const word of tokens(c)) {
    const raw = word.text.trim();
    const width =
      ctx.measureText(s.uppercase ? raw.toUpperCase() : raw).width *
      (word.emphasis ? s.emphasisScale || 1.12 : 1);
    if (used && used + gap + width > w * 0.9 - pad * 2) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(width);
    used += (used ? gap : 0) + width;
  }
  const widths = rows.map((row) => row.reduce((a, b) => a + b, 0) + gap * (row.length - 1));
  const width = Math.max(...widths) + pad * 2;
  const height = rows.length * line + pad;
  const fit = Math.min(1, (w * 0.96) / width, (h * 0.96) / height);
  const points: [number, number][] = [];
  rows.forEach((row, i) => {
    let x = -widths[i] / 2;
    for (const size of row) {
      points.push([(x + size / 2) * fit, (i + 0.5 - rows.length / 2) * line * fit]);
      x += size + gap;
    }
  });
  return { width: width * fit, height: height * fit, fit, points };
}
