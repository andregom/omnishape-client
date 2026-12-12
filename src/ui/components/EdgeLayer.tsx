import { Billboard, Html, Text } from '@react-three/drei';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { DIRECTED, EdgeStyle, SceneEdge, trailOf } from '../../domain/model/EdgeView';
import { GraphNode } from '../../domain/model/GraphNode';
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

/** Lines share a material per band: width and dash are per material in LineMaterial. */
type Band = 'strong' | 'faint' | 'dashed';
const BAND_OF: Readonly<Record<EdgeStyle, Band>> = {
  reference: 'strong',
  blocks: 'strong',
  contains: 'strong',
  affinity: 'faint',
  shared: 'dashed',
};
const BANDS: readonly Band[] = ['strong', 'faint', 'dashed'];
/** Line width in CSS pixels. */
const BAND_WIDTH: Readonly<Record<Band, number>> = { strong: 2.6, faint: 1.5, dashed: 2.2 };
const BACKGROUND = new THREE.Color('#0b1020');
/** Edges not touching the selected node fade this far toward the background. */
const DIM = 0.82;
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
  readonly line: LineSegments2;
  readonly positions: Float32Array;
  readonly distances: Float32Array | null;
  readonly items: Item[];
}

function makeBand(band: Band, items: Item[]): BandMesh {
  const slots = Math.max(items.length, 1); // a geometry needs at least one segment
  const positions = new Float32Array(slots * 6);
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(positions); // keeps this very array: the frame loop writes into it
  geometry.setColors(new Float32Array(slots * 6));
  let distances: Float32Array | null = null;
  if (band === 'dashed') {
    // own distance buffer, refilled per frame (LineSegments2.computeLineDistances allocates)
    distances = new Float32Array(slots * 2);
    const buffer = new THREE.InstancedInterleavedBuffer(distances, 2, 1);
    geometry.setAttribute('instanceDistanceStart', new THREE.InterleavedBufferAttribute(buffer, 1, 0));
    geometry.setAttribute('instanceDistanceEnd', new THREE.InterleavedBufferAttribute(buffer, 1, 1));
  }
  geometry.instanceCount = items.length;
  const material = new LineMaterial({
    vertexColors: true,
    linewidth: BAND_WIDTH[band],
    transparent: true,
    opacity: band === 'faint' ? 0.75 : 1,
    dashed: band === 'dashed',
    dashSize: 0.16,
    gapSize: 0.1,
    depthWrite: false,
  });
  const line = new LineSegments2(geometry, material);
  line.frustumCulled = false;
  line.raycast = () => {}; // never steals clicks from the cards
  return { line, positions, distances, items };
}

export interface EdgeLayerHandle {
  /**
   * Called every frame after the anchors: `anchors` holds each visible node's edge end (local
   * space, 3 floats per node); `trailAt` is where the Trail sits (under the selected card), or null.
   */
  update(anchors: Float32Array, trailAt: THREE.Vector3 | null): void;
}

interface Props {
  readonly nodes: readonly GraphNode[];
  readonly scene: readonly SceneEdge[];
  readonly selectedId: string | null;
  readonly visible: boolean;
}

export const EdgeLayer = forwardRef<EdgeLayerHandle, Props>(function EdgeLayer(
  { nodes, scene, selectedId, visible },
  ref,
) {
  const { t } = useTranslation();
  const allNodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const followTrail = useGraphStore((s) => s.followTrail);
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

  const bands = useMemo(
    () => BANDS.map((band) => makeBand(band, items.filter(([, , e]) => BAND_OF[e.style] === band))),
    [items],
  );
  useEffect(
    () => () => {
      for (const b of bands) {
        b.line.geometry.dispose();
        b.line.material.dispose();
      }
    },
    [bands],
  );

  /** Focus highlight: what touches the selected node keeps its colour, the rest fades. */
  const touches = (e: SceneEdge) => !selectedId || e.sourceId === selectedId || e.targetId === selectedId;

  // colours: on change of edges or focus, never per frame
  useEffect(() => {
    const c = new THREE.Color();
    for (const b of bands) {
      const colours = new Float32Array(Math.max(b.items.length, 1) * 6);
      b.items.forEach(([, , e], k) => {
        c.set(EDGE_COLOR[e.style]);
        if (!touches(e)) c.lerp(BACKGROUND, DIM);
        colours.set([c.r, c.g, c.b, c.r, c.g, c.b], k * 6);
      });
      b.line.geometry.setColors(colours);
    }
    const mesh = arrowRef.current;
    if (mesh) {
      arrows.forEach(([, , e], k) => {
        c.set(EDGE_COLOR[e.style]);
        if (!touches(e)) c.lerp(BACKGROUND, DIM);
        mesh.setColorAt(k, c);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bands, arrows, selectedId]);

  useImperativeHandle(
    ref,
    () => ({
      update(anchors, trailAt) {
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
      },
    }),
    [bands, items, arrows, nodes.length],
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
        {bands.map((b, i) => (
          <primitive key={`${BANDS[i]}-${b.items.length}`} object={b.line} />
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
                position={[0, 0.03 + stack[k] * 0.2, 0]}
                fontSize={0.16}
                anchorY="bottom"
                color={EDGE_COLOR[e.style]}
                fillOpacity={touches(e) ? 0.85 : 0.15}
                outlineWidth={0.008}
                outlineColor="#0b1020"
                outlineOpacity={touches(e) ? 0.8 : 0.1}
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
      {stops.length > 0 && nodes.some((n) => n.id === selectedId) && (
        <group ref={trailRef}>
          <Html center zIndexRange={[10, 0]}>
            <select
              aria-label={t('links.trail')}
              value=""
              onChange={(ev) => {
                if (ev.target.value) followTrail(ev.target.value);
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
          </Html>
        </group>
      )}
    </>
  );
});
