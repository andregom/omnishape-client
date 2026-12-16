import { ThreeEvent, useThree } from '@react-three/fiber';
import { Billboard, Html, Text } from '@react-three/drei';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { DIRECTED, EdgeStyle, SceneEdge, trailOf } from '../../domain/model/EdgeView';
import { GraphNode } from '../../domain/model/GraphNode';
import { isolateFromScene } from '../overlayEvents';
import { LABEL_FONT } from '../scene/labelFont';
import { useGraphStore } from '../store/graphStore';

/**
 * Edges of the scene (docs/roadmap/ARESTAS.md): thick screen-space lines coloured by relation,
 * a discreet label on each saying what the relation is, arrows on directed relations, and the
 * "Trail" dropdown under the selected card, which walks to a related node (even in another space).
 *
 * Drawn from the parent's frame loop (`update`), right after the card anchors are computed, so the
 * lines never lag a frame behind the cards. Nothing is allocated per frame (Iris Xe invariant).
 */
export const EDGE_COLOR: Readonly<Record<EdgeStyle, string>> = {
  reference: '#38bdf8', // Relation: sky
  blocks: '#fb923c', // Blocks: orange
  contains: '#34d399', // Contains: emerald
  affinity: '#94a3b8', // Related themes: slate, thinner
  shared: '#c084fc', // Shared content: violet, dashed
};

/**
 * Lines share a material per band (width, dash and blending are per material in LineMaterial).
 * At rest every edge is a thin, elegant line; selecting a node or clicking a line lights its
 * group up like a laser: a wide additive glow in the relation's colour, pulsing softly, and a
 * bright near-white core on top, while the other edges fade.
 */
type Band = 'strong' | 'faint' | 'dashed' | 'laserGlow' | 'laserCore';
const BAND_OF: Readonly<Record<EdgeStyle, Band>> = {
  reference: 'strong',
  blocks: 'strong',
  contains: 'strong',
  affinity: 'faint',
  shared: 'dashed',
};
const BASE_BANDS: readonly Band[] = ['strong', 'faint', 'dashed'];
const LASER_BANDS: readonly Band[] = ['laserGlow', 'laserCore'];
/** Width in CSS pixels, opacity, dash, additive blending. */
const BAND_SPEC: Readonly<Record<Band, { width: number; opacity: number; dashed?: boolean; additive?: boolean }>> = {
  strong: { width: 1.6, opacity: 0.85 },
  faint: { width: 1.1, opacity: 0.6 },
  dashed: { width: 1.5, opacity: 0.85, dashed: true },
  laserGlow: { width: 10, opacity: 0.3, additive: true },
  laserCore: { width: 2.4, opacity: 1, additive: true },
};
/** Glow opacity pulse (laser hum): base ± amplitude, in radians per second. */
const GLOW_BASE = 0.3;
const GLOW_PULSE = 0.1;
const GLOW_SPEED = 3.2;
/** Laser core: the relation's colour pushed this far toward white. */
const CORE_WHITE = 0.6;
/** Extra pick margin around a line, in pixels: thin lines stay easy to click. */
const PICK_MARGIN_PX = 10;
/** Line bounds (local units): larger than any layout, so picking never skips a moved line. */
const SCENE_BOUND = 1e4;
const BACKGROUND = new THREE.Color('#0b1020');
const WHITE = new THREE.Color('#ffffff');
/** Edges outside the selected group fade this far toward the background. */
const DIM = 0.8;
const ARROW_H = 0.26;
const arrowGeometry = new THREE.ConeGeometry(0.09, ARROW_H, 12);

const _dir = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _matrix = new THREE.Matrix4();

type Item = readonly [number, number, SceneEdge];

interface BandMesh {
  readonly band: Band;
  readonly line: LineSegments2;
  readonly positions: Float32Array;
  readonly distances: Float32Array | null;
  readonly items: Item[];
}

