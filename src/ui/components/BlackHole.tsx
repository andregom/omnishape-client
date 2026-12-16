import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import { useRef, type Ref } from 'react';
import * as THREE from 'three';
import { StarField } from './StarField';

/**
 * Home-screen singularity (ROADMAP U.11, spec visual-language): an event horizon (opaque, so
 * it hides what is behind it — law F1), a slowly turning accretion disk, a photon ring glow and
 * scattered stars (StarField). Cheap on the Iris Xe: 4 draw calls, no post-processing, nothing allocated
 * per frame. Reusable for other spaces later.
 */
const HORIZON = 0.8;
const DISK_INNER = 1.12;
const DISK_OUTER = 3.5;
const diskVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const diskFragment = /* glsl */ `
  varying vec2 vPos;
  void main() {
    float r = length(vPos);
    float t = clamp((r - ${DISK_INNER.toFixed(2)}) / ${(DISK_OUTER - DISK_INNER).toFixed(2)}, 0.0, 1.0);
    float angle = atan(vPos.y, vPos.x);
    // hot and bright near the horizon, fading out; soft spiral streaks
    // denser (user 2026-12-12): softer streak contrast, so the gaps between them fill in
    float streaks = 0.8 + 0.2 * sin(angle * 5.0 + r * 5.0);
    float intensity = 2.4 * pow(1.0 - t, 1.2) * streaks * smoothstep(0.0, 0.05, t);
    vec3 colour = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.93, 0.78), pow(1.0 - t, 2.5));
    gl_FragColor = vec4(colour * intensity, clamp(intensity, 0.0, 1.0));
  }
`;
/** Relativistic jets: narrow at the poles, widening and fading away, brighter along the axis. */
const JET_LENGTH = 7;
const jetVertex = /* glsl */ `
  varying float vAlong;
  varying vec3 vNormalView;
  void main() {
    vAlong = uv.y;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const jetFragment = /* glsl */ `
  varying float vAlong;
  varying vec3 vNormalView;
  void main() {
    float core = pow(abs(vNormalView.z), 2.0);
    float fade = pow(1.0 - vAlong, 1.6) * smoothstep(0.0, 0.05, vAlong);
    float a = core * fade * 0.75;
    gl_FragColor = vec4(vec3(0.62, 0.78, 1.0) * a, a);
  }
`;
// open cylinder along +Y from the pole outwards (uv.y: 0 at the pole, 1 at the far end)
const jetGeometry = new THREE.CylinderGeometry(0.5, 0.07, JET_LENGTH, 32, 1, true).translate(0, JET_LENGTH / 2, 0);
// cylinder uv.y runs bottom(0)->top(1); flip so 0 = pole
{
  const uv = jetGeometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
}
/** Disk tilt: a near-horizontal plane, seen slightly from above. */
const DISK_TILT = -Math.PI / 2.35;

const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const glowFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    // thin photon ring hugging the horizon + a faint halo
    // stronger, slightly wider photon ring (user 2026-12-12), plus a brighter halo
    float ring = exp(-pow((d - 0.36) * 7.5, 2.0)) * 1.7;
    float halo = exp(-d * 4.0) * 0.22;
    float a = (ring + halo) * (1.0 - smoothstep(0.85, 1.0, d));
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.68) * a, a);
  }
`;

export function BlackHole({
  centre,
  scale = 1,
  animate,
  bodyRef,
}: {
  centre: THREE.Vector3;
  scale?: number;
  animate: boolean;
  /** The singularity itself (not the stars): the scene shrinks it when it would stand in front of the selected node (law F7). */
  bodyRef?: Ref<THREE.Group>;
}) {
  const disk = useRef<THREE.Mesh>(null!);
  useFrame((_, delta) => {
    if (animate && disk.current) disk.current.rotation.z += delta * 0.12;
  });

  return (
    <group position={centre} scale={scale}>
      <group ref={bodyRef}>
      {/* event horizon: opaque, writes depth — cards behind it are hidden. Disk, jets and glow are
          drawn AFTER the cards (renderOrder 4) with depth test (law F1): in front of a card they
          show over it, behind it they are hidden by its face (cards write depth). */}
      <mesh renderOrder={0}>
        <sphereGeometry args={[HORIZON, 32, 16]} />
        <meshBasicMaterial color="#000000" fog={false} />
      </mesh>
      <mesh ref={disk} rotation={[DISK_TILT, 0, 0]} renderOrder={4}>
        <ringGeometry args={[DISK_INNER, DISK_OUTER, 128, 1]} />
        <shaderMaterial
          vertexShader={diskVertex}
          fragmentShader={diskFragment}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* jets along the disk axis, one from each pole */}
      <group rotation={[DISK_TILT + Math.PI / 2, 0, 0]}>
        {[0, Math.PI].map((flip) => (
          <mesh key={flip} geometry={jetGeometry} rotation={[flip, 0, 0]} position={[0, 0, 0]} renderOrder={4}>
            <shaderMaterial
              vertexShader={jetVertex}
              fragmentShader={jetFragment}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
      </group>
      <Billboard>
        <mesh renderOrder={4}>
          <planeGeometry args={[4.9, 4.9]} />
          <shaderMaterial
            vertexShader={glowVertex}
            fragmentShader={glowFragment}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </Billboard>
      </group>
      {/* back space: on the lens layer, so the cursor bends it (ui/spaceLens.ts) */}
      <StarField />
    </group>
  );
}
