import { describe, expect, it } from 'vitest';
import { LABEL_PLACEMENTS, labelAnchorY, labelUpOffset } from '../ui/labelPlacement';

describe('labelPlacement', () => {
  it('above sits past the top edge, below past the bottom edge, front on the face', () => {
    const half = 0.5;
    expect(labelUpOffset('above', half)).toBeGreaterThan(half);
    expect(labelUpOffset('below', half)).toBeLessThan(-half);
    const front = labelUpOffset('front', half);
    expect(Math.abs(front)).toBeLessThan(half);
  });

  it('anchors the text on the side it grows from', () => {
    expect(LABEL_PLACEMENTS.map(labelAnchorY)).toEqual(['bottom', 'middle', 'top']);
  });

  it('scales with the card so bigger (priority/hover) cards keep the gap', () => {
    expect(labelUpOffset('above', 1) - labelUpOffset('above', 0.5)).toBeCloseTo(0.5);
  });
});

describe('edgeAnchorOffset (edges meet a node above or below its name)', () => {
  it('above the name is higher than the name, below it is lower, for every placement', async () => {
    const { edgeAnchorOffset, labelUpOffset } = await import('../ui/labelPlacement');
    for (const p of ['above', 'front', 'below'] as const) {
      const name = labelUpOffset(p, 0.5);
      expect(edgeAnchorOffset(p, 0.5, 'above')).toBeGreaterThan(name);
      expect(edgeAnchorOffset(p, 0.5, 'below')).toBeLessThan(name);
    }
    // name above the card: "below the name" sits between the card and the name
    expect(edgeAnchorOffset('above', 0.5, 'below')).toBeGreaterThan(0.5 - 0.11);
  });
});
