import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GraphEdge } from '../../domain/model/GraphEdge';
import { GraphNode } from '../../domain/model/GraphNode';
import { useGraphStore } from '../store/graphStore';

// Module-scoped scratch objects reused every frame — Iris Xe 60 FPS invariant:
// FORBIDDEN: new THREE.Vector3/Color/Matrix4/Quaternion inside useFrame.
const _position = new THREE.Vector3();
const _target = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

const TYPE_COLORS: Record<string, string> = {
  TASK: '#4f8ef7',
  COMPLETED: '#3fbf6f',
  EVENT: '#f7b24f',
  KNOWLEDGE: '#b06ff7',
  NOTE: '#f7e15d',
  DOCUMENT: '#6fd7f7',
};

function GraphScene({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const targets = useGraphStore((s) => s.targets);
  const meshRef = useRef<THREE.InstancedMesh>(null!);
  const linesRef = useRef<THREE.LineSegments>(null!);
  const positionsRef = useRef<Float32Array>(new Float32Array(0));

  const edgeIndex = useMemo(() => {
    const index = new Map(nodes.map((n, i) => [n.id, i]));
    return edges
      .map((e) => [index.get(e.sourceId), index.get(e.targetId)] as const)
      .filter((p): p is readonly [number, number] => p[0] !== undefined && p[1] !== undefined);
  }, [nodes, edges]);

  const edgePositions = useMemo(
    () => new Float32Array(edgeIndex.length * 6),
    [edgeIndex],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (positionsRef.current.length !== nodes.length * 3) {
      const arr = new Float32Array(nodes.length * 3);
      nodes.forEach((n, i) => {
        const t = targets.get(n.id);
        arr[i * 3] = t?.x ?? 0;
        arr[i * 3 + 1] = t?.y ?? 0;
        arr[i * 3 + 2] = t?.z ?? 0;
      });
      positionsRef.current = arr;
    }
    nodes.forEach((n, i) => {
      _color.set(TYPE_COLORS[n.type] ?? '#888888');
      mesh.setColorAt(i, _color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [nodes, targets]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const pos = positionsRef.current;
    const k = 1 - Math.exp(-5 * delta);

    for (let i = 0; i < nodes.length; i++) {
      const t = targets.get(nodes[i].id);
      if (!t) continue;
      _position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      _target.set(t.x, t.y, t.z);
      _position.lerp(_target, k);
      pos[i * 3] = _position.x;
      pos[i * 3 + 1] = _position.y;
      pos[i * 3 + 2] = _position.z;
      _matrix.compose(_position, _quat, _scale);
      mesh.setMatrixAt(i, _matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;

    const lines = linesRef.current;
    if (lines) {
      for (let e = 0; e < edgeIndex.length; e++) {
        const a = edgeIndex[e][0] * 3;
        const b = edgeIndex[e][1] * 3;
        edgePositions[e * 6] = pos[a];
        edgePositions[e * 6 + 1] = pos[a + 1];
        edgePositions[e * 6 + 2] = pos[a + 2];
        edgePositions[e * 6 + 3] = pos[b];
        edgePositions[e * 6 + 4] = pos[b + 1];
        edgePositions[e * 6 + 5] = pos[b + 2];
      }
      lines.geometry.attributes.position.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh
        key={nodes.length}
        args={[undefined, undefined, Math.max(nodes.length, 1)]}
        ref={meshRef}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.35, 24, 24]} />
        <meshStandardMaterial roughness={0.4} />
      </instancedMesh>
      <lineSegments ref={linesRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[edgePositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#5a6b85" transparent opacity={0.6} />
      </lineSegments>
    </>
  );
}

export function GraphCanvas() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  return (
    <Canvas camera={{ position: [0, 4, 14], fov: 55 }}>
      <color attach="background" args={['#0b1020']} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[6, 10, 6]} intensity={1.1} />
      <GraphScene nodes={nodes} edges={edges} />
    </Canvas>
  );
}
