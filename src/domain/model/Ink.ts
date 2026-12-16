/**
 * Handwriting ink of a Note (kind "handwriting"), kept in the node's `metadata.ink` without any
 * change to the sync contract (ADR-006). Vector, compact and device independent:
 *
 *   { "v": 1, "w": 1000, "h": 625, "s": [ { "c": "#e2e8f0", "r": 6, "d": "120,340 3,2 4,1", "p": "kkmn" } ] }
 *
 *  - the drawing area is a fixed grid of `w` × `h` units (16:10), whatever the screen size;
 *  - `d`: the stroke's points as integers, the first absolute, every next one a delta from the
 *    previous (short numbers: a stroke of 200 points is ~1.5 KB);
 *  - `r`: the pen width in grid units at full pressure;
 *  - `p`: pressure per point, one base-36 digit each (0–z = 0–1); absent when the device has
 *    none (mouse), which draws at a constant 0.5.
 *
 * Pure: no DOM, no React (AGENTS.md §3.1). The pad (ui) draws and feeds it points.
 */

export const INK_VERSION = 1;
export const INK_W = 1000;
export const INK_H = 625;
/** Upper bounds that keep a note's metadata small and a hostile payload harmless. */
export const INK_MAX_STROKES = 2000;
export const INK_MAX_POINTS = 4000;

export interface InkPoint {
  /** Grid units (0…INK_W / 0…INK_H). */
  readonly x: number;
  readonly y: number;
  /** 0…1; 0.5 when the device reports none. */
  readonly p: number;
}

export interface InkStroke {
  readonly color: string;
  /** Width in grid units at full pressure. */
  readonly width: number;
  readonly points: readonly InkPoint[];
  /** The device reported real pressure (pen / some touch screens). */
  readonly pressure: boolean;
}

/** The wire shape inside `metadata.ink`. */
export interface InkData {
  readonly v: number;
  readonly w: number;
  readonly h: number;
  readonly s: ReadonlyArray<{ readonly c: string; readonly r: number; readonly d: string; readonly p?: string }>;
}

const COLOR = /^#[0-9a-f]{6}$/i;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The grid point under a pointer at (x, y) inside a box of `width` × `height` px. */
export function toGrid(x: number, y: number, width: number, height: number, pressure: number): InkPoint {
  return {
    x: clamp(Math.round((x / Math.max(1, width)) * INK_W), 0, INK_W),
    y: clamp(Math.round((y / Math.max(1, height)) * INK_H), 0, INK_H),
    p: clamp(pressure, 0, 1),
  };
}

/**
 * Adds a point to a stroke being drawn, skipping one that lands on the same grid cell as the
 * last (a resting pen floods events; they add bytes and nothing to the line).
 */
export function appendPoint(points: readonly InkPoint[], next: InkPoint): InkPoint[] {
  const last = points[points.length - 1];
  if (last && last.x === next.x && last.y === next.y) {
    // same spot: keep the firmer pressure (a press that deepens shows as a thicker dot)
    return next.p > last.p ? [...points.slice(0, -1), next] : (points as InkPoint[]);
  }
  return points.length >= INK_MAX_POINTS ? (points as InkPoint[]) : [...points, next];
}

const pressureDigit = (p: number) => Math.round(clamp(p, 0, 1) * 35).toString(36);

export function encodeInk(strokes: readonly InkStroke[]): InkData {
  return {
    v: INK_VERSION,
    w: INK_W,
    h: INK_H,
    s: strokes
      .filter((s) => s.points.length > 0)
      .slice(0, INK_MAX_STROKES)
      .map((s) => {
        let px = 0;
        let py = 0;
        const d = s.points
          .map((pt, i) => {
            const out = i === 0 ? `${pt.x},${pt.y}` : `${pt.x - px},${pt.y - py}`;
            px = pt.x;
            py = pt.y;
            return out;
          })
          .join(' ');
        const stroke = { c: COLOR.test(s.color) ? s.color.toLowerCase() : '#e2e8f0', r: Math.round(clamp(s.width, 1, 60)), d };
        return s.pressure ? { ...stroke, p: s.points.map((pt) => pressureDigit(pt.p)).join('') } : stroke;
      }),
  };
}

