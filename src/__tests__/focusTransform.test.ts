import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Cloud3DStrategy } from '../domain/strategy/Cloud3DStrategy';
import { createNode } from '../domain/model/GraphNode';
import { NodeType } from '../domain/model/NodeType';
import {
  cloudBounds,
  computeFocusTransform,
  FOCUS_DISTANCE,
  FOCUS_MIN_DISTANCE,
  NEAR_CLEARANCE,
  nearGuardPushBack,
  orbitMinDistance,
} from '../ui/focusTransform';

const cam = new THREE.Vector3(0, 0, 20);
const dir = new THREE.Vector3(0, 0, -1);

type Opts = Partial<{
  rotate: boolean;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  centroid: THREE.Vector3;
  points: THREE.Vector3[];
  camera: THREE.Vector3;
  minDistance: number;
}>;

function focus(node: THREE.Vector3, opts: Opts = {}) {
  const points = opts.points ?? [node];
  const centroid = opts.centroid ?? new THREE.Vector3();
  if (!opts.centroid && opts.points) cloudBounds(points, centroid);
  return computeFocusTransform({
    node,
    centroid,
    points,
    currentPosition: opts.pos ?? new THREE.Vector3(),
    currentRotation: opts.quat ?? new THREE.Quaternion(),
    cameraPosition: opts.camera ?? cam,
    cameraDirection: dir,
    rotate: opts.rotate ?? false,
    minDistance: opts.minDistance,
  });
}

/** Where a layout point lands in world space under a transform. */
const world = (p: THREE.Vector3, t: ReturnType<typeof focus>) => p.clone().applyQuaternion(t.rotation).add(t.position);
/** Depth in front of the camera (along the view direction). */
const depthOf = (w: THREE.Vector3, camera = cam) => w.clone().sub(camera).dot(dir);

/** A real 3D cloud as the app lays it out (Fibonacci sphere). */
function sampleCloud(count: number): THREE.Vector3[] {
  const nodes = Array.from({ length: count }, (_, i) =>
    createNode({ id: `n${i}`, workspaceId: 'w', ownerId: 'o', type: NodeType.TASK, title: `n${i}`, hlcTimestamp: '1' }),
  );
  return [...new Cloud3DStrategy().computeTargets(nodes).values()].map((v) => new THREE.Vector3(v.x, v.y, v.z));
}

