import { describe, expect, it } from 'vitest';
import { nextBackdrop, resolveBackdrop } from '../domain/model/Backdrop';
import { createNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';

const space = (metadata: Record<string, unknown>) =>
  createNode({ workspaceId: 'w', ownerId: 'o', type: NodeType.SPACE, title: 's', metadata, hlcTimestamp: '1' });

describe('resolveBackdrop (optional, per-space ready)', () => {
  it('home follows the user preference', () => {
    expect(resolveBackdrop(undefined, 'singularity')).toBe('singularity');
    expect(resolveBackdrop(undefined, 'none')).toBe('none');
  });
  it('a space uses its own choice, otherwise inherits the preference (also for unknown kinds)', () => {
    expect(resolveBackdrop(space({ backdrop: 'singularity' }), 'none')).toBe('singularity');
    expect(resolveBackdrop(space({ backdrop: 'none' }), 'singularity')).toBe('none');
    expect(resolveBackdrop(space({}), 'singularity')).toBe('singularity');
    expect(resolveBackdrop(space({ backdrop: 'nebula' }), 'singularity')).toBe('singularity');
  });
  it('the solar system is a backdrop of its own; the settings chip cycles through all of them', () => {
    expect(resolveBackdrop(undefined, 'solar')).toBe('solar');
    expect(resolveBackdrop(space({ backdrop: 'solar' }), 'none')).toBe('solar');
    expect(nextBackdrop('singularity')).toBe('solar');
    expect(nextBackdrop('solar')).toBe('none');
    expect(nextBackdrop('none')).toBe('singularity');
  });
});