/**
 * Reads `metadata.ink` back. Tolerant: anything malformed (another client, a hand-edited value)
 * yields the strokes that do parse, never an exception. A different grid size is rescaled.
 */
export function decodeInk(raw: unknown): InkStroke[] {
  if (!raw || typeof raw !== 'object') return [];
  const data = raw as Partial<InkData>;
  if (!Array.isArray(data.s)) return [];
  const sx = typeof data.w === 'number' && data.w > 0 ? INK_W / data.w : 1;
  const sy = typeof data.h === 'number' && data.h > 0 ? INK_H / data.h : 1;
  const strokes: InkStroke[] = [];
  for (const item of (data.s as unknown[]).slice(0, INK_MAX_STROKES)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as { c?: unknown; r?: unknown; d?: unknown; p?: unknown };
    if (typeof s.d !== 'string') continue;
    const pairs: string[] = s.d.trim().split(/\s+/).slice(0, INK_MAX_POINTS);
    const pressures = typeof s.p === 'string' ? s.p : '';
    const points: InkPoint[] = [];
    let x = 0;
    let y = 0;
    let ok = true;
    pairs.forEach((pair, i) => {
      const [a, b] = pair.split(',').map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        ok = false;
        return;
      }
      x = i === 0 ? a : x + a;
      y = i === 0 ? b : y + b;
      const digit = parseInt(pressures[i] ?? '', 36);
      points.push({
        x: clamp(Math.round(x * sx), 0, INK_W),
        y: clamp(Math.round(y * sy), 0, INK_H),
        p: Number.isFinite(digit) ? digit / 35 : 0.5,
      });
    });
    if (!ok || points.length === 0) continue;
    strokes.push({
      color: typeof s.c === 'string' && COLOR.test(s.c) ? s.c : '#e2e8f0',
      width: typeof s.r === 'number' && Number.isFinite(s.r) ? clamp(s.r, 1, 60) : 6,
      points,
      pressure: pressures.length > 0,
    });
  }
  return strokes;
}

/** Width of a segment for a point's pressure: never thinner than a third of the pen. */
export const inkWidthAt = (stroke: InkStroke, p: number) => stroke.width * (0.35 + 0.65 * clamp(p, 0, 1));

/**
 * Undo history of the pad: every change (a stroke, a clear) pushes the previous state, so Undo
 * also brings back what Clear removed.
 */
export interface InkHistory {
  readonly strokes: readonly InkStroke[];
  readonly past: ReadonlyArray<readonly InkStroke[]>;
}

export const inkHistory = (strokes: readonly InkStroke[]): InkHistory => ({ strokes, past: [] });

export function inkAddStroke(h: InkHistory, stroke: InkStroke): InkHistory {
  if (stroke.points.length === 0 || h.strokes.length >= INK_MAX_STROKES) return h;
  return { strokes: [...h.strokes, stroke], past: [...h.past, h.strokes] };
}

export function inkClear(h: InkHistory): InkHistory {
  return h.strokes.length === 0 ? h : { strokes: [], past: [...h.past, h.strokes] };
}

export function inkUndo(h: InkHistory): InkHistory {
  if (h.past.length === 0) return h;
  return { strokes: h.past[h.past.length - 1], past: h.past.slice(0, -1) };
}

/**
 * The node's metadata with these strokes as its ink (ADR-006): `ink` set, or removed when there
 * are none. Every other key is kept as is.
 */
export function withInk(metadata: Readonly<Record<string, unknown>>, strokes: readonly InkStroke[]): Record<string, unknown> {
  const next: Record<string, unknown> = { ...metadata };
  if (strokes.length) next.ink = encodeInk(strokes);
  else delete next.ink;
  return next;
}