describe('computeFocusTransform', () => {
  it('puts the node on the camera axis at the preferred distance', () => {
    const node = new THREE.Vector3(3, -2, 1);
    const t = focus(node);
    expect(world(node, t).distanceTo(new THREE.Vector3(0, 0, 20 - FOCUS_DISTANCE))).toBeLessThan(1e-6);
    expect(t.focusPoint.toArray()).toEqual([0, 0, 20 - FOCUS_DISTANCE]);
  });

  it('planar layouts only translate (rows stay aligned with the screen) and pivot on the node', () => {
    const node = new THREE.Vector3(3, -2, 1);
    const t = focus(node, { quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.2, 0)) });
    expect(t.rotation.equals(new THREE.Quaternion())).toBe(true);
    expect(t.pivot.distanceTo(t.focusPoint)).toBeLessThan(1e-6);
  });

  it('never pushes a node that is already close further away', () => {
    const node = new THREE.Vector3(1, 0, 15); // 5 units in front of the camera
    const t = focus(node);
    expect(world(node, t).z).toBeCloseTo(15);
    expect(world(node, t).x).toBeCloseTo(0);
  });

  it('a selection lands no nearer than the lock minimum (no jump when the lock limits apply)', () => {
    const node = new THREE.Vector3(1, 0, 15); // 5 units in front of the camera
    expect(focus(node, { minDistance: 5.5 }).focusPoint.z).toBeCloseTo(20 - 5.5);
    // farther than the minimum: untouched; a minimum beyond the preferred distance never applies
    expect(focus(new THREE.Vector3(0, 0, 14), { minDistance: 5.5 }).focusPoint.z).toBeCloseTo(14);
    expect(focus(node, { minDistance: 50 }).focusPoint.z).toBeCloseTo(20 - FOCUS_DISTANCE);
  });

  it('a node too close or behind the camera goes back to the preferred distance', () => {
    const t = focus(new THREE.Vector3(0, 0, 20 - FOCUS_MIN_DISTANCE / 2));
    expect(t.focusPoint.z).toBeCloseTo(20 - FOCUS_DISTANCE);
    const behind = focus(new THREE.Vector3(0, 0, 30));
    expect(behind.focusPoint.z).toBeCloseTo(20 - FOCUS_DISTANCE);
  });

  it('planar: a neighbour nearer the camera than the focused node is never closer than the clearance', () => {
    const node = new THREE.Vector3(0, 0, -10);
    const neighbour = new THREE.Vector3(2, 0, 0); // 10 units in front of the focused node (drawer-like depth)
    const t = focus(node, { points: [node, neighbour] });
    expect(depthOf(world(neighbour, t))).toBeGreaterThanOrEqual(NEAR_CLEARANCE - 1e-6);
    // the focused node is still centred on the view axis
    expect(world(node, t).x).toBeCloseTo(0);
    expect(world(node, t).y).toBeCloseTo(0);
  });

  it('3D cloud turns so a node on the far side faces the camera', () => {
    const centroid = new THREE.Vector3();
    const far = new THREE.Vector3(0, 0, -5); // far side of a cloud centred at the origin
    const near = new THREE.Vector3(0, 0, 5);
    const t = focus(far, { rotate: true, centroid, points: [far, near] });
    const farW = world(far, t);
    const centreW = world(centroid, t);
    expect(farW.z).toBeGreaterThan(centreW.z);
    expect(world(near, t).z).toBeLessThan(centreW.z);
    expect(farW.distanceTo(t.focusPoint)).toBeLessThan(1e-6);
  });

  it('3D cloud: orbit pivots on the cloud centre, on the view axis, so the camera is not locked to the node', () => {
    const points = sampleCloud(40);
    const node = points[7];
    const t = focus(node, { rotate: true, points });
    const centre = new THREE.Vector3();
    cloudBounds(points, centre);
    expect(t.pivot.distanceTo(world(centre, t))).toBeLessThan(1e-6);
    // pivot straight behind the focused node: setting it as the orbit target moves nothing
    expect(t.pivot.x).toBeCloseTo(0);
    expect(t.pivot.y).toBeCloseTo(0);
    expect(depthOf(t.pivot)).toBeGreaterThan(depthOf(t.focusPoint));
  });

  it.each([8, 40, 300])('3D cloud of %i nodes: every node ends in front of the camera with clearance', (count) => {
    const points = sampleCloud(count);
    for (const node of [points[0], points[Math.floor(count / 2)], points[count - 1]]) {
      const t = focus(node, { rotate: true, points });
      for (const p of points) expect(depthOf(world(p, t))).toBeGreaterThanOrEqual(NEAR_CLEARANCE - 1e-6);
      // and the orbit limit already holds: the controls never snap the camera back
      const radius = cloudBounds(points, new THREE.Vector3());
      expect(cam.distanceTo(t.pivot)).toBeGreaterThanOrEqual(orbitMinDistance(radius) - 1e-6);
    }
  });

  it('is stable: focusing the same node again keeps the transform', () => {
    const points = sampleCloud(20);
    const node = points[3];
    const first = focus(node, { rotate: true, points });
    const again = focus(node, { rotate: true, points, pos: first.position, quat: first.rotation });
    expect(again.position.distanceTo(first.position)).toBeLessThan(1e-6);
    expect(Math.abs(again.rotation.dot(first.rotation))).toBeCloseTo(1);
  });
});

describe('cloudBounds', () => {
  it('returns centroid and bounding radius', () => {
    const c = new THREE.Vector3();
    const r = cloudBounds([new THREE.Vector3(-2, 0, 0), new THREE.Vector3(4, 0, 0)], c);
    expect(c.x).toBeCloseTo(1);
    expect(r).toBeCloseTo(3);
    expect(cloudBounds([], c)).toBe(0);
  });
});

describe('nearGuardPushBack (every frame, every layout)', () => {
  function cameraAt(z: number) {
    const camera = new THREE.PerspectiveCamera(55, 1.5, 0.1, 100);
    camera.position.set(0, 0, z);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    return camera;
  }
  const guard = (camera: THREE.Camera, cards: THREE.Vector3[]) =>
    nearGuardPushBack(camera, cards.length, (i, out) => out.copy(cards[i]), () => 0.7);

  it('pushes the camera back so a visible card is never closer than the clearance', () => {
    const camera = cameraAt(1); // a card at the origin, 1 unit in front: the print the user sent
    const push = guard(camera, [new THREE.Vector3(0, 0, 0)]);
    expect(push).toBeCloseTo(NEAR_CLEARANCE - 1);
    camera.position.z += push;
    camera.updateMatrixWorld();
    expect(guard(camera, [new THREE.Vector3(0, 0, 0)])).toBe(0);
  });

  it('leaves the camera alone when every card is far enough', () => {
    expect(guard(cameraAt(10), [new THREE.Vector3(0, 0, 0), new THREE.Vector3(2, 1, -3)])).toBe(0);
  });

  it('ignores cards behind the camera and cards out of view', () => {
    expect(guard(cameraAt(5), [new THREE.Vector3(0, 0, 6)])).toBe(0); // behind
    expect(guard(cameraAt(5), [new THREE.Vector3(30, 0, 4)])).toBe(0); // close in depth, far to the side
  });

  it('the nearest card decides', () => {
    const camera = cameraAt(4);
    expect(guard(camera, [new THREE.Vector3(0, 0, 2), new THREE.Vector3(0.5, 0, 3)])).toBeCloseTo(NEAR_CLEARANCE - 1);
  });
});
