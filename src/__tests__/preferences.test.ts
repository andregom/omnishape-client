import { describe, expect, it } from 'vitest';
import { createNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import { preferencesNodeId, readPreferences } from '../domain/model/Preferences';
import { childrenOf } from '../domain/model/Space';

const node = (metadata: Record<string, unknown>) =>
  createNode({ workspaceId: 'w', ownerId: 'o', type: NodeType.NOTE, title: 'p', metadata, hlcTimestamp: '1' });

describe('synced preferences (#9)', () => {
  it('reads only valid values from the system node', () => {
    const prefs = readPreferences(
      node({ system: 'preferences', homeBackdrop: 'none', motion: false, labelPlacement: 'sideways', completionMode: 'simple' }),
    );
    expect(prefs).toEqual({ homeBackdrop: 'none', motion: false, completionMode: 'simple' });
    expect(readPreferences(node({ homeBackdrop: 'none' }))).toEqual({}); // not a preferences node
    expect(readPreferences(node({ system: 'preferences', homeBackdrop: 'solar', cloudArrangement: 'orbits' }))).toEqual({
      homeBackdrop: 'solar',
      cloudArrangement: 'orbits',
    });
    expect(readPreferences(node({ system: 'preferences', cloudArrangement: 'spiral' }))).toEqual({});
  });
  it('same id on every device of a user; system nodes never shown', () => {
    expect(preferencesNodeId('w', 'o')).toBe(preferencesNodeId('w', 'o'));
    expect(preferencesNodeId('w', 'o')).not.toBe(preferencesNodeId('w', 'other'));
    const hidden = node({ system: 'preferences' });
    expect(childrenOf([hidden, node({})], null)).toHaveLength(1);
  });
});
