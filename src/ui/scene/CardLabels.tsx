import { Billboard, Text } from '@react-three/drei';
import { useMemo, type RefObject } from 'react';
import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { priorityOf } from '../../domain/strategy/DrawerPerspectiveStrategy';
import { labelAnchorY, LabelPlacement } from '../labelPlacement';
import { LABEL } from './cardStyle';
import { LABEL_FONT } from './labelFont';

/** The colour of a card's name, from what that card is to the current selection. */
export function labelColor(state: {
  linkSource: boolean;
  selected: boolean;
  /** A group is lit (selection or clicked line) and this card is outside it. */
  receded: boolean;
  priority: number;
}): string {
  if (state.linkSource) return LABEL.colors.linkSource;
  if (state.selected) return LABEL.colors.selected;
  if (state.receded) return LABEL.colors.receded;
  return state.priority >= LABEL.highPriorityFrom ? LABEL.colors.highPriority : LABEL.colors.normal;
}

/**
 * The names of the cards, always readable: drawn last, never hidden behind cards or glass. The
 * frame loop moves each group with its card (placeLabels); here only text and colour change.
 */
export function CardLabels({
  nodes,
  groups,
  selectedId,
  linkSourceId,
  litGroup,
  placement,
}: {
  nodes: readonly GraphNode[];
  /** One group per card, indexed like `nodes`: the frame loop positions them. */
  groups: RefObject<(THREE.Group | null)[]>;
  selectedId: string | null;
  linkSourceId: string | null;
  /** The lit group (selected node + neighbours, or a clicked line's ends); null when none. */
  litGroup: ReadonlySet<string> | null;
  placement: LabelPlacement;
}) {
  const priorities = useMemo(() => nodes.map((n) => priorityOf(n)), [nodes]);
  return (
    <>
      {nodes.map((n, i) => (
        <group
          key={n.id}
          ref={(el) => {
            groups.current[i] = el;
          }}
        >
          <Billboard>
            <Text
              font={LABEL_FONT}
              fontSize={LABEL.fontSize}
              color={labelColor({
                linkSource: n.id === linkSourceId,
                selected: n.id === selectedId,
                receded: litGroup !== null && !litGroup.has(n.id),
                priority: priorities[i] ?? 1,
              })}
              outlineWidth={LABEL.outlineWidth}
              outlineColor={LABEL.outlineColor}
              outlineOpacity={LABEL.outlineOpacity}
              anchorY={labelAnchorY(n.id === selectedId ? 'below' : placement)}
              renderOrder={10}
            >
              {n.title}
              <meshBasicMaterial depthTest={false} depthWrite={false} transparent toneMapped={false} />
            </Text>
          </Billboard>
        </group>
      ))}
    </>
  );
}
