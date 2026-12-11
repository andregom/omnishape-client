import { useFrame } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * Home-screen singularity (ROADMAP U.11, spec visual-language): an event horizon (opaque, so
 * it hides what is behind it — law F1), a slowly turning accretion disk, a photon ring glow and
 * scattered stars. Cheap on the Iris Xe: 4 draw calls, no post-processing, nothing allocated
 * per frame. Reusable for other spaces later.
 */
const HORIZON = 0.8;
const DISK_INNER = 1.12;
const DISK_OUTER = 3.5;
const STAR_COUNT = 700;

/** Round, soft star sprite (points are square without one). Created once, client only. */
const starSprite = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
})();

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
    float streaks = 0.72 + 0.28 * sin(angle * 5.0 + r * 5.0);
    float intensity = pow(1.0 - t, 2.2) * streaks * smoothstep(0.0, 0.08, t);
    vec3 colour = mix(vec3(1.0, 0.45, 0.15), vec3(1.0, 0.92, 0.75), pow(1.0 - t, 3.0));
    gl_FragColor = vec4(colour * intensity, intensity * 0.9);
  }
`;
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
    float ring = exp(-pow((d - 0.36) * 10.0, 2.0)) * 0.85;
    float halo = exp(-d * 4.5) * 0.12;
    float a = (ring + halo) * (1.0 - smoothstep(0.85, 1.0, d));
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.68) * a, a);
  }
`;

export function BlackHole({ centre, animate }: { centre: THREE.Vector3; animate: boolean }) {
  const disk = useRef<THREE.Mesh>(null!);
  const stars = useMemo(() => {
    // deterministic pseudo-random shell of stars (same sky on every visit)
    const arr = new Float32Array(STAR_COUNT * 3);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < STAR_COUNT; i++) {
      const u = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      // far shell, beyond the orbiting camera: no star ever passes close to it
      const r = 30 + rand() * 30;
      const s = Math.sqrt(1 - u * u);
      arr.set([Math.cos(phi) * s * r, u * r, Math.sin(phi) * s * r], i * 3);
    }
    return arr;
  }, []);

  useFrame((_, delta) => {
    if (animate && disk.current) disk.current.rotation.z += delta * 0.12;
  });

  return (
    <group position={centre}>
      {/* event horizon: opaque, writes depth — cards behind it are hidden */}
      <mesh renderOrder={0}>
        <sphereGeometry args={[HORIZON, 32, 16]} />
        <meshBasicMaterial color="#000000" fog={false} />
      </mesh>
      <mesh ref={disk} rotation={[-Math.PI / 2.35, 0, 0]} renderOrder={0}>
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
      <Billboard>
        <mesh renderOrder={0}>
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
      <points renderOrder={0}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[stars, 3]} />
        </bufferGeometry>
        <pointsMaterial
          size={0.22}
          map={starSprite}
          color="#d6e4ff"
          transparent
          opacity={0.9}
          depthWrite={false}
          fog={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
