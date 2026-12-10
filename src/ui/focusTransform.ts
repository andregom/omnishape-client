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

export interface FocusInput {
  /** Focused node, layout space. */
  readonly node: THREE.Vector3;
  /** Centre of the layout (layout space): the pivot the cloud turns around. */
  readonly centroid: THREE.Vector3;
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
  /** Where the node ends up (world): the new orbit pivot. */
  readonly focusPoint: THREE.Vector3;
}

const _v = new THREE.Vector3();
const _toCamera = new THREE.Vector3();
const _turn = new THREE.Quaternion();

export function computeFocusTransform(input: FocusInput, out?: FocusTransform): FocusTransform {
  const result = out ?? {
    position: new THREE.Vector3(),
    rotation: new THREE.Quaternion(),
    focusPoint: new THREE.Vector3(),
  };
  const { node, centroid, cameraPosition, cameraDirection } = input;

  // depth the node has now; focusing only ever brings it closer, never pushes it away
  _v.copy(node).applyQuaternion(input.currentRotation).add(input.currentPosition).sub(cameraPosition);
  const depth = _v.dot(cameraDirection);
  // (behind the camera or too close to read: back to the preferred distance)
  const distance = depth > FOCUS_MIN_DISTANCE ? Math.min(depth, FOCUS_DISTANCE) : FOCUS_DISTANCE;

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

  result.focusPoint.copy(cameraPosition).addScaledVector(cameraDirection, distance);
  // position = focusPoint - rotation * node
  result.position.copy(node).applyQuaternion(result.rotation).negate().add(result.focusPoint);
  return result;
}
