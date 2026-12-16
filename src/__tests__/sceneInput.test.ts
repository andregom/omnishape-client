import { describe, expect, it } from 'vitest';
import { applyCameraPolicy, cameraPolicy, LOCK_AZIMUTH_RANGE, LOCK_MAX_DISTANCE, LOCK_MIN_DISTANCE, LOCK_POLAR_RANGE } from '../ui/scene/cameraPolicy';
import { asPointerKind, cursorFor, GestureArbiter } from '../ui/scene/gestureArbiter';
import { orbitMaxDistance, orbitMinDistance } from '../ui/focusTransform';

describe('camera policy: one place decides how the camera controls are', () => {
  it('free navigation: everything on, the cloud keeps the camera outside it (3D)', () => {
    const p = cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: false, cardHeld: false });
    expect(p).toMatchObject({
      enabled: true,
      enablePan: true,
      minDistance: orbitMinDistance(5),
      maxDistance: Math.max(orbitMaxDistance(5), orbitMinDistance(5) + 1),
      minAzimuthAngle: -Infinity,
      maxAzimuthAngle: Infinity,
    });
    expect(cameraPolicy({ orbit3d: false, cloudRadius: 5, selected: false, cardHeld: false }).minDistance).toBe(0);
  });

  it('a selected node is locked: no pan, short distance range, orbit/zoom still on', () => {
    const p = cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: true, cardHeld: false });
    expect(p).toMatchObject({ enabled: true, enablePan: false, minDistance: LOCK_MIN_DISTANCE, maxDistance: LOCK_MAX_DISTANCE });
  });

  it('just selected: until the orbit centre reaches the card, the far limit stays free (no pull toward the card)', () => {
    const settling = cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: true, cardHeld: false, lockSettling: true });
    expect(settling).toMatchObject({ enablePan: false, minDistance: LOCK_MIN_DISTANCE });
    expect(settling.maxDistance).toBe(Math.max(orbitMaxDistance(5), orbitMinDistance(5) + 1));
    // a tiny cloud never makes the settling limit tighter than the lock's own
    expect(cameraPolicy({ orbit3d: false, cloudRadius: 0, selected: true, cardHeld: false, lockSettling: true }).maxDistance).toBeGreaterThanOrEqual(
      LOCK_MAX_DISTANCE,
    );
    // arrived: the short lock range
    expect(cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: true, cardHeld: false, lockSettling: false }).maxDistance).toBe(LOCK_MAX_DISTANCE);
  });

  it('locked: the orbit may move only a little around the view it had when the node was selected', () => {
    const p = cameraPolicy({
      orbit3d: true,
      cloudRadius: 5,
      selected: true,
      cardHeld: false,
      lockAngles: { azimuth: 0.3, polar: 1.2 },
    });
    expect(p.minAzimuthAngle).toBeCloseTo(0.3 - LOCK_AZIMUTH_RANGE);
    expect(p.maxAzimuthAngle).toBeCloseTo(0.3 + LOCK_AZIMUTH_RANGE);
    expect(p.minPolarAngle).toBeCloseTo(1.2 - LOCK_POLAR_RANGE);
    expect(p.maxPolarAngle).toBeCloseTo(1.2 + LOCK_POLAR_RANGE);
    // near the poles the range never flips the camera over
    const top = cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: true, cardHeld: false, lockAngles: { azimuth: 0, polar: 0.1 } });
    expect(top.minPolarAngle).toBeGreaterThan(0);
    // deselected: free again
    const free = cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: false, cardHeld: false, lockAngles: { azimuth: 0, polar: 1 } });
    expect(free.minAzimuthAngle).toBe(-Infinity);
    expect(free.maxPolarAngle).toBeCloseTo(Math.PI);
  });

  it('a held card stops the camera, whatever else is true', () => {
    expect(cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: false, cardHeld: true }).enabled).toBe(false);
    expect(cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: true, cardHeld: true }).enabled).toBe(false);
  });

  it('applying writes only what differs, and says so', () => {
    const controls = {
      enabled: true,
      enablePan: true,
      minDistance: 0,
      maxDistance: 10,
      minAzimuthAngle: -Infinity,
      maxAzimuthAngle: Infinity,
      minPolarAngle: 0,
      maxPolarAngle: Math.PI,
    };
    const p = cameraPolicy({ orbit3d: true, cloudRadius: 5, selected: true, cardHeld: false });
    expect(applyCameraPolicy(controls, p)).toBe(true);
    expect(controls).toMatchObject({ enabled: true, enablePan: false, minDistance: LOCK_MIN_DISTANCE, maxDistance: LOCK_MAX_DISTANCE });
    expect(applyCameraPolicy(controls, p)).toBe(false);
  });
});

