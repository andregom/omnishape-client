import { useMemo } from 'react';
import * as THREE from 'three';
import { BACK_SPACE_LAYER } from '../spaceLens';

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

/**
 * Scattered stars on a far shell (the same sky on every visit), in the back space: on the lens
 * layer, so the cursor bends them (ui/spaceLens.ts). Shared by the backdrops.
 */
export function StarField({ opacity = 0.9 }: { opacity?: number }) {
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
  return (
    <points renderOrder={0} onUpdate={(o) => o.layers.set(BACK_SPACE_LAYER)}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[stars, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.22}
        map={starSprite}
        color="#d6e4ff"
        transparent
        opacity={opacity}
        depthWrite={false}
        fog={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
