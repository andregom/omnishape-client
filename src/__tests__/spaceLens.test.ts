import { describe, expect, it } from 'vitest';
import { fadeToward, lensRegion, vortexAngle } from '../ui/spaceLens';

describe('space lens (ROADMAP U.13)', () => {
  it('copies a square centred on the pointer, in WebGL rows (bottom-up)', () => {
    const r = lensRegion(500, 300, 200, 1000, 800);
    expect(r).toEqual({ x: 400, y: 400, size: 200, cx: 0.5, cy: 0.5 });
  });

  it('near an edge the square stays inside the frame and the centre shifts within it', () => {
    const r = lensRegion(20, 790, 200, 1000, 800); // bottom-left corner of the screen
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.cx).toBeCloseTo(0.1);
    expect(r.cy).toBeCloseTo(0.05);
    // a frame smaller than the lens: the square shrinks to fit
    expect(lensRegion(10, 10, 300, 120, 90).size).toBe(90);
  });

  it('twists like a vortex: huge at the pointer, gentle farther out, nothing at the rim', () => {
    const atPointer = vortexAngle(0);
    const near = vortexAngle(0.2);
    const away = vortexAngle(0.6);
    expect(atPointer).toBeGreaterThan(5); // several radians right at the pointer
    expect(near).toBeLessThan(atPointer);
    expect(away).toBeLessThan(near / 3);
    expect(away).toBeGreaterThan(0); // still a swirl, not a hard edge
    expect(vortexAngle(1)).toBe(0); // seamless rim: no outline
    expect(vortexAngle(1.3)).toBe(0);
  });

  it('fades in and out over the fade time, never overshooting', () => {
    expect(fadeToward(0, 1, 0.1, 0.25)).toBeCloseTo(0.4);
    expect(fadeToward(0.9, 1, 0.5, 0.25)).toBe(1);
    expect(fadeToward(0.2, 0, 0.5, 0.25)).toBe(0);
  });
});
