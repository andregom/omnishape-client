import { useEffect, useLayoutEffect, useMemo, type RefObject } from 'react';
import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { backBorderGeometry, glassGeometry, typeColor } from './cardGlass';
import { cardMaterialsFor } from './cardMaterials';
import { atlasOffset } from './iconAtlas';
import { CardHandlers } from './useCardInput';

export interface CardMeshRefs {
  face: RefObject<THREE.InstancedMesh | null>;
  glass: RefObject<THREE.InstancedMesh | null>;
  backBorder: RefObject<THREE.InstancedMesh | null>;
}

/** Per-card paint, in node order: atlas cell (UV offset, 2 per card) and type tint (3 per card). */
export function useCardPaint(nodes: readonly GraphNode[]): { atlas: Float32Array; tint: Float32Array } {
  return useMemo(() => {
    const atlas = new Float32Array(nodes.length * 2);
    const tint = new Float32Array(nodes.length * 3);
    const c = new THREE.Color();
    nodes.forEach((n, i) => {
      atlasOffset(n, atlas, i * 2);
      typeColor(n.type, c).toArray(tint, i * 3);
    });
    return { atlas, tint };
  }, [nodes]);
}

/**
 * The cards: three instanced meshes, one instance per card. Draw order (spec visual-language
 * F1–F3): glass (near → far, side walls write depth) → back border → faces (far → near). The
 * frame loop writes their matrices (poseCards, writeDrawOrder); only the faces are pickable.
 * The materials are shared across remounts (cardMaterials): their shaders compile once.
 */
export function CardMeshes({
  nodes,
  envMap,
  meshes,
  handlers,
}: {
  nodes: readonly GraphNode[];
  envMap: THREE.Texture;
  meshes: CardMeshRefs;
  handlers: CardHandlers;
}) {
  const count = nodes.length;
  const materials = cardMaterialsFor(envMap);
  /** Face geometry carries the per-instance atlas offset; rebuilt only when the count changes. */
  const faceGeometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 2), 2);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAtlas', attr);
    return geo;
  }, [count]);
  useEffect(() => () => faceGeometry.dispose(), [faceGeometry]);

  // Per-instance colour from the very first frame (layout effects run before R3F draws): a mesh
  // that gained it on a later frame compiled its shaders twice, with and without instance colour.
  // Back borders keep node order: their type tint is set when the nodes change, never per frame.
  useLayoutEffect(() => {
    const mesh = meshes.backBorder.current;
    if (!mesh) return;
    const c = new THREE.Color();
    nodes.forEach((n, i) => mesh.setColorAt(i, typeColor(n.type, c)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [nodes, meshes.backBorder]);
  // the glass is tinted in draw order by the frame loop (writeDrawOrder); white until then
  useLayoutEffect(() => {
    const mesh = meshes.glass.current;
    if (mesh && !mesh.instanceColor) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
  }, [count, meshes.glass]);

  return (
    <>
      {/* after the glass walls (renderOrder): see cardMaterials for each material's role */}
      <instancedMesh
        key={`border-${count}`}
        ref={meshes.backBorder}
        args={[backBorderGeometry, materials.backBorder, count]}
        raycast={() => null}
        frustumCulled={false}
        renderOrder={2}
      />
      {/* glass: ExtrudeGeometry groups 0 = flat caps, 1 = sides + rim (one material each) */}
      <instancedMesh
        key={`glass-${count}`}
        ref={meshes.glass}
        args={[glassGeometry, materials.glass, count]}
        raycast={() => null}
        frustumCulled={false}
        renderOrder={1}
      />
      {/* all faces in one mesh, re-ordered far → near every frame (instanceId = draw slot). Only
          with something to show: an InstancedMesh needs at least 1 instance, and an empty space
          would otherwise render a stray card at the origin (bug seen 2026-12-11). */}
      {count > 0 && (
        <instancedMesh
          key={`faces-${count}`}
          ref={meshes.face}
          args={[faceGeometry, materials.face, count]}
          frustumCulled={false}
          renderOrder={3}
          {...handlers}
        />
      )}
    </>
  );
}
