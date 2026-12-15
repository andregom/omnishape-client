import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { orbitPoint, orbitRings } from '../../domain/strategy/OrbitRingsStrategy';
import { ORBIT_GUIDE } from './cardStyle';

/**
 * Faint circles along the orbits of the cloud arranged in orbits (CloudArrangement 'orbits').
 * The orbits come from the domain (orbitRings/orbitPoint, the same math that places the cards);
 * this only draws them: one line per orbit, built when the nodes change, never per frame.
 */
export function OrbitGuides({ nodes }: { nodes: readonly GraphNode[] }) {
  const geometries = useMemo(
    () =>
      orbitRings(nodes).map((ring) => {
        const points = new Float32Array(ORBIT_GUIDE.segments * 3);
        for (let i = 0; i < ORBIT_GUIDE.segments; i++) {
          const p = orbitPoint(ring, (i / ORBIT_GUIDE.segments) * Math.PI * 2);
          points.set([p.x, p.y, p.z], i * 3);
        }
        return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(points, 3));
      }),
    [nodes],
  );
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  return (
    <group>
      {geometries.map((geometry, i) => (
        <lineLoop key={i} geometry={geometry} renderOrder={0}>
          <lineBasicMaterial color={ORBIT_GUIDE.colour} transparent opacity={ORBIT_GUIDE.opacity} depthWrite={false} />
        </lineLoop>
      ))}
    </group>
  );
}
