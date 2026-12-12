import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GraphNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { labelColor } from '../ui/scene/CardLabels';
import { LABEL, SELECTION } from '../ui/scene/cardStyle';
import { glideCards, hoverCards, poseCards, recedeCards, selectedDepth } from '../ui/scene/frame/cardMotion';
import { CardFrame, CloudView, PointerTilt } from '../ui/scene/frame/frameState';

const node = (id: string) => ({ id, type: NodeType.NOTE, title: id, metadata: {} }) as unknown as GraphNode;

/** A camera at z=10 looking down -z at the origin, no cloud transform. */
function viewAtZ10(): CloudView {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const view = new CloudView();
  view.update(camera, null);
  return view;
}

describe('card frame: the per-card buffers', () => {
  it('new cards start at their targets; the same count keeps positions (cards glide)', () => {
    const frame = new CardFrame();
    const targets = new Map([['a', { x: 1, y: 2, z: 3 }]]);
    frame.fit([node('a')], targets);
    expect(Array.from(frame.positions)).toEqual([1, 2, 3]);
    frame.fit([node('b')], new Map([['b', { x: 9, y: 9, z: 9 }]]));
    expect(Array.from(frame.positions)).toEqual([1, 2, 3]);
    expect(frame.ready(1)).toBe(true);
    expect(frame.ready(2)).toBe(false);
  });

  it('a card held by a press does not glide; the others do', () => {
    const frame = new CardFrame();
    const nodes = [node('a'), node('b')];
    frame.fit(nodes, new Map([['a', { x: 0, y: 0, z: 0 }], ['b', { x: 0, y: 0, z: 0 }]]));
    glideCards(frame, nodes, new Map([['a', { x: 10, y: 0, z: 0 }], ['b', { x: 10, y: 0, z: 0 }]]), 0.5, 0);
    expect(frame.positions[0]).toBe(0); // held
    expect(frame.positions[3]).toBeCloseTo(5);
  });
});

describe('frame steps: the selected card stays in front (law F7)', () => {
  it('a card nearer than the selected one recedes behind it; farther cards stay', () => {
    const view = viewAtZ10();
    const frame = new CardFrame();
    const nodes = [node('sel'), node('near'), node('far')];
    frame.fit(nodes, new Map([['sel', { x: 0, y: 0, z: 0 }], ['near', { x: 1, y: 0, z: 4 }], ['far', { x: 0, y: 0, z: -5 }]]));
    frame.baseScales = [1, 1, 1];
    const sel = selectedDepth(frame, view, 0, 3);
    expect(sel).toBeCloseTo(10);
    recedeCards(frame, view, 3, 0, sel, 1);
    expect(frame.recede[0]).toBe(0);
    expect(frame.recede[1]).toBeCloseTo(sel + SELECTION.frontGap - 6); // its depth was 6
    expect(frame.recede[2]).toBe(0);
    poseCards(frame, view, 3, 0, new PointerTilt(), null);
    // receded along its line of sight: deeper than the selected card, same direction from the eye
    expect(frame.depth[1]).toBeGreaterThan(frame.depth[0]);
    const dir = new THREE.Vector3(frame.centres[3], frame.centres[4], frame.centres[5] - 10).normalize();
    expect(dir.x / dir.z).toBeCloseTo(1 / -6);
  });

  it('hover eases in faster than out, and the selected card is a little larger', () => {
    const frame = new CardFrame();
    frame.fit([node('a'), node('b')], new Map());
    frame.baseScales = [1, 1];
    hoverCards(frame, 2, 0, 0.1);
    const inStep = frame.hover[0];
    hoverCards(frame, 2, -1, 0.1);
    expect(inStep - frame.hover[0]).toBeLessThan(inStep);
    frame.hover.fill(0);
    poseCards(frame, viewAtZ10(), 2, 1, new PointerTilt(), null);
    expect(frame.scales[1]).toBeCloseTo(SELECTION.scale);
    expect(frame.scales[0]).toBeCloseTo(1);
  });
});

describe('names', () => {
  it('colour by role: link source, selected, outside the lit group, priority', () => {
    const base = { linkSource: false, selected: false, receded: false, priority: 1 };
    expect(labelColor({ ...base, linkSource: true, selected: true })).toBe(LABEL.colors.linkSource);
    expect(labelColor({ ...base, selected: true, receded: true })).toBe(LABEL.colors.selected);
    expect(labelColor({ ...base, receded: true, priority: 5 })).toBe(LABEL.colors.receded);
    expect(labelColor({ ...base, priority: LABEL.highPriorityFrom })).toBe(LABEL.colors.highPriority);
    expect(labelColor(base)).toBe(LABEL.colors.normal);
  });
});
