import { GraphNode } from '../model/GraphNode';
import { NodeType } from '../model/NodeType';
import { Vec3 } from '../model/Vec3';
import { ILayoutStrategy, LayoutKind } from '../port/ILayoutStrategy';
import { priorityOf } from './DrawerPerspectiveStrategy';

/**
 * The orbits, from the centre outwards, each a group of node types: the spaces (containers)
 * closest to the centre, then what is to be done (tasks, events), then reference material
 * (knowledge, documents, notes), and what is done drifts to the outermost orbit. Within an
 * orbit, cards of the same type sit next to each other.
 */
export const ORBIT_GROUPS: readonly (readonly NodeType[])[] = [
  [NodeType.SPACE],
  [NodeType.TASK, NodeType.EVENT],
  [NodeType.KNOWLEDGE, NodeType.DOCUMENT, NodeType.NOTE],
  [NodeType.COMPLETED],
];
const TYPE_ORDER: readonly NodeType[] = ORBIT_GROUPS.flat();

/** Which orbit group a type belongs to (an unknown type goes with the reference material). */
export function orbitGroupOf(type: NodeType): number {
  const i = ORBIT_GROUPS.findIndex((group) => group.includes(type));
  return i < 0 ? 2 : i;
}

/** Radius of the innermost orbit: clear of the singularity's disk and of the sun. */
export const FIRST_ORBIT_RADIUS = 3.2;
/** Distance between two neighbouring orbits (a card and its name fit between them). */
export const ORBIT_GAP = 2.1;
/** Least arc between two cards on the same orbit; a fuller orbit continues on the next one. */
export const ORBIT_ARC_SPACING = 2.3;
/** Orbits are tilted a little, alternately up and down, so cards of neighbouring orbits do not line up on screen. */
export const ORBIT_INCLINATION = 0.14;
/** Each orbit's tilt axis turns by this much from the previous one (radians). */
export const ORBIT_NODE_STEP = 1.2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** One orbit: a circle around the origin, tilted by `inclination` about an axis turned by `node`. */
export interface OrbitRing {
  readonly radius: number;
  readonly inclination: number;
  /** Turn of the tilt axis about the vertical (radians). */
  readonly node: number;
  /** Angle of the first card on the orbit (radians); the others follow at equal steps. */
  readonly phase: number;
  /** The nodes on this orbit, in order. */
  readonly ids: readonly string[];
}

/** How many cards fit on an orbit of this radius. */
export function orbitCapacity(radius: number): number {
  return Math.max(1, Math.floor((2 * Math.PI * radius) / ORBIT_ARC_SPACING));
}

/** The point at angle `theta` on an orbit (pure math, shared by the layout and the orbit guides). */
export function orbitPoint(ring: Pick<OrbitRing, 'radius' | 'inclination' | 'node'>, theta: number): Vec3 {
  const x = ring.radius * Math.cos(theta);
  const s = ring.radius * Math.sin(theta);
  const y = s * Math.sin(ring.inclination);
  const z = s * Math.cos(ring.inclination);
  const cn = Math.cos(ring.node);
  const sn = Math.sin(ring.node);
  return { x: x * cn + z * sn, y, z: -x * sn + z * cn };
}

/**
 * The orbits of a set of nodes: grouped by ORBIT_GROUPS (empty groups take no orbit), by type
 * then the most important first within a group (priority, then creation); a group too large
 * for its orbit continues on the next one. Deterministic: the same nodes give the same orbits.
 */
export function orbitRings(nodes: readonly GraphNode[]): OrbitRing[] {
  const typeRank = (type: NodeType) => {
    const i = TYPE_ORDER.indexOf(type);
    return i < 0 ? TYPE_ORDER.length : i;
  };
  const sorted = [...nodes].sort(
    (a, b) =>
      orbitGroupOf(a.type) - orbitGroupOf(b.type) ||
      typeRank(a.type) - typeRank(b.type) ||
      priorityOf(b) - priorityOf(a) ||
      a.hlcTimestamp.localeCompare(b.hlcTimestamp) ||
      a.id.localeCompare(b.id),
  );
  const rings: OrbitRing[] = [];
  let i = 0;
  while (i < sorted.length) {
    const k = rings.length;
    const radius = FIRST_ORBIT_RADIUS + k * ORBIT_GAP;
    const group = orbitGroupOf(sorted[i].type);
    const ids: string[] = [];
    const capacity = orbitCapacity(radius);
    while (i < sorted.length && orbitGroupOf(sorted[i].type) === group && ids.length < capacity) ids.push(sorted[i++].id);
    rings.push({
      radius,
      inclination: (k % 2 === 0 ? 1 : -1) * ORBIT_INCLINATION,
      node: k * ORBIT_NODE_STEP,
      phase: k * GOLDEN_ANGLE,
      ids,
    });
  }
  return rings;
}

/** 3D cloud arranged in orbits around the centre (CloudArrangement 'orbits'): a variant of CLOUD_3D. */
export class OrbitRingsStrategy implements ILayoutStrategy {
  readonly kind = LayoutKind.CLOUD_3D;

  computeTargets(nodes: readonly GraphNode[]): Map<string, Vec3> {
    const targets = new Map<string, Vec3>();
    for (const ring of orbitRings(nodes)) {
      const step = (2 * Math.PI) / ring.ids.length;
      ring.ids.forEach((id, j) => targets.set(id, orbitPoint(ring, ring.phase + j * step)));
    }
    return targets;
  }
}
