import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import { useEffect, useMemo, useRef, type Ref } from 'react';
import * as THREE from 'three';
import { SOLAR } from '../scene/cardStyle';
import { BACK_SPACE_LAYER } from '../spaceLens';
import { StarField } from './StarField';

/**
 * "Solar system" backdrop: a small, muted sun at the centre of the cloud and a few far planets.
 * Discreet by design (tuning in SOLAR, cardStyle.ts): nothing here may compete with the cards.
 * - the sun is a dim warm point with a faint corona; like the singularity it shrinks when it
 *   would stand in front of the selected node (law F7, through `bodyRef`);
 * - the planets are round, small, desaturated and lit only on the side facing the sun; they
 *   live in the back space (beyond the orbiting camera, BACK_SPACE_LAYER): always behind the
 *   cards, bent by the lens like the stars;
 * - motion: the planets creep along their orbits (a full turn takes minutes); frozen with
 *   reduced motion or the Motion button off.
 * Cost on the Iris Xe: one program for the planets, ~8 draw calls, nothing allocated per frame.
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
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float a = exp(-d * 4.5) * uStrength * (1.0 - smoothstep(0.6, 1.0, d));
    gl_FragColor = vec4(uColour * a, a);
  }
`;

const toBackSpace = (o: THREE.Object3D) => o.layers.set(BACK_SPACE_LAYER);
const INNERMOST_ORBIT = SOLAR.planets[0].orbit;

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
  /** Angle of each planet on its orbit: kept while paused, so motion resumes where it stopped. */
  const angles = useRef<number[]>(SOLAR.planets.map((p) => p.phase));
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
    () => ({ uColour: { value: new THREE.Color(SOLAR.sunColour) }, uStrength: { value: SOLAR.coronaStrength } }),
    [],
  );
  const sun = useMemo(
    () => ({
      uColour: { value: new THREE.Color(SOLAR.sunColour) },
      uCentre: { value: SOLAR.sunCentre },
      uRim: { value: SOLAR.sunRim },
    }),
    [],
  );

  useFrame((_, delta) => {
    for (let i = 0; i < SOLAR.planets.length; i++) {
      const planet = planets.current[i];
      if (!planet) continue;
      const { orbit } = SOLAR.planets[i];
      // Kepler: outer planets turn slower (angular speed ~ r^-1.5)
      if (animate) angles.current[i] += delta * SOLAR.orbitSpeed * Math.pow(INNERMOST_ORBIT / orbit, 1.5);
      const a = angles.current[i];
      planet.position.set(Math.cos(a) * orbit, 0, Math.sin(a) * orbit);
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
      {/* the planets: back space, on a plane seen a little from above */}
      <group rotation={[SOLAR.eclipticTiltX, 0, SOLAR.eclipticTiltZ]}>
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
            <sphereGeometry args={[p.radius, 24, 12]} />
            {'ring' in p && p.ring && (
              <mesh rotation={[-Math.PI / 2 + 0.35, 0, 0]} onUpdate={toBackSpace}>
                <ringGeometry args={[p.radius * 1.45, p.radius * 2.3, 48, 1]} />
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
