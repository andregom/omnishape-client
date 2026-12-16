import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SOLAR } from '../ui/scene/cardStyle';
import {
  advanceSolarAngles,
  planetAngularSpeed,
  planetRadius,
  planetWorldPosition,
  solarAngles,
} from '../ui/scene/solarKinematics';

describe('solar kinematics (positions of the backdrop planets)', () => {
  const centre = new THREE.Vector3(2, -1, 3);
  const out = new THREE.Vector3();

  it('puts each planet on its orbit around the centre, whatever the angle', () => {
    SOLAR.planets.forEach((p, i) => {
      for (const angle of [0, 1, 2.5, 4]) {
        expect(planetWorldPosition(i, angle, centre, out).distanceTo(centre)).toBeCloseTo(p.orbit, 6);
      }
    });
  });

  it('tilts the orbit plane (seen from above, not edge-on)', () => {
    const y = planetWorldPosition(0, Math.PI / 2, centre, out).y - centre.y;
    expect(Math.abs(y)).toBeGreaterThan(0.1);
  });

  it('turns outer planets slower (Kepler) and the innermost at orbitSpeed', () => {
    expect(planetAngularSpeed(0)).toBeCloseTo(SOLAR.orbitSpeed, 9);
    for (let i = 1; i < SOLAR.planets.length; i++) {
      expect(planetAngularSpeed(i)).toBeLessThan(planetAngularSpeed(i - 1));
    }
  });

  it('advances the shared angles by speed × time', () => {
    const before = [...solarAngles];
    advanceSolarAngles(10);
    solarAngles.forEach((a, i) => expect(a - before[i]).toBeCloseTo(planetAngularSpeed(i) * 10, 9));
  });

  it('keeps the planets small next to the corona', () => {
    SOLAR.planets.forEach((_, i) => expect(planetRadius(i)).toBeLessThan(SOLAR.coronaSize / 4));
  });
});
