import { describe, expect, it } from 'vitest';
import { NodeType } from '../domain/model/NodeType';
import { cardActionArc } from '../ui/cardActions';
import { autoIconOf, ICON_TYPE, iconChoices, NODE_ICON_PATHS } from '../ui/nodeIcons';

describe('options around the selected card', () => {
  it('spread over the upper semicircle, left to right, all above the card', () => {
    const arc = cardActionArc(6);
    expect(arc).toHaveLength(6);
    for (const p of arc) {
      expect(p.y).toBeLessThan(0); // screen y grows down: negative = above
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(1);
    }
    for (let i = 1; i < arc.length; i++) expect(arc[i].x).toBeGreaterThan(arc[i - 1].x);
    expect(arc[0].x).toBeCloseTo(-arc[5].x); // symmetric
    expect(cardActionArc(1)).toEqual([{ x: 0, y: -1 }]);
    expect(cardActionArc(0)).toEqual([]);
  });
});

describe('icon picker', () => {
  it('offers only icons of the node type (card colour never changes), scope suggestions first', () => {
    const tasks = iconChoices(NodeType.TASK, ['medication', 'book', 'medication']);
    expect(tasks[0]).toBe('medication'); // scope suggestion of the right type, once
    expect(tasks).not.toContain('book'); // a KNOWLEDGE icon is never offered to a task
    expect(tasks.every((k) => ICON_TYPE[k] === NodeType.TASK && !!NODE_ICON_PATHS[k])).toBe(true);
    expect(new Set(tasks).size).toBe(tasks.length);
  });

  it('every type has icons to choose from', () => {
    for (const type of Object.values(NodeType)) expect(iconChoices(type).length, type).toBeGreaterThanOrEqual(2);
  });

  it('"Auto" follows the scope: the preset icon, else the subtype icon, else none (type icon)', () => {
    expect(autoIconOf(NodeType.EVENT, { icon: 'appointment', kind: 'appointment' })).toBe('appointment');
    expect(autoIconOf(NodeType.KNOWLEDGE, { kind: 'book' })).toBe('book');
    expect(autoIconOf(NodeType.NOTE, {})).toBeUndefined();
  });
});