describe('gesture arbiter: who owns a gesture (mouse, pen, touch)', () => {
  it('mouse: a press on a card holds the camera at once; a click stays a click below the threshold', () => {
    const g = new GestureArbiter();
    g.pointerDown(1, 'mouse');
    expect(g.pressCard(1, 'mouse', 100, 100)).toBe(true);
    expect(g.cameraHeld).toBe(true);
    expect(g.moveCard(1, 102, 101)).toBe('still');
    expect(g.release(1)).toEqual({ moved: false });
    expect(g.cameraHeld).toBe(false);
  });

  it('mouse: past the threshold the press becomes a drag (once), and the release says so', () => {
    const g = new GestureArbiter();
    g.pressCard(1, 'mouse', 0, 0);
    expect(g.moveCard(1, 10, 0)).toBe('dragStart');
    expect(g.moveCard(1, 20, 0)).toBe('drag');
    expect(g.moveCard(7, 20, 0)).toBe('other');
    expect(g.release(1)).toEqual({ moved: true });
  });

  it('touch: the camera stays free until the finger really drags the card', () => {
    const g = new GestureArbiter();
    g.pointerDown(5, 'touch');
    g.pressCard(5, 'touch', 0, 0);
    expect(g.cameraHeld).toBe(false);
    expect(g.moveCard(5, 5, 0)).toBe('still'); // touch threshold is larger
    expect(g.cameraHeld).toBe(false);
    expect(g.moveCard(5, 12, 0)).toBe('dragStart');
    expect(g.cameraHeld).toBe(true);
  });

  it('touch: a second finger cancels the card press: two fingers are a camera gesture', () => {
    const g = new GestureArbiter();
    g.pointerDown(5, 'touch');
    g.pressCard(5, 'touch', 0, 0);
    expect(g.pointerDown(6, 'touch')).toBe('cancelPress');
    expect(g.pressing).toBe(false);
    expect(g.cameraHeld).toBe(false);
    // the first finger's release is no longer a card release
    expect(g.release(5)).toBeNull();
  });

  it('touch: a card pressed while another finger is down is not a card press', () => {
    const g = new GestureArbiter();
    g.pointerDown(1, 'touch');
    g.pointerDown(2, 'touch');
    expect(g.pressCard(2, 'touch', 0, 0)).toBe(false);
    expect(g.pressing).toBe(false);
    g.pointerUp(1, 'touch');
    g.pointerUp(2, 'touch');
    expect(g.touchCount).toBe(0);
    g.pointerDown(3, 'touch');
    expect(g.pressCard(3, 'touch', 0, 0)).toBe(true);
  });

  it('touch: a finger whose release never came (native picker) is forgotten at the next fresh touch', () => {
    const g = new GestureArbiter();
    g.pointerDown(1, 'touch', true); // tap on the Trail menu; the picker swallows its release
    // later, a fresh touch (isPrimary) on a card must be a normal one-finger press
    g.pointerDown(2, 'touch', true);
    expect(g.touchCount).toBe(1);
    expect(g.pressCard(2, 'touch', 0, 0)).toBe(true);
    // a real second finger is still a second finger
    expect(g.pointerDown(3, 'touch', false)).toBe('cancelPress');
    expect(g.touchCount).toBe(2);
    g.reset();
    expect(g.touchCount).toBe(0);
    expect(g.pressing).toBe(false);
  });

  it('mouse and pen are never counted as fingers (a hybrid laptop mixes them freely)', () => {
    const g = new GestureArbiter();
    g.pointerDown(1, 'mouse');
    g.pointerDown(2, 'pen');
    expect(g.touchCount).toBe(0);
    g.pointerDown(3, 'touch');
    expect(g.pressCard(3, 'touch', 0, 0)).toBe(true);
    expect(asPointerKind('touch')).toBe('touch');
    expect(asPointerKind('pen')).toBe('pen');
    expect(asPointerKind('')).toBe('mouse');
  });

  it('the cursor follows the state', () => {
    expect(cursorFor({ hoverCard: true, cardHeld: false, cameraDragging: false })).toBe('pointer');
    expect(cursorFor({ hoverCard: true, cardHeld: true, cameraDragging: false })).toBe('grabbing');
    expect(cursorFor({ hoverCard: false, cardHeld: false, cameraDragging: true })).toBe('grabbing');
    expect(cursorFor({ hoverCard: false, cardHeld: false, cameraDragging: false })).toBe('');
  });
});
