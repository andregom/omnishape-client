import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { useGraphStore } from '../store/graphStore';

/** Height of the 3D camera over the cloud, relative to its distance (sphere, orbits). */
const SPHERE_VIEW_RISE = 0.35;
const ORBITS_VIEW_RISE = 0.6;

/** Frames the camera on the layout's bounding box when the layout (or the cloud's arrangement), space or node count changes. */
export function CameraRig() {
  const layout = useGraphStore((s) => s.layout);
  const nodeCount = useGraphStore((s) => s.visibleNodes.length);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const arrangement = useGraphStore((s) => s.cloudArrangement);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target: THREE.Vector3; update(): void } | null;

  useEffect(() => {
    const targets = useGraphStore.getState().targets;
    if (targets.size === 0) return;
    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const centre = new THREE.Vector3();
    const p = new THREE.Vector3();
    targets.forEach((t) => {
      p.set(t.x, t.y, t.z);
      centre.add(p);
      min.min(p);
      max.max(p);
    });
    centre.divideScalar(targets.size);
    const span = Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 2);
    const fov = (camera as THREE.PerspectiveCamera).fov;
    const fitDist = (span / 2 / Math.tan((fov * Math.PI) / 360)) * 1.3 + 2.5;

    if (layout === LayoutKind.CLOUD_3D) {
      // the orbits lie nearly flat: seen from higher up, they open into ellipses
      const rise = arrangement === 'orbits' ? ORBITS_VIEW_RISE : SPHERE_VIEW_RISE;
      camera.position.set(centre.x, centre.y + fitDist * rise, centre.z + fitDist);
    } else if (layout === LayoutKind.DRAWER_PERSPECTIVE) {
      // stand in front of the drawer, slightly above, looking down the file line
      camera.position.set(centre.x, centre.y + fitDist * 0.3, max.z + fitDist * 0.85);
    } else {
      camera.position.set(centre.x, centre.y, centre.z + fitDist);
    }
    camera.lookAt(centre);
    if (controls) {
      controls.target.copy(centre);
      controls.update();
    }
  }, [layout, arrangement, nodeCount, currentSpaceId, camera, controls]);

  return null;
}
