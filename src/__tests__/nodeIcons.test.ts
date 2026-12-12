import { describe, expect, it } from 'vitest';
import { createNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { iconKeyOf } from '../ui/nodeIcons';

const n = (type: NodeType, metadata: Record<string, unknown>) =>
  createNode({ workspaceId: 'w', ownerId: 'o', type, title: 't', metadata, hlcTimestamp: '1' });

describe('node icons (preset icon > space icon > subtype icon > type icon)', () => {
  it('a node created from a preset shows its icon', () => {
    expect(iconKeyOf(n(NodeType.TASK, { kind: 'checklist', icon: 'shoppingList' }))).toBe('shoppingList');
    expect(iconKeyOf(n(NodeType.EVENT, { icon: 'appointment' }))).toBe('appointment');
  });
  it('default spaces show their sidebar icon; subtypes have their own', () => {
    expect(iconKeyOf(n(NodeType.SPACE, { catalogKey: 'health' }))).toBe('health');
    expect(iconKeyOf(n(NodeType.KNOWLEDGE, { kind: 'book' }))).toBe('book');
    expect(iconKeyOf(n(NodeType.SPACE, { kind: 'program' }))).toBe('routine');
  });
  it('an icon of another type is never used (card colour stays the type colour); unknown = type icon', () => {
    expect(iconKeyOf(n(NodeType.NOTE, { icon: 'shoppingList' }))).toBeUndefined();
    expect(iconKeyOf(n(NodeType.TASK, { icon: 'nope' }))).toBeUndefined();
    expect(iconKeyOf(n(NodeType.TASK, {}))).toBeUndefined();
  });
});
