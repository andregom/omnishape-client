import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeFocusTransform, FOCUS_DISTANCE, FOCUS_MIN_DISTANCE } from '../ui/focusTransform';

const cam = new THREE.Vector3(0, 0, 20);
const dir = new THREE.Vector3(0, 0, -1);

function focus(node: THREE.Vector3, opts: Partial<{ rotate: boolean; pos: THREE.Vector3; quat: THREE.Quaternion; centroid: THREE.Vector3 }> = {}) {
  return computeFocusTransform({
    node,
    centroid: opts.centroid ?? new THREE.Vector3(),
    currentPosition: opts.pos ?? new THREE.Vector3(),
    currentRotation: opts.quat ?? new THREE.Quaternion(),
    cameraPosition: cam,
    cameraDirection: dir,
    rotate: opts.rotate ?? false,
  });
}

/** Where the node lands in world space under a transform. */
const world = (node: THREE.Vector3, t: ReturnType<typeof focus>) =>
  node.clone().applyQuaternion(t.rotation).add(t.position);

describe('computeFocusTransform', () => {
  it('puts the node on the camera axis at the preferred distance', () => {
    const node = new THREE.Vector3(3, -2, 1);
    const t = focus(node);
    expect(world(node, t).distanceTo(new THREE.Vector3(0, 0, 20 - FOCUS_DISTANCE))).toBeLessThan(1e-6);
    expect(t.focusPoint.toArray()).toEqual([0, 0, 20 - FOCUS_DISTANCE]);
  });

  it('planar layouts only translate (rows stay aligned with the screen)', () => {
    const t = focus(new THREE.Vector3(3, -2, 1), { quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.2, 0)) });
    expect(t.rotation.equals(new THREE.Quaternion())).toBe(true);
  });

  it('never pushes a node that is already close further away', () => {
    const node = new THREE.Vector3(1, 0, 15); // 5 units in front of the camera
    const t = focus(node);
    expect(world(node, t).z).toBeCloseTo(15);
    expect(world(node, t).x).toBeCloseTo(0);
  });

  it('a node too close or behind the camera goes back to the preferred distance', () => {
    const t = focus(new THREE.Vector3(0, 0, 20 - FOCUS_MIN_DISTANCE / 2));
    expect(t.focusPoint.z).toBeCloseTo(20 - FOCUS_DISTANCE);
    const behind = focus(new THREE.Vector3(0, 0, 30));
    expect(behind.focusPoint.z).toBeCloseTo(20 - FOCUS_DISTANCE);
  });

  it('3D cloud turns so a node on the far side faces the camera', () => {
    const centroid = new THREE.Vector3();
    const far = new THREE.Vector3(0, 0, -5); // far side of a cloud centred at the origin
    const near = new THREE.Vector3(0, 0, 5);
    const t = focus(far, { rotate: true, centroid });
    const farW = world(far, t);
    const centreW = world(centroid, t);
    // the focused node is now between the cloud centre and the camera
    expect(farW.z).toBeGreaterThan(centreW.z);
    // and the node that used to be in front went behind the centre
    expect(world(near, t).z).toBeLessThan(centreW.z);
    expect(farW.distanceTo(t.focusPoint)).toBeLessThan(1e-6);
  });

  it('is stable: focusing the same node again keeps the transform', () => {
    const node = new THREE.Vector3(2, 3, -4);
    const first = focus(node, { rotate: true });
    const again = focus(node, { rotate: true, pos: first.position, quat: first.rotation });
    expect(again.position.distanceTo(first.position)).toBeLessThan(1e-6);
    expect(Math.abs(again.rotation.dot(first.rotation))).toBeCloseTo(1);
  });
});
