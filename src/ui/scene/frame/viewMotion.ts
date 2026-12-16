import * as THREE from 'three';
import { FocusTransform, nearGuardPushBack } from '../../focusTransform';
import { DEFAULT_CARD_SCALE } from '../cardStyle';
import { CardFrame } from './frameState';

/*
 * Frame steps that move the VIEW: the cloud gliding to its focus, the near guard, and the orbit
 * centre (locked onto the selected card, or gliding back after a deselection). The camera
 * controls' limits are not here: the camera policy owns them (ui/scene/cameraPolicy.ts).
 * Scratch objects: module scope, never allocated per frame.
 */
const _camDir = new THREE.Vector3();
const _lockAt = new THREE.Vector3();
const _releaseAt = new THREE.Vector3();
const _cardAt = new THREE.Vector3();

/** How near (world units) the orbit centre must be to the locked card to count as arrived. */
const LOCK_ARRIVED = 0.05;

/** The cloud glides toward the focus transform. */
export function glideCloud(cloud: THREE.Object3D, goal: FocusTransform, k: number): void {
  cloud.position.lerp(goal.position, k);
  cloud.quaternion.slerp(goal.rotation, k);
}

/** Near-guard callbacks over the cards (made once: never inside the frame loop). */
export interface NearGuard {
  centreAt(i: number, out: THREE.Vector3): void;
  radiusAt(i: number): number;
}

export function makeNearGuard(frame: CardFrame, cloud: () => THREE.Object3D | null): NearGuard {
  return {
    centreAt(i, out) {
      frame.positionOf(i, out);
      const c = cloud();
      if (c) out.applyQuaternion(c.quaternion).add(c.position);
    },
    // half the card diagonal (chip ~0.94 wide) times its priority scale
    radiusAt: (i) => 0.7 * (frame.baseScales[i] ?? DEFAULT_CARD_SCALE),
  };
}

/**
 * Every frame and every layout (not only on focus): zoom, pan or orbit never bring a visible card
 * closer than the near clearance; the camera backs off instead. Rest positions are used, so the
 * small hover lift never makes the camera jitter.
 */
export function guardNear(camera: THREE.Camera, count: number, guard: NearGuard): void {
  const push = nearGuardPushBack(camera, count, guard.centreAt, guard.radiusAt);
  if (push <= 0) return;
  camera.getWorldDirection(_camDir);
  camera.position.addScaledVector(_camDir, -push);
  camera.updateMatrixWorld();
}

/**
 * The orbit centre. With a card locked (`lockIndex` ≥ 0) it glides onto that card and stays
 * there: the card holds the centre of the view (law F7). Otherwise, after a deselection, it
 * glides back to `release` (the cloud's centre). Returns the release point still pending, or null.
 */
export function steerOrbitCentre(
  controls: { target: THREE.Vector3 },
  cloud: THREE.Object3D,
  frame: CardFrame,
  lockIndex: number,
  release: THREE.Vector3 | null,
  k: number,
): THREE.Vector3 | null {
  cloud.updateMatrixWorld();
  if (lockIndex >= 0) {
    controls.target.lerp(cloud.localToWorld(frame.positionOf(lockIndex, _lockAt)), k);
    return null;
  }
  if (!release) return null;
  controls.target.lerp(cloud.localToWorld(_releaseAt.copy(release)), k);
  return controls.target.distanceToSquared(_releaseAt) < 1e-4 ? null : release;
}

/** Whether the orbit centre has reached the locked card (`lockIndex`) this frame. */
export function lockCentreArrived(controls: { target: THREE.Vector3 }, cloud: THREE.Object3D, frame: CardFrame, lockIndex: number): boolean {
  if (lockIndex < 0) return true;
  return controls.target.distanceTo(cloud.localToWorld(frame.positionOf(lockIndex, _cardAt))) < LOCK_ARRIVED;
}
