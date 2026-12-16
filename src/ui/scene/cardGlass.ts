import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TYPE_COLORS } from '../nodeIcons';
import { CHIP, GLASS } from './cardStyle';

/**
 * The glass body of a card: the icon face at z=0, a copy of its border GLASS.depth behind it,
 * and a translucent rounded slab filling the gap. The rounded rect matches the chip of the icon
 * atlas. At rest the card faces the camera; the depth and the rim reflections open up as the
 * hovered card tilts, and through perspective off-centre. Built once per page.
 */

/** Rounded rect with true circular corners: the same geometry canvas `roundRect` draws. */
function roundedRectShape(half: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const e = half - radius;
  shape.moveTo(-e, -half);
  shape.lineTo(e, -half);
  shape.absarc(e, -e, radius, -Math.PI / 2, 0, false);
  shape.lineTo(half, e);
  shape.absarc(e, e, radius, 0, Math.PI / 2, false);
  shape.lineTo(-e, half);
  shape.absarc(-e, e, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(-half, -e);
  shape.absarc(-e, -e, radius, Math.PI, Math.PI * 1.5, false);
  return shape;
}

export const glassGeometry = (() => {
  // the bevel grows the outline by bevelSize; inset half-size AND radius by the same amount so
  // the outer offset curve lands exactly on the face border: same radius, parallel everywhere
  const bevelSize = GLASS.bevel * 0.6;
  const shape = roundedRectShape(CHIP.width / 2 - bevelSize, CHIP.radius - bevelSize);
  const inner = GLASS.depth - 2 * GLASS.bevel - 0.006;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: inner,
    bevelEnabled: true,
    bevelThickness: GLASS.bevel,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 16,
  });
  // the bevel adds GLASS.bevel on both ends: span [-depth, -0.006], just behind the face
  geo.translate(0, 0, -GLASS.depth + GLASS.bevel);
  return geo;
})();

export const backBorderGeometry = new THREE.PlaneGeometry(1, 1).translate(0, 0, -GLASS.depth);

/** White rounded-rect outline, tinted per instance with the type colour. */
export const backBorderTexture: THREE.CanvasTexture | null = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(4, 4, 120, 120, 28);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace; // sRGB drawing (R3F used to set this on assignment)
  return tex;
})();

/**
 * Fresnel silhouette of the glass side walls: real glass reflects far more at grazing angles, so
 * the outer contour joining the front and back rounded corners lights up while a wall seen
 * head-on stays clear (without it the two corner arcs looked disconnected). Slightly tinted by
 * the type colour.
 */
export function addGlassFresnel(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <dithering_fragment>',
    `#include <dithering_fragment>
    {
      float glassEdge = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
      #if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
        vec3 glassTint = mix(vec3(1.0), vColor, 0.35);
      #else
        vec3 glassTint = vec3(1.0);
      #endif
      gl_FragColor.rgb += glassTint * pow(glassEdge, 3.0) * ${GLASS.fresnel.toFixed(2)};
    }`,
  );
}

/** The colour of a node type into `out`. */
export function typeColor(type: string, out: THREE.Color): THREE.Color {
  return out.set(TYPE_COLORS[type] ?? '#9aa8bf');
}

/** One baked environment per renderer (see roomEnvironmentFor). */
const roomEnvironments = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

/**
 * Environment reflections from a local RoomEnvironment (no HDR download), passed per material:
 * with `scene.environment` three ignores `material.envMapIntensity`, and the face must stay dark.
 *
 * Baked ONCE per renderer and kept outside React state: the scene's first mount suspends on the
 * label font, and React throws that render away (and pre-renders it once more), so a useMemo bake
 * ran three times at start-up, six in dev (StrictMode), each re-linking its shaders after the
 * previous one disposed them: seconds of blocked main thread before the first tap could land.
 * The texture lives as long as its renderer (R3F drops the GL context on unmount).
 */
export function roomEnvironmentFor(gl: THREE.WebGLRenderer): THREE.Texture {
  let envMap = roomEnvironments.get(gl);
  if (!envMap) {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    envMap = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    roomEnvironments.set(gl, envMap);
  }
  return envMap;
}
