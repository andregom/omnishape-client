import { orbitMaxDistance, orbitMinDistance } from '../focusTransform';

/**
 * How the camera controls must be RIGHT NOW, derived from the state in one place. Before this,
 * six different spots switched `enabled`, `enablePan` and the distance limits on and off, each
 * unaware of the others, and every fix to one broke another (pinch dead while a card was held,
 * limits fighting between the focus and the lock). Now nothing else touches these four fields:
 * the scene computes the policy and applies it (applyCameraPolicy), every frame and right after
 * any gesture decision.
 */
export interface CameraPolicy {
  /** Off only while a card is being held/dragged (the camera must not move under it). */
  readonly enabled: boolean;
  /** Off while a node is selected: it is locked at the centre (spec visual-language, law F7). */
  readonly enablePan: boolean;
  readonly minDistance: number;
  readonly maxDistance: number;
  /** Orbit angle limits (radians, OrbitControls convention). Free unless a node is locked. */
  readonly minAzimuthAngle: number;
  readonly maxAzimuthAngle: number;
  readonly minPolarAngle: number;
  readonly maxPolarAngle: number;
}

export interface CameraPolicyInput {
  /** Orbiting layouts (3D cloud): the camera never enters the cloud's bounding sphere. */
  readonly orbit3d: boolean;
  /** Radius of the laid-out cloud (layout units). */
  readonly cloudRadius: number;
  /** A node is selected: locked at the centre, close range. */
  readonly selected: boolean;
  /** A card is held by a pointer (gesture arbiter): the camera holds still. */
  readonly cardHeld: boolean;
  /**
   * The view angles (azimuth, polar) from the selected node to the camera when it was selected:
   * while locked, the orbit stays within a small range around them, so the camera moves a little
   * (the node stays alive in 3D) but never so far that the node goes behind others.
   */
  readonly lockAngles?: { readonly azimuth: number; readonly polar: number } | null;
  /**
   * Right after a selection the orbit centre is still gliding from the cloud's centre (behind the
   * node) onto the node. Measured from that moving centre, the lock's far limit would pull the
   * camera forward and leave the card far closer than the focus put it (it filled the screen):
   * until the centre arrives, the far limit stays the free one and the camera holds still.
   */
  readonly lockSettling?: boolean;
}

/**
 * While a node is selected the distance to it stays in this short range (layout units), around
 * the focus distance (7): close enough that the card grows at most ~1.3× and its options (which
 * grow with it only up to CARD_ACTIONS.maxScale) stay in proportion; far enough that it never
 * shrinks among its neighbours (user, 2026-12-13).
 */
export const LOCK_MIN_DISTANCE = 5.5;
export const LOCK_MAX_DISTANCE = 9.5;
/** How far the orbit may turn away from the selection's view while locked (radians). */
export const LOCK_AZIMUTH_RANGE = 0.6; // ~35° each side
export const LOCK_POLAR_RANGE = 0.35; // ~20° up / down

const FREE_ANGLES = {
  minAzimuthAngle: -Infinity,
  maxAzimuthAngle: Infinity,
  minPolarAngle: 0,
  maxPolarAngle: Math.PI,
} as const;

/** Far limit of the free camera (no selection). */
function freeMaxDistance(input: CameraPolicyInput): number {
  const minDistance = input.orbit3d ? orbitMinDistance(input.cloudRadius) : 0;
  return Math.max(orbitMaxDistance(input.cloudRadius), minDistance + 1);
}

export function cameraPolicy(input: CameraPolicyInput): CameraPolicy {
  const enabled = !input.cardHeld;
  if (input.selected) {
    const a = input.orbit3d ? input.lockAngles : null;
    return {
      enabled,
      enablePan: false,
      minDistance: LOCK_MIN_DISTANCE,
      maxDistance: input.lockSettling ? Math.max(freeMaxDistance(input), LOCK_MAX_DISTANCE) : LOCK_MAX_DISTANCE,
      ...(a
        ? {
            minAzimuthAngle: a.azimuth - LOCK_AZIMUTH_RANGE,
            maxAzimuthAngle: a.azimuth + LOCK_AZIMUTH_RANGE,
            minPolarAngle: Math.max(0.05, a.polar - LOCK_POLAR_RANGE),
            maxPolarAngle: Math.min(Math.PI - 0.05, a.polar + LOCK_POLAR_RANGE),
          }
        : FREE_ANGLES),
    };
  }
  const minDistance = input.orbit3d ? orbitMinDistance(input.cloudRadius) : 0;
  return {
    enabled,
    enablePan: true,
    minDistance,
    maxDistance: freeMaxDistance(input),
    ...FREE_ANGLES,
  };
}

/** The fields the policy owns on the controls (OrbitControls / MapControls). */
export interface PolicyTarget {
  enabled: boolean;
  enablePan: boolean;
  minDistance: number;
  maxDistance: number;
  minAzimuthAngle: number;
  maxAzimuthAngle: number;
  minPolarAngle: number;
  maxPolarAngle: number;
}

const FIELDS = [
  'enabled',
  'enablePan',
  'minDistance',
  'maxDistance',
  'minAzimuthAngle',
  'maxAzimuthAngle',
  'minPolarAngle',
  'maxPolarAngle',
] as const;

/** Writes the policy onto the controls; returns true when something changed. */
export function applyCameraPolicy(controls: PolicyTarget, policy: CameraPolicy): boolean {
  let changed = false;
  for (const f of FIELDS) {
    if (controls[f] !== policy[f]) {
      (controls as unknown as Record<string, unknown>)[f] = policy[f];
      changed = true;
    }
  }
  return changed;
}
