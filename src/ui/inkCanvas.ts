import { INK_H, INK_W, inkWidthAt, type InkPoint, type InkStroke } from '../domain/model/Ink';

/**
 * Draws ink (domain/model/Ink.ts) on a 2D canvas: shared by the pad that writes it, the carousel
 * card and the node page that show it. Grid units scale to the canvas; each segment takes the
 * width of its pressure, with round caps so the pieces join into one smooth line.
 */
export function drawSegment(ctx: CanvasRenderingContext2D, stroke: InkStroke, a: InkPoint, b: InkPoint, scale: number) {
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = Math.max(0.6, inkWidthAt(stroke, b.p) * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (a === b) {
    ctx.beginPath();
    ctx.arc(a.x * scale, a.y * scale, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(a.x * scale, a.y * scale);
  ctx.lineTo(b.x * scale, b.y * scale);
  ctx.stroke();
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: InkStroke, scale: number) {
  const pts = stroke.points;
  if (pts.length === 1) drawSegment(ctx, stroke, pts[0], pts[0], scale);
  for (let i = 1; i < pts.length; i++) drawSegment(ctx, stroke, pts[i - 1], pts[i], scale);
}

/**
 * Sizes the canvas to its box (sharp on high-density screens) and draws every stroke.
 * Returns the scale (CSS px per grid unit) for incremental drawing afterwards.
 */
export function paintInk(canvas: HTMLCanvasElement, strokes: readonly InkStroke[]): number {
  const cssW = canvas.clientWidth || 1;
  const cssH = canvas.clientHeight || (cssW * INK_H) / INK_W;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  const scale = cssW / INK_W;
  if (!ctx) return scale;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  for (const s of strokes) drawStroke(ctx, s, scale);
  return scale;
}
