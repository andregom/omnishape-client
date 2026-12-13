import * as THREE from 'three';
import { GLASS } from './cardStyle';
import { addGlassFresnel, backBorderTexture } from './cardGlass';
import { addAtlasUv, iconAtlas } from './iconAtlas';

/** The materials of the cards' three instanced meshes (CardMeshes). */
export interface CardMaterials {
  readonly backBorder: THREE.MeshBasicMaterial;
  /** By ExtrudeGeometry group: 0 = flat caps, 1 = sides + rim. One stable array (R3F `args`). */
  readonly glass: [THREE.MeshPhysicalMaterial, THREE.MeshPhysicalMaterial];
  readonly face: THREE.MeshStandardMaterial;
}

const byEnvironment = new WeakMap<THREE.Texture, CardMaterials>();

/**
 * The card materials, built once per environment map (so once per renderer) and shared by every
 * mount of the card meshes. A space switch remounts those meshes (their size is the card count):
 * when the materials were JSX children, each remount disposed them, three dropped the now unused
 * shader programs, and the identical new materials linked them again (the physical glass walls
 * on every navigation). Shared, each material keeps its programs. Same parameters as before,
 * spec visual-language F1–F3; R3F used to mark the canvas textures sRGB on assignment, so the
 * textures are sRGB where they are drawn (cardGlass, iconAtlas).
 */
export function cardMaterialsFor(envMap: THREE.Texture): CardMaterials {
  const known = byEnvironment.get(envMap);
  if (known) return known;
  const materials: CardMaterials = {
    // after the glass walls: a farther card's back border is hidden behind a nearer card's walls;
    // polygonOffset wins the tie with the card's OWN wall rim, which ends on it
    backBorder: new THREE.MeshBasicMaterial({
      map: backBorderTexture,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    }),
    glass: [
      // caps: almost no diffuse (dark base x type tint), light comes from reflections; faint,
      // keeps the icon dark
      new THREE.MeshPhysicalMaterial({
        color: '#3a4660',
        transparent: true,
        opacity: 0.12,
        roughness: 0.06,
        metalness: 0,
        envMap,
        envMapIntensity: GLASS.capEnv,
        depthWrite: false,
      }),
      // rim: additive, near-black base: it ADDS its reflections, so the edge reads as clear
      // glass. It WRITES DEPTH (law F2: a wall is a long path through glass, so it hides what
      // lies behind it; the parallel faces stay see-through). Front side only: drawing the
      // inner walls too stacked two layers of light into a dense white band.
      Object.assign(
        new THREE.MeshPhysicalMaterial({
          color: '#0a0f1c',
          roughness: 0.05,
          metalness: 0,
          specularIntensity: 0.35,
          clearcoat: 0.15,
          clearcoatRoughness: 0.04,
          envMap,
          envMapIntensity: GLASS.edgeEnv,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: true,
        }),
        { onBeforeCompile: addGlassFresnel },
      ),
    ],
    face: Object.assign(
      new THREE.MeshStandardMaterial({
        map: iconAtlas,
        emissiveMap: iconAtlas,
        emissive: '#ffffff',
        emissiveIntensity: 0.75,
        roughness: 0.42,
        metalness: 0.15,
        envMap,
        envMapIntensity: GLASS.faceEnv,
        transparent: true,
        alphaTest: 0.05,
        depthWrite: true,
      }),
      { onBeforeCompile: addAtlasUv },
    ),
  };
  byEnvironment.set(envMap, materials);
  return materials;
}
