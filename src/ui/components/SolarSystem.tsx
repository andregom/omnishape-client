import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import { useEffect, useMemo, useRef, type Ref } from 'react';
import * as THREE from 'three';
import { SOLAR } from '../scene/cardStyle';
import { advanceSolarAngles, planetLocalPosition, planetRadius, solarAngles } from '../scene/solarKinematics';
import { BACK_SPACE_LAYER } from '../spaceLens';
import { StarField } from './StarField';

/**
 * "Solar system" backdrop (approved variant C, spec visual-language §7): a bright sun at the centre
 * of the cloud and five planets on orbits around it. Tuning in SOLAR (cardStyle.ts).
 * - the sun is a warm ball with a corona and a wide soft halo, glowing like the singularity; like
 *   it, it shrinks when it would stand in front of the selected node (law F7, through `bodyRef`);
 * - the planets and their faint orbits are drawn in the back space (BACK_SPACE_LAYER): whatever
 *   their distance, they are always behind the cards, so they never hide a node;
 * - motion: the planets drift along their orbits (Kepler speeds, a turn takes minutes); frozen with
 *   reduced motion or the Motion button off. Positions come from scene/solarKinematics.ts.
 * Cost on the Iris Xe: one program for the planets, ~13 draw calls, nothing allocated per frame.
 */
const planetVertex = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const planetFragment = /* glsl */ `
  uniform vec3 uColour;
  uniform vec3 uToSun;
  uniform float uLight;
  uniform float uAmbient;
  varying vec3 vNormal;
  void main() {
    // soft terminator: the side facing the sun is lit, the night side almost black
    float lit = smoothstep(-0.1, 0.6, dot(normalize(vNormal), uToSun));
    gl_FragColor = vec4(uColour * (uAmbient + uLight * lit), 1.0);
  }
`;
/** The sun's disc: brighter at the centre, darker at the rim (limb darkening), so it reads as a ball. */
const sunVertex = /* glsl */ `
  varying vec3 vNormalView;
  void main() {
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const sunFragment = /* glsl */ `
  uniform vec3 uColour;
  uniform float uCentre;
  uniform float uRim;
  varying vec3 vNormalView;
  void main() {
    float facing = clamp(vNormalView.z, 0.0, 1.0);
    gl_FragColor = vec4(uColour * mix(uRim, uCentre, sqrt(facing)), 1.0);
  }
`;
const coronaVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const coronaFragment = /* glsl */ `
  uniform vec3 uColour;
  uniform float uStrength;
  uniform float uHalo;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    // a bright core and a wide soft halo, faded out before the plane's edge
    float a = (exp(-d * 4.5) + uHalo * exp(-d * 1.8)) * uStrength * (1.0 - smoothstep(0.6, 1.0, d));
    gl_FragColor = vec4(uColour * a, a);
  }
`;

const toBackSpace = (o: THREE.Object3D) => o.layers.set(BACK_SPACE_LAYER);

export function SolarSystem({
  centre,
  scale = 1,
  animate,
  bodyRef,
}: {
  centre: THREE.Vector3;
  scale?: number;
  animate: boolean;
  /** The sun (not the planets): the scene shrinks it when it would stand in front of the selected node (law F7). */
  bodyRef?: Ref<THREE.Group>;
}) {
  const planets = useRef<(THREE.Mesh | null)[]>([]);
  const materials = useMemo(
    () =>
      SOLAR.planets.map(
        (p) =>
          new THREE.ShaderMaterial({
            vertexShader: planetVertex,
            fragmentShader: planetFragment,
            uniforms: {
              uColour: { value: new THREE.Color(p.colour) },
              uToSun: { value: new THREE.Vector3(1, 0, 0) },
              uLight: { value: SOLAR.planetLight },
              uAmbient: { value: SOLAR.planetAmbient },
            },
          }),
      ),
    [],
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  const corona = useMemo(
    () => ({
      uColour: { value: new THREE.Color(SOLAR.sunColour) },
      uStrength: { value: SOLAR.coronaStrength },
      uHalo: { value: SOLAR.coronaHalo },
    }),
    [],
  );
  /** One circle per orbit, on the planets' plane. */
  const orbitLines = useMemo(
    () =>
      SOLAR.planets.map(({ orbit }) => {
        const n = SOLAR.orbitLineSegments;
        const points = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) {
          const t = (k / n) * Math.PI * 2;
          points.set([Math.cos(t) * orbit, 0, Math.sin(t) * orbit], k * 3);
        }
        return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3));
      }),
    [],
  );
  useEffect(() => () => orbitLines.forEach((g) => g.dispose()), [orbitLines]);
  const sun = useMemo(
    () => ({
      uColour: { value: new THREE.Color(SOLAR.sunColour) },
      uCentre: { value: SOLAR.sunCentre },
      uRim: { value: SOLAR.sunRim },
    }),
    [],
  );

  useFrame((_, delta) => {
    if (animate) advanceSolarAngles(delta);
    for (let i = 0; i < SOLAR.planets.length; i++) {
      const planet = planets.current[i];
      if (!planet) continue;
      const a = solarAngles[i];
      planetLocalPosition(i, a, planet.position);
      // the planet is lit from the sun at the origin of this plane
      (materials[i].uniforms.uToSun.value as THREE.Vector3).set(-Math.cos(a), 0, -Math.sin(a));
    }
  });

  return (
    <group position={centre}>
      <group ref={bodyRef} scale={scale}>
        {/* the sun: opaque and depth-writing like the event horizon, the corona added after the cards */}
        <mesh renderOrder={0}>
          <sphereGeometry args={[SOLAR.sunRadius, 32, 16]} />
          <shaderMaterial vertexShader={sunVertex} fragmentShader={sunFragment} uniforms={sun} />
        </mesh>
        <Billboard>
          <mesh renderOrder={4}>
            <planeGeometry args={[SOLAR.coronaSize, SOLAR.coronaSize]} />
            <shaderMaterial
              vertexShader={coronaVertex}
              fragmentShader={coronaFragment}
              uniforms={corona}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </Billboard>
      </group>
      {/* the planets and their orbits: back space, on a plane seen a little from above */}
      <group rotation={[SOLAR.eclipticTiltX, 0, SOLAR.eclipticTiltZ]}>
        {orbitLines.map((g, i) => (
          <lineLoop key={`orbit-${i}`} geometry={g} renderOrder={0} onUpdate={toBackSpace}>
            <lineBasicMaterial
              color={SOLAR.orbitLineColour}
              transparent
              opacity={SOLAR.orbitLineOpacity}
              depthWrite={false}
              fog={false}
            />
          </lineLoop>
        ))}
        {SOLAR.planets.map((p, i) => (
          <mesh
            key={p.orbit}
            ref={(m) => {
              planets.current[i] = m;
            }}
            material={materials[i]}
            renderOrder={0}
            onUpdate={toBackSpace}
          >
            <sphereGeometry args={[planetRadius(i), 24, 12]} />
            {'ring' in p && p.ring && (
              <mesh rotation={[-Math.PI / 2 + 0.35, 0, 0]} onUpdate={toBackSpace}>
                <ringGeometry args={[planetRadius(i) * 1.45, planetRadius(i) * 2.3, 48, 1]} />
                <meshBasicMaterial
                  color={p.colour}
                  transparent
                  opacity={SOLAR.ringStrength}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                  fog={false}
                />
              </mesh>
            )}
          </mesh>
        ))}
      </group>
      <StarField opacity={SOLAR.starOpacity} />
    </group>
  );
}
