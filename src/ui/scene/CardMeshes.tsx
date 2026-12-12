import { useEffect, useMemo, type RefObject } from 'react';
import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { GLASS } from './cardStyle';
import { addGlassFresnel, backBorderGeometry, backBorderTexture, glassGeometry, typeColor } from './cardGlass';
import { addAtlasUv, atlasOffset, iconAtlas } from './iconAtlas';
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
  /** Face geometry carries the per-instance atlas offset; rebuilt only when the count changes. */
  const faceGeometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(count, 1) * 2), 2);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAtlas', attr);
    return geo;
  }, [count]);
  useEffect(() => () => faceGeometry.dispose(), [faceGeometry]);

  // back borders keep node order: their type tint is set when the nodes change, never per frame
  useEffect(() => {
    const mesh = meshes.backBorder.current;
    if (!mesh) return;
    const c = new THREE.Color();
    nodes.forEach((n, i) => mesh.setColorAt(i, typeColor(n.type, c)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [nodes, meshes.backBorder]);

  return (
    <>
      <instancedMesh
        key={`border-${count}`}
        ref={meshes.backBorder}
        args={[backBorderGeometry, undefined, count]}
        raycast={() => null}
        frustumCulled={false}
        renderOrder={2}
      >
        {/* after the glass walls: a farther card's back border is hidden behind a nearer card's
            walls; polygonOffset wins the tie with the card's OWN wall rim, which ends on it */}
        <meshBasicMaterial
          map={backBorderTexture}
          transparent
          opacity={0.7}
          depthWrite={false}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-4}
        />
      </instancedMesh>
      <instancedMesh
        key={`glass-${count}`}
        ref={meshes.glass}
        args={[glassGeometry, undefined, count]}
        raycast={() => null}
        frustumCulled={false}
        renderOrder={1}
      >
        {/* glass: almost no diffuse (dark base x type tint), light comes from reflections.
            ExtrudeGeometry groups: 0 = flat caps (faint, keeps the icon dark), 1 = sides + rim */}
        <meshPhysicalMaterial
          attach="material-0"
          color="#3a4660"
          transparent
          opacity={0.12}
          roughness={0.06}
          metalness={0}
          envMap={envMap}
          envMapIntensity={GLASS.capEnv}
          depthWrite={false}
        />
        {/* rim: additive, near-black base: it ADDS its reflections, so the edge reads as clear
            glass. It WRITES DEPTH (law F2: a wall is a long path through glass, so it hides what
            lies behind it; the parallel faces stay see-through). Front side only: drawing the
            inner walls too stacked two layers of light into a dense white band. */}
        <meshPhysicalMaterial
          attach="material-1"
          color="#0a0f1c"
          onBeforeCompile={addGlassFresnel}
          roughness={0.05}
          metalness={0}
          specularIntensity={0.35}
          clearcoat={0.15}
          clearcoatRoughness={0.04}
          envMap={envMap}
          envMapIntensity={GLASS.edgeEnv}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite
        />
      </instancedMesh>
      {/* all faces in one mesh, re-ordered far → near every frame (instanceId = draw slot). Only
          with something to show: an InstancedMesh needs at least 1 instance, and an empty space
          would otherwise render a stray card at the origin (bug seen 2026-12-11). */}
      {count > 0 && (
        <instancedMesh
          key={`faces-${count}`}
          ref={meshes.face}
          args={[faceGeometry, undefined, count]}
          frustumCulled={false}
          renderOrder={3}
          {...handlers}
        >
          <meshStandardMaterial
            onBeforeCompile={addAtlasUv}
            map={iconAtlas}
            emissiveMap={iconAtlas}
            emissive="#ffffff"
            emissiveIntensity={0.75}
            roughness={0.42}
            metalness={0.15}
            envMap={envMap}
            envMapIntensity={GLASS.faceEnv}
            transparent
            alphaTest={0.05}
            depthWrite
          />
        </instancedMesh>
      )}
    </>
  );
}