function makeBand(band: Band, items: Item[]): BandMesh {
  const spec = BAND_SPEC[band];
  const slots = Math.max(items.length, 1); // a geometry needs at least one segment
  const positions = new Float32Array(slots * 6);
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(positions); // keeps this very array: the frame loop writes into it
  geometry.setColors(new Float32Array(slots * 6));
  let distances: Float32Array | null = null;
  if (spec.dashed) {
    // own distance buffer, refilled per frame (LineSegments2.computeLineDistances allocates)
    distances = new Float32Array(slots * 2);
    const buffer = new THREE.InstancedInterleavedBuffer(distances, 2, 1);
    geometry.setAttribute('instanceDistanceStart', new THREE.InterleavedBufferAttribute(buffer, 1, 0));
    geometry.setAttribute('instanceDistanceEnd', new THREE.InterleavedBufferAttribute(buffer, 1, 1));
  }
  geometry.instanceCount = items.length;
  // the ends move every frame: bounds computed once (from the zeroed buffer) would make every
  // pick ray miss, so the bounds cover the whole scene (culling is off anyway)
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), SCENE_BOUND);
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(-SCENE_BOUND, -SCENE_BOUND, -SCENE_BOUND),
    new THREE.Vector3(SCENE_BOUND, SCENE_BOUND, SCENE_BOUND),
  );
  const material = new LineMaterial({
    vertexColors: true,
    linewidth: spec.width,
    transparent: true,
    opacity: spec.opacity,
    dashed: !!spec.dashed,
    dashSize: 0.2,
    gapSize: 0.12,
    depthWrite: false,
    blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const line = new LineSegments2(geometry, material);
  line.frustumCulled = false;
  // only the resting lines are picked (clicking one selects its group); the laser never is
  if (spec.additive) line.raycast = () => {};
  return { band, line, positions, distances, items };
}

export interface EdgeLayerHandle {
  /**
   * Called every frame after the anchors: `anchors` holds each visible node's edge end (local
   * space, 3 floats per node); `trailAt` is where the Trail sits (under the selected card), or null.
   */
  update(anchors: Float32Array, trailAt: THREE.Vector3 | null, time: number): void;
}

interface Props {
  readonly nodes: readonly GraphNode[];
  readonly scene: readonly SceneEdge[];
  readonly selectedId: string | null;
  readonly visible: boolean;
  /** Laser pulse on (the "Move" preference and no reduced motion). */
  readonly animate: boolean;
}

export const EdgeLayer = forwardRef<EdgeLayerHandle, Props>(function EdgeLayer(
  { nodes, scene, selectedId, visible, animate },
  ref,
) {
  const { t } = useTranslation();
  const allNodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const followTrail = useGraphStore((s) => s.followTrail);
  const panelForward = useGraphStore((s) => s.panelForward);
  const selectedEdgeKey = useGraphStore((s) => s.selectedEdgeKey);
  const selectEdge = useGraphStore((s) => s.selectEdge);
  const raycaster = useThree((s) => s.raycaster);
  useEffect(() => {
    raycaster.params.Line2 = { threshold: PICK_MARGIN_PX };
  }, [raycaster]);
  const arrowRef = useRef<THREE.InstancedMesh>(null);
  const labelRefs = useRef<(THREE.Group | null)[]>([]);
  const trailRef = useRef<THREE.Group>(null);

  const items = useMemo<Item[]>(() => {
    const index = new Map(nodes.map((n, i) => [n.id, i]));
    const out: Item[] = [];
    for (const e of scene) {
      const a = index.get(e.sourceId);
      const b = index.get(e.targetId);
      if (a !== undefined && b !== undefined) out.push([a, b, e]);
    }
    return out;
  }, [nodes, scene]);
  const arrows = useMemo(() => items.filter(([, , e]) => DIRECTED.has(e.style)), [items]);
  /** Labels of edges joining the same two nodes stack upward instead of overlapping. */
  const stack = useMemo(() => {
    const seen = new Map<string, number>();
    return items.map(([a, b]) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      return n;
    });
  }, [items]);

  /**
   * The lit group: the clicked line alone, or every edge touching the selected node. While
   * anything is selected, edges outside the group fade.
   */
  const hot = (e: SceneEdge) =>
    selectedEdgeKey ? e.key === selectedEdgeKey : !!selectedId && (e.sourceId === selectedId || e.targetId === selectedId);
  const anySelected = !!selectedEdgeKey || !!selectedId;
  const hotKey = useMemo(
    () => items.filter(([, , e]) => hot(e)).map(([, , e]) => e.key).join('|'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, selectedId, selectedEdgeKey],
  );

  const baseBands = useMemo(
    () => BASE_BANDS.map((band) => makeBand(band, items.filter(([, , e]) => BAND_OF[e.style] === band))),
    [items],
  );
  const laserBands = useMemo(() => {
    const lit = new Set(hotKey ? hotKey.split('|') : []);
    const litItems = items.filter(([, , e]) => lit.has(e.key));
    return LASER_BANDS.map((band) => makeBand(band, litItems));
  }, [items, hotKey]);
  const bands = useMemo(() => [...baseBands, ...laserBands], [baseBands, laserBands]);
  useEffect(
    () => () => {
      for (const b of baseBands) {
        b.line.geometry.dispose();
        b.line.material.dispose();
      }
    },
    [baseBands],
  );
  useEffect(
    () => () => {
      for (const b of laserBands) {
        b.line.geometry.dispose();
        b.line.material.dispose();
      }
    },
    [laserBands],
  );

  // colours: on change of edges or selection, never per frame
  useEffect(() => {
    const c = new THREE.Color();
    for (const b of bands) {
      const colours = new Float32Array(Math.max(b.items.length, 1) * 6);
      b.items.forEach(([, , e], k) => {
        c.set(EDGE_COLOR[e.style]);
        if (b.band === 'laserCore') c.lerp(WHITE, CORE_WHITE);
        else if (b.band !== 'laserGlow' && anySelected && !hot(e)) c.lerp(BACKGROUND, DIM);
        colours.set([c.r, c.g, c.b, c.r, c.g, c.b], k * 6);
      });
      b.line.geometry.setColors(colours);
    }
    const mesh = arrowRef.current;
    if (mesh) {
      arrows.forEach(([, , e], k) => {
        c.set(EDGE_COLOR[e.style]);
        if (hot(e)) c.lerp(WHITE, 0.35);
        else if (anySelected) c.lerp(BACKGROUND, DIM);
        mesh.setColorAt(k, c);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bands, arrows, selectedId, selectedEdgeKey]);

  useImperativeHandle(
    ref,
    () => ({
      update(anchors, trailAt, time) {
        if (anchors.length !== nodes.length * 3) return;
        for (const b of bands) {
          const p = b.positions;
          for (let k = 0; k < b.items.length; k++) {
            const a = b.items[k][0] * 3;
            const z = b.items[k][1] * 3;
            p[k * 6] = anchors[a];
            p[k * 6 + 1] = anchors[a + 1];
            p[k * 6 + 2] = anchors[a + 2];
            p[k * 6 + 3] = anchors[z];
            p[k * 6 + 4] = anchors[z + 1];
            p[k * 6 + 5] = anchors[z + 2];
            if (b.distances) {
              b.distances[k * 2] = 0;
              b.distances[k * 2 + 1] = Math.hypot(
                anchors[z] - anchors[a],
                anchors[z + 1] - anchors[a + 1],
                anchors[z + 2] - anchors[a + 2],
              );
            }
          }
          const g = b.line.geometry;
          (g.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
          if (b.distances) (g.attributes.instanceDistanceStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
        }
        // labels at the middle of their line
        for (let k = 0; k < items.length; k++) {
          const group = labelRefs.current[k];
          if (!group) continue;
          const a = items[k][0] * 3;
          const z = items[k][1] * 3;
          group.position.set(
            (anchors[a] + anchors[z]) / 2,
            (anchors[a + 1] + anchors[z + 1]) / 2,
            (anchors[a + 2] + anchors[z + 2]) / 2,
          );
        }
        // arrows: tip on the target's anchor, pointing from source to target
        const mesh = arrowRef.current;
        if (mesh) {
          for (let k = 0; k < arrows.length; k++) {
            const a = arrows[k][0] * 3;
            const z = arrows[k][1] * 3;
            _dir.set(anchors[z] - anchors[a], anchors[z + 1] - anchors[a + 1], anchors[z + 2] - anchors[a + 2]);
            if (_dir.lengthSq() < 1e-6) _dir.set(0, 1, 0);
            _dir.normalize();
            _quat.setFromUnitVectors(_yAxis, _dir);
            _pos.set(anchors[z], anchors[z + 1], anchors[z + 2]).addScaledVector(_dir, -ARROW_H / 2);
            _matrix.compose(_pos, _quat, _one);
            mesh.setMatrixAt(k, _matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
        if (trailRef.current && trailAt) trailRef.current.position.copy(trailAt);
        // laser hum: the glow breathes softly (still when motion is off)
        const glow = laserBands[0].line.material;
        glow.opacity = animate ? GLOW_BASE + GLOW_PULSE * Math.sin(time * GLOW_SPEED) : GLOW_BASE;
      },
    }),
    [bands, laserBands, items, arrows, nodes.length, animate],
  );

  const stops = useMemo(
    () => (selectedId ? trailOf(selectedId, allNodes, edges) : []),
    [selectedId, allNodes, edges],
  );
  const titleOf = (id: string) => allNodes.find((n) => n.id === id)?.title ?? '?';
  const kindLabel = (style: EdgeStyle, count: number) => t(`links.kind.${style}`, { count });

  return (
    <>
      <group visible={visible}>
        {/* resting lines: clicking one lights its group (the edge and its two nodes) */}
        {baseBands.map((b) => (
          <primitive
            key={`${b.band}-${b.items.length}`}
            object={b.line}
            onClick={(ev: ThreeEvent<MouseEvent>) => {
              const item = ev.faceIndex != null ? b.items[ev.faceIndex] : undefined;
              if (!item || !visible) return;
              // a card under the same click wins: thin lines with a pick margin must never steal
              // the click meant for a card (the event goes on to the card's handler)
              if (ev.intersections.some((hit) => (hit.object as THREE.InstancedMesh).isInstancedMesh)) return;
              ev.stopPropagation();
              selectEdge(item[2].key);
            }}
          />
        ))}
        {/* the laser, drawn over the resting lines of the lit group */}
        {laserBands.map((b) => (
          <primitive key={`${b.band}-${hotKey}`} object={b.line} />
        ))}
        {arrows.length > 0 && (
          <instancedMesh
            key={`arrows-${arrows.length}`}
            ref={arrowRef}
            args={[arrowGeometry, undefined, arrows.length]}
            frustumCulled={false}
          >
            <meshBasicMaterial toneMapped={false} />
          </instancedMesh>
        )}
        {/* discreet relation labels, sitting just above the middle of each line */}
        {items.map(([, , e], k) => (
          <group
            key={e.key}
            ref={(el) => {
              labelRefs.current[k] = el;
            }}
          >
            <Billboard>
              <Text
                font={LABEL_FONT}
                position={[0, 0.03 + stack[k] * 0.2, 0]}
                fontSize={0.16}
                anchorY="bottom"
                color={EDGE_COLOR[e.style]}
                fillOpacity={hot(e) ? 0.95 : anySelected ? 0.12 : 0.5}
                outlineWidth={0.008}
                outlineColor="#0b1020"
                outlineOpacity={hot(e) ? 0.85 : anySelected ? 0.1 : 0.5}
                renderOrder={9}
              >
                {kindLabel(e.style, e.count)}
                <meshBasicMaterial depthTest={false} depthWrite={false} transparent toneMapped={false} />
              </Text>
            </Billboard>
          </group>
        ))}
      </group>
      {/* the Trail: under the selected card, walks to a related node (entering its space if needed) */}
      {/* hidden while the details sheet is at the front (it is the focus then) */}
      {stops.length > 0 && !panelForward && nodes.some((n) => n.id === selectedId) && (
        <group ref={trailRef}>
          <Html center zIndexRange={[10, 0]}>
            {/* interface over the scene: taps on the menu never reach the scene (no deselect) */}
            <div ref={isolateFromScene}>
            <select
              aria-label={t('links.trail')}
              value=""
              onChange={(ev) => {
                const id = ev.target.value;
                // let go of the menu: a focused native select can keep the next touches
                ev.target.blur();
                if (id) followTrail(id);
              }}
              className="max-w-[16rem] cursor-pointer rounded-md border border-slate-600/70 bg-slate-900/90 px-2 py-1 text-[11px] text-slate-200 shadow-lg backdrop-blur focus:border-sky-500 focus:outline-none"
            >
              <option value="" disabled>
                {t('links.trailCount', { count: stops.length })}
              </option>
              {stops.map((s) => (
                <option key={`${s.nodeId}:${s.style}`} value={s.nodeId}>
                  {s.style === 'shared' || s.style === 'affinity' ? '↔' : s.outgoing ? '→' : '←'}{' '}
                  {s.style === 'shared' ? t('links.kind.sharedItem') : kindLabel(s.style, s.count)} · {titleOf(s.nodeId)}
                </option>
              ))}
            </select>
            </div>
          </Html>
        </group>
      )}
    </>
  );
});
