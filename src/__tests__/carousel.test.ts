import { describe, expect, it } from 'vitest';
import {
  CAROUSEL,
  carouselPitch,
  carouselStep,
  carouselWindow,
  dotWindow,
  poseTransform,
  releaseStep,
  slotPose,
} from '../ui/panel/carousel';
import { DRAG_THRESHOLD_PX, GestureArbiter } from '../ui/scene/gestureArbiter';
import { CONTENT_PANELS, HOME_PANEL, panelsFor } from '../ui/panel/contentPanels';
import { PANEL_VIEWS } from '../ui/components/contentPanelViews';
import type { GraphNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import en from '../ui/i18n/locales/en.json';
import ptBR from '../ui/i18n/locales/pt-BR.json';

const ids = ['a', 'b', 'c', 'd', 'e'];

describe('carousel row', () => {
  it('places the current panel in the middle and its neighbours around it, no wrap-around', () => {
    expect(carouselWindow(ids, 'c')).toEqual([
      { id: 'c', slot: 0 },
      { id: 'd', slot: 1 },
      { id: 'b', slot: -1 },
      { id: 'e', slot: 2 },
      { id: 'a', slot: -2 },
    ]);
    expect(carouselWindow(ids, 'a').map((s) => s.slot)).toEqual([0, 1, 2]); // nothing on the left
    expect(carouselWindow(['a'], 'a')).toEqual([{ id: 'a', slot: 0 }]);
  });

  it('is empty when the current panel is not in the row', () => {
    expect(carouselWindow(ids, 'zz')).toEqual([]);
  });

  it('steps both ways and stops at the ends', () => {
    expect(carouselStep(ids, 'a', 1)).toBe('b');
    expect(carouselStep(ids, 'c', -2)).toBe('a');
    expect(carouselStep(ids, 'a', -1)).toBeNull();
    expect(carouselStep(ids, 'e', 1)).toBeNull();
    expect(carouselStep(['a'], 'a', 1)).toBeNull();
    expect(carouselStep(ids, 'zz', 1)).toBeNull();
  });
});

describe('content panels (the developers\' show/hide list)', () => {
  const node = { id: 'n', type: NodeType.NOTE, title: 'x', contentMarkdown: '', metadata: {} } as unknown as GraphNode;

  it('shows the panels marked to show, in the list order, information first', () => {
    const shown = panelsFor(node);
    expect(shown[0]).toBe(HOME_PANEL);
    expect(shown).toEqual(CONTENT_PANELS.filter((p) => p.show).map((p) => p.id));
  });

  it('hiding a panel is one flag; the information panel can never be hidden', () => {
    expect(panelsFor(node, [{ id: 'details', show: false }, { id: 'handwriting', show: false }, { id: 'agentChat', show: true }])).toEqual([
      'details',
      'agentChat',
    ]);
    expect(panelsFor(node, [{ id: 'recordings', show: true }])).toEqual(['details', 'recordings']);
  });

  it('every panel in the list has a view (a new panel without one fails here)', () => {
    for (const p of CONTENT_PANELS) {
      expect(PANEL_VIEWS[p.id], p.id).toBeDefined();
      expect(typeof PANEL_VIEWS[p.id].Preview).toBe('function');
      if (p.id !== HOME_PANEL) expect(typeof PANEL_VIEWS[p.id].Full, p.id).toBe('function');
    }
  });

  it('every panel has its texts in both languages', () => {
    for (const p of CONTENT_PANELS) {
      for (const loc of [en, ptBR] as Record<string, Record<string, { title?: string }>>[]) {
        expect(loc.panel[p.id]?.title, p.id).toBeTruthy();
      }
    }
  });
});

describe('carousel poses', () => {
  it('centre is flat, near and whole; sides turn their outer edge away and step back', () => {
    const c = slotPose(0);
    expect(c).toMatchObject({ x: 0, turn: 0, scale: 1, opacity: 1 });
    expect(Math.abs(c.z)).toBe(0);
    const right = slotPose(1);
    const left = slotPose(-1);
    expect(right.turn).toBe(CAROUSEL.turnDeg); // rotateY(+) sends the right (outer) edge away
    expect(left.turn).toBe(-CAROUSEL.turnDeg);
    expect(right.z).toBeLessThan(0);
    expect(right.x).toBeCloseTo(CAROUSEL.pitch);
    expect(left.x).toBeCloseTo(-CAROUSEL.pitch);
  });

  it('is continuous between slots (a drag moves every card smoothly)', () => {
    for (let p = -2; p <= 2; p += 0.05) {
      const a = slotPose(p);
      const b = slotPose(p + 0.01);
      expect(Math.abs(a.turn - b.turn)).toBeLessThan(1);
      expect(Math.abs(a.opacity - b.opacity)).toBeLessThan(0.05);
      expect(Math.abs(a.x - b.x)).toBeLessThan(0.02);
    }
  });

  it('cards beyond the first side slot are invisible (they only enter or leave)', () => {
    expect(slotPose(2).opacity).toBe(0);
    expect(slotPose(-2).opacity).toBe(0);
  });

  it('reduced motion: no turn and no depth, same layout', () => {
    const p = slotPose(1, true);
    expect(p.turn).toBe(0);
    expect(p.z).toBe(0);
    expect(p.x).toBeCloseTo(CAROUSEL.pitch);
  });

  it('every pose uses the same list of transform functions (the browser interpolates each)', () => {
    const shape = (s: string) => s.replace(/[-\d.]+(px|deg)?/g, 'n');
    expect(shape(poseTransform(slotPose(0), 500))).toBe(shape(poseTransform(slotPose(-1.3), 500)));
  });
});

describe('carousel pitch', () => {
  const peekOf = (stageW: number, cardW: number) => {
    const inner = carouselPitch(stageW, cardW) * cardW - (CAROUSEL.sideScale * cardW) / 2;
    return stageW / 2 - inner; // px of the side card inside the stage
  };
  it('side cards never overlap the sheet', () => {
    for (const [W, w] of [[300, 280], [876, 544], [2000, 544]]) {
      const inner = carouselPitch(W, w) * w - (CAROUSEL.sideScale * w) / 2;
      expect(inner).toBeGreaterThanOrEqual(w / 2 + CAROUSEL.gapPx - 0.01);
    }
  });
  it('a good share of a side card shows on a laptop, and its edge still peeks in on a phone', () => {
    expect(peekOf(876, 544)).toBeGreaterThan(120);
    expect(peekOf(335, 231)).toBeGreaterThan(20);
  });
});

describe('carousel release', () => {
  it('goes to the next card when dragged left far enough or flicked, previous for right', () => {
    expect(releaseStep(-0.5, 0)).toBe(1);
    expect(releaseStep(0.5, 0)).toBe(-1);
    expect(releaseStep(-0.05, -1)).toBe(1); // a quick flick
    expect(releaseStep(0.05, 1)).toBe(-1);
    expect(releaseStep(0.1, 0.1)).toBe(0); // a short slow drag springs back
  });

  it('a press is a click until it travels past the scene threshold (the same arbiter)', () => {
    const arb = new GestureArbiter();
    expect(arb.pressCard(1, 'touch', 100, 100)).toBe(true);
    expect(arb.moveCard(1, 100 + DRAG_THRESHOLD_PX.touch - 1, 100)).toBe('still');
    expect(arb.moveCard(1, 100 + DRAG_THRESHOLD_PX.touch + 1, 100)).toBe('dragStart');
    expect(arb.release(1)).toEqual({ moved: true });
    // a second finger turns a touch press into a two-finger gesture: never a swipe
    arb.pointerDown(1, 'touch', true);
    arb.pressCard(1, 'touch', 0, 0);
    expect(arb.pointerDown(2, 'touch')).toBe('cancelPress');
    expect(arb.pressing).toBe(false);
  });
});

describe('carousel dots', () => {
  it('shows all dots for a small space and a window around the current one otherwise', () => {
    expect(dotWindow(4, 2)).toEqual([0, 1, 2, 3]);
    expect(dotWindow(20, 0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(dotWindow(20, 10)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(dotWindow(20, 19)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });
});
