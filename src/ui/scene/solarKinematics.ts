import * as THREE from 'three';
import { SOLAR } from './cardStyle';

/**
 * Where the planets of the "Solar system" backdrop are, in world space.
 *
 * The planets are DRAWN in the back space (BACK_SPACE_LAYER: always behind the cards), but render
 * layers only decide drawing order; positions are ordinary world coordinates. So anything that
 * needs to know where a planet is (the planet/node collision easter egg in the ROADMAP, a hit test,
 * a test) reads it here, with the same numbers SolarSystem draws with.
 *
 * `solarAngles` is the one live state: SolarSystem advances it each frame and keeps it while
 * motion is paused, so the planets resume where they stopped (also across remounts).
 */
export const solarAngles: number[] = SOLAR.planets.map((p) => p.phase);

const INNERMOST_ORBIT = SOLAR.planets[0].orbit;
const _ecliptic = new THREE.Euler(SOLAR.eclipticTiltX, 0, SOLAR.eclipticTiltZ);

/** Angular speed of planet `i` (rad/s): Kepler, outer planets turn slower (~ r^-1.5). */
export function planetAngularSpeed(i: number): number {
  return SOLAR.orbitSpeed * Math.pow(INNERMOST_ORBIT / SOLAR.planets[i].orbit, 1.5);
}

/** Radius of planet `i` as drawn. */
export function planetRadius(i: number): number {
  return SOLAR.planets[i].radius * SOLAR.planetSize;
}

/** Position of planet `i` at `angle` on the plane of its orbit (before the ecliptic tilt). */
export function planetLocalPosition(i: number, angle: number, out: THREE.Vector3): THREE.Vector3 {
  const r = SOLAR.planets[i].orbit;
  return out.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
}

/** World position of planet `i` at `angle`, for a system centred on `centre`. Allocates nothing. */
export function planetWorldPosition(
  i: number,
  angle: number,
  centre: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  return planetLocalPosition(i, angle, out).applyEuler(_ecliptic).add(centre);
}

/** Advance every planet by `delta` seconds (call only while motion is on). */
export function advanceSolarAngles(delta: number): void {
  for (let i = 0; i < solarAngles.length; i++) solarAngles[i] += delta * planetAngularSpeed(i);
}
