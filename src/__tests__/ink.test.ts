import { describe, expect, it } from 'vitest';
import {
  appendPoint,
  decodeInk,
  encodeInk,
  inkAddStroke,
  inkClear,
  inkHistory,
  inkUndo,
  INK_H,
  INK_W,
  toGrid,
  withInk,
  type InkStroke,
} from '../domain/model/Ink';
import { parseNodeForm } from '../domain/model/NodeFields';
import { NodeType } from '../domain/model/NodeType';
import { hashForNode, nodeIdFromHash } from '../ui/route';

const pen: InkStroke = {
  color: '#38bdf8',
  width: 5,
  pressure: true,
  points: [
    { x: 100, y: 200, p: 0.2 },
    { x: 104, y: 203, p: 0.6 },
    { x: 110, y: 199, p: 1 },
  ],
};
const mouse: InkStroke = { color: '#e2e8f0', width: 11, pressure: false, points: [{ x: 500, y: 300, p: 0.5 }] };

describe('ink format (ADR-006)', () => {
  it('round-trips strokes: delta-encoded points, pressure as base-36 digits', () => {
    const data = encodeInk([pen, mouse]);
    expect(data).toMatchObject({ v: 1, w: INK_W, h: INK_H });
    expect(data.s[0]).toEqual({ c: '#38bdf8', r: 5, d: '100,200 4,3 6,-4', p: '7lz' });
    expect(data.s[1]).toEqual({ c: '#e2e8f0', r: 11, d: '500,300' }); // no pressure: no `p`
    const back = decodeInk(JSON.parse(JSON.stringify(data)));
    expect(back[0].points.map((p) => [p.x, p.y])).toEqual([
      [100, 200],
      [104, 203],
      [110, 199],
    ]);
    expect(back[0].points[2].p).toBe(1);
    expect(back[0].points[0].p).toBeCloseTo(0.2, 1);
    expect(back[1]).toMatchObject({ pressure: false, width: 11, points: [{ x: 500, y: 300, p: 0.5 }] });
  });

  it('is compact: a 200-point stroke stays well under 2 KB', () => {
    const points = Array.from({ length: 200 }, (_, i) => ({ x: 100 + i * 3, y: 300 + Math.round(Math.sin(i / 5) * 40), p: 0.5 }));
    const size = JSON.stringify(encodeInk([{ color: '#e2e8f0', width: 5, pressure: true, points }])).length;
    expect(size).toBeLessThan(2048);
  });

  it('reads malformed input without throwing, keeping what parses', () => {
    expect(decodeInk(undefined)).toEqual([]);
    expect(decodeInk('nope')).toEqual([]);
    expect(decodeInk({ s: 'x' })).toEqual([]);
    const strokes = decodeInk({ v: 1, s: [null, { d: 'a,b' }, { c: 'red', r: 'x', d: '10,10 1,1' }] });
    expect(strokes).toHaveLength(1);
    expect(strokes[0]).toMatchObject({ color: '#e2e8f0', width: 6 });
  });

  it('rescales ink drawn on another grid', () => {
    const [s] = decodeInk({ v: 1, w: 500, h: 312.5, s: [{ c: '#ffffff', r: 4, d: '250,100' }] });
    expect(s.points[0]).toMatchObject({ x: 500, y: 200 });
  });

  it('maps pointer positions onto the grid and clamps them', () => {
    expect(toGrid(200, 125, 400, 250, 0.7)).toEqual({ x: 500, y: 313, p: 0.7 });
    expect(toGrid(-5, 999, 400, 250, 2)).toEqual({ x: 0, y: INK_H, p: 1 });
  });

  it('skips points on the same grid cell, keeping the firmer pressure', () => {
    const a = appendPoint([], { x: 1, y: 1, p: 0.3 });
    const b = appendPoint(a, { x: 1, y: 1, p: 0.2 });
    expect(b).toBe(a);
    expect(appendPoint(a, { x: 1, y: 1, p: 0.9 })).toEqual([{ x: 1, y: 1, p: 0.9 }]);
    expect(appendPoint(a, { x: 2, y: 1, p: 0.3 })).toHaveLength(2);
  });

  it('undo takes back a stroke and also brings back what Clear removed', () => {
    let h = inkHistory([]);
    h = inkAddStroke(h, pen);
    h = inkAddStroke(h, mouse);
    expect(h.strokes).toHaveLength(2);
    h = inkClear(h);
    expect(h.strokes).toHaveLength(0);
    h = inkUndo(h);
    expect(h.strokes).toHaveLength(2);
    h = inkUndo(h);
    expect(h.strokes).toEqual([pen]);
    expect(inkUndo(inkUndo(h))).toEqual(inkHistory([]));
  });

  it('lives in metadata without touching the contract: the form keeps it across edits', () => {
    const ink = encodeInk([pen]);
    const result = parseNodeForm(
      { type: NodeType.NOTE, kind: 'handwriting', title: 'Sketch', contentMarkdown: '', fields: {} },
      { kind: 'handwriting', ink },
    );
    expect(result.ok && result.value.metadata).toMatchObject({ kind: 'handwriting', ink });
  });
});

describe('ink on any node', () => {
  it('sets or removes metadata.ink and keeps every other key', () => {
    const meta = { kind: 'text', startDate: '2026-12-16' };
    const withPen = withInk(meta, [pen]);
    expect(withPen).toEqual({ ...meta, ink: encodeInk([pen]) });
    expect(withInk(withPen, [])).toEqual(meta);
    expect(meta).toEqual({ kind: 'text', startDate: '2026-12-16' }); // never mutated
  });
});

describe('node page route', () => {
  it('reads and writes #/node/<id>', () => {
    expect(nodeIdFromHash(hashForNode('a b/c'))).toBe('a b/c');
    expect(nodeIdFromHash('#/node/123')).toBe('123');
    expect(nodeIdFromHash('#/node/')).toBeNull();
    expect(nodeIdFromHash('')).toBeNull();
    expect(nodeIdFromHash('#other')).toBeNull();
  });
});
