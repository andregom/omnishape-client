import * as THREE from 'three';
import { EdgeAnchor, edgeAnchorOffset, LabelPlacement, labelUpOffset } from '../../labelPlacement';
import { chipHalf, follow, HOVER, TRAIL_BELOW_NAME } from '../cardStyle';
import { CardFrame, CloudView, PointerTilt } from './frameState';

/*
 * Frame steps for what follows the cards: their names, the ends of the lines, the light over the
 * hovered glass, and the points where the Trail menu and the options sit. All read the card
 * centres this frame (CardFrame.centres), so nothing lags a frame behind its card.
 * Scratch objects: module scope, never allocated per frame.
 */
const _p = new THREE.Vector3();
const _toEye = new THREE.Vector3();

/**
 * Names: offset along the camera's up vector, so "above / below" hold while orbiting. The
 * selected card's name goes below it (its options own the upper semicircle). Also writes each
 * card's line end, just above or below its name, into `frame.anchors`.
 */
export function placeLabels(
  frame: CardFrame,
  view: CloudView,
  groups: readonly (THREE.Object3D | null)[],
  count: number,
  selected: number,
  placement: LabelPlacement,
  edgeAnchor: EdgeAnchor,
): void {
  const withAnchors = frame.anchors.length === count * 3;
  for (let i = 0; i < count && i < frame.scales.length; i++) {
    const half = chipHalf(frame.scales[i]);
    groups[i]?.position.copy(frame.centreOf(i, _p)).addScaledVector(view.up, labelUpOffset(i === selected ? 'below' : placement, half));
    if (withAnchors) {
      frame.centreOf(i, _p).addScaledVector(view.up, edgeAnchorOffset(placement, half, edgeAnchor)).toArray(frame.anchors, i * 3);
    }
  }
}

/** Where the Trail menu sits: under the selected card and under its name. False when none. */
export function trailPoint(frame: CardFrame, view: CloudView, selected: number, out: THREE.Vector3): boolean {
  if (selected < 0 || selected >= frame.scales.length) return false;
  frame.centreOf(selected, out).addScaledVector(view.up, -(chipHalf(frame.scales[selected]) + TRAIL_BELOW_NAME));
  return true;
}

/**
 * The light over the hovered glass: between the card and the camera, sliding opposite to the
 * pointer like a light fixed above a tilting glass; its intensity follows the hover progress.
 */
export function steerHoverLight(
  light: THREE.PointLight,
  frame: CardFrame,
  view: CloudView,
  hovered: number,
  tilt: PointerTilt,
  delta: number,
): void {
  let target = 0;
  if (hovered >= 0 && hovered < frame.hover.length) {
    frame.positionOf(hovered, _p);
    _toEye.copy(view.eye).sub(_p).normalize();
    light.position
      .copy(_p)
      .addScaledVector(_toEye, 2.6)
      .addScaledVector(view.right, -tilt.smooth.x * HOVER.sheenTravel)
      .addScaledVector(view.up, 0.7 - tilt.smooth.y * HOVER.sheenTravel);
    target = HOVER.light * frame.hover[hovered];
  }
  light.intensity += (target - light.intensity) * follow(HOVER.lightRate, delta);
}
