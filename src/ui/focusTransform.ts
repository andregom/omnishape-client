import * as THREE from 'three';

/**
 * Click-to-focus: the camera stays put and the whole node cloud moves so the chosen node
 * lands in front of it. The cloud lives in one group whose transform is
 * `world = rotation * layout + position`; this computes the transform that brings one node
 * into evidence. Layout positions (strategies, drag, persistence) are never touched: focus
 * is a view transform only.
 */

/** Preferred viewing distance of a focused node (world units): a card fills ~1/7 of the view. */
export const FOCUS_DISTANCE = 7;
/** Never pull a node closer than this: the card would fill the screen and clip the near plane. */
export const FOCUS_MIN_DISTANCE = 3;
/**
 * No node of the cloud may end up nearer than this to the camera plane (world units): a card
 * is ~1 unit wide and grows on hover, so this keeps every neighbour readable and never behind
 * the camera. In the 3D cloud it is also the gap the orbit keeps from the cloud's bounding sphere.
 */
export const NEAR_CLEARANCE = 2;

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Centroid and bounding radius of a layout (layout space). */
export function cloudBounds(points: readonly Point[], centroidOut: THREE.Vector3): number {
  centroidOut.set(0, 0, 0);
  let count = 0;
  for (const p of points) {
    centroidOut.x += p.x;
    centroidOut.y += p.y;
    centroidOut.z += p.z;
    count++;
  }
  if (count === 0) return 0;
  centroidOut.divideScalar(count);
  let r2 = 0;
  for (const p of points) {
    const dx = p.x - centroidOut.x;
    const dy = p.y - centroidOut.y;
    const dz = p.z - centroidOut.z;
    r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
  }
  return Math.sqrt(r2);
}

/** Closest the orbit camera may get to the 3D cloud's centre without entering it. */
export function orbitMinDistance(radius: number): number {
  return radius + NEAR_CLEARANCE;
}

export interface FocusInput {
  /** Focused node, layout space. */
  readonly node: THREE.Vector3;
  /** Centre of the layout (layout space): the pivot the cloud turns around. */
  readonly centroid: THREE.Vector3;
  /** Every node of the layout (layout space): none may land too close to or behind the camera. */
  readonly points: readonly Point[];
  /** Group transform now (the animation starts from here). */
  readonly currentPosition: THREE.Vector3;
  readonly currentRotation: THREE.Quaternion;
  readonly cameraPosition: THREE.Vector3;
  /** Unit view direction of the camera (world). */
  readonly cameraDirection: THREE.Vector3;
  /**
   * Turn the cloud so the node faces the camera (3D cloud): a node on the far side comes
   * forward without flying through its neighbours. Planar layouts (list, kanban, calendar…)
   * only translate, so their rows and columns stay aligned with the screen.
   */
  readonly rotate: boolean;
}

export interface FocusTransform {
  readonly position: THREE.Vector3;
  readonly rotation: THREE.Quaternion;
  /** Where the node ends up (world). */
  readonly focusPoint: THREE.Vector3;
  /**
   * Orbit/zoom pivot after focusing (world). 3D cloud: the cloud's centre, which the turn puts
   * right behind the focused node on the view axis, so orbiting turns the whole cloud as before
   * instead of swinging it around a node on its rim. Planar layouts: the focused node.
   */
  readonly pivot: THREE.Vector3;
}

const _v = new THREE.Vector3();
const _toCamera = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _n = new THREE.Vector3();

export function computeFocusTransform(input: FocusInput, out?: FocusTransform): FocusTransform {
  const result = out ?? {
    position: new THREE.Vector3(),
    rotation: new THREE.Quaternion(),
    focusPoint: new THREE.Vector3(),
    pivot: new THREE.Vector3(),
  };
  const { node, centroid, cameraPosition, cameraDirection } = input;

  // depth the node has now; focusing only ever brings it closer, never pushes it away
  _v.copy(node).applyQuaternion(input.currentRotation).add(input.currentPosition).sub(cameraPosition);
  const depth = _v.dot(cameraDirection);
  // (behind the camera or too close to read: back to the preferred distance)
  let distance = depth > FOCUS_MIN_DISTANCE ? Math.min(depth, FOCUS_DISTANCE) : FOCUS_DISTANCE;

  if (input.rotate) {
    // smallest turn, from the current orientation, that points the node at the camera
    result.rotation.copy(input.currentRotation);
    _v.copy(node).sub(centroid).applyQuaternion(input.currentRotation);
    if (_v.lengthSq() > 1e-8) {
      _toCamera.copy(cameraDirection).negate();
      _turn.setFromUnitVectors(_v.normalize(), _toCamera);
      result.rotation.premultiply(_turn);
    }
  } else {
    result.rotation.identity();
  }

  // clearance: how far in front of the focused node (along the view) the nearest node sits
  let nearest = 0;
  for (const p of input.points) {
    _n.set(p.x - node.x, p.y - node.y, p.z - node.z).applyQuaternion(result.rotation);
    nearest = Math.min(nearest, _n.dot(cameraDirection));
  }
  if (input.rotate) {
    // keep the whole bounding sphere clear too, so the orbit limit (orbitMinDistance) already
    // holds after the focus and the controls never snap the camera back
    let radius = 0;
    for (const p of input.points) radius = Math.max(radius, _n.set(p.x, p.y, p.z).distanceTo(centroid));
    nearest = Math.min(nearest, node.distanceTo(centroid) - radius);
  }
  distance = Math.max(distance, NEAR_CLEARANCE - nearest);

  result.focusPoint.copy(cameraPosition).addScaledVector(cameraDirection, distance);
  // position = focusPoint - rotation * node
  result.position.copy(node).applyQuaternion(result.rotation).negate().add(result.focusPoint);
  if (input.rotate) result.pivot.copy(centroid).applyQuaternion(result.rotation).add(result.position);
  else result.pivot.copy(result.focusPoint);
  return result;
}
