import * as THREE from 'three';
import { GraphNode } from '../../../domain/model/GraphNode';
import { Vec3 } from '../../../domain/model/Vec3';
import { DEFAULT_CARD_SCALE, follow, HOVER, SELECTION } from '../cardStyle';
import { CardFrame, CloudView, PointerTilt } from './frameState';

/*
 * Frame steps that move the CARDS, in the order the scene runs them:
 *   glideCards → recedeCards → hoverCards → poseCards (+ shrinkSingularity)
 * Each does one thing over all cards and writes it into the CardFrame.
 * Scratch objects: module scope, never allocated per frame.
 */
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _ray = new THREE.Vector3();
const _toEye = new THREE.Vector3();
const _rotation = new THREE.Quaternion();
const _tilt = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _matrix = new THREE.Matrix4();

/** Cards glide toward their layout targets; the card held by a press (`held`) stays under it. */
export function glideCards(
  frame: CardFrame,
  nodes: readonly GraphNode[],
  targets: ReadonlyMap<string, Vec3>,
  k: number,
  held: number,
): void {
  for (let i = 0; i < nodes.length; i++) {
    if (i === held) continue;
    const t = targets.get(nodes[i].id);
    if (!t) continue;
    frame.setPosition(i, frame.positionOf(i, _p).lerp(_t.set(t.x, t.y, t.z), k));
  }
}

/** Depth of the selected card along the view (Infinity when none is selected). */
export function selectedDepth(frame: CardFrame, view: CloudView, selected: number, count: number): number {
  if (selected < 0 || selected >= count) return Infinity;
  const p = frame.positions;
  return view.depthOf(p[selected * 3], p[selected * 3 + 1], p[selected * 3 + 2]);
}

/**
 * The selected card is always the frontmost (law F7): any card nearer than it plus the front gap
 * eases back until it is behind. Only the amount is computed here; poseCards applies it.
 */
export function recedeCards(frame: CardFrame, view: CloudView, count: number, selected: number, selDepth: number, k: number): void {
  const p = frame.positions;
  const recede = frame.recede;
  const limit = selDepth + SELECTION.frontGap;
  for (let i = 0; i < count && i < recede.length; i++) {
    const d = view.depthOf(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    const need = i !== selected && d > 0.05 && d < limit ? limit - d : 0;
    recede[i] += (need - recede[i]) * k;
  }
}

/** Hover progress eases in fast and out slowly. */
export function hoverCards(frame: CardFrame, count: number, hovered: number, delta: number): void {
  const hover = frame.hover;
  const kIn = follow(HOVER.inRate, delta);
  const kOut = follow(HOVER.outRate, delta);
  for (let i = 0; i < count && i < hover.length; i++) {
    const target = i === hovered ? 1 : 0;
    hover[i] += (target - hover[i]) * (target > hover[i] ? kIn : kOut);
  }
}

/**
 * The final transform of every card this frame: facing the camera, receded along its own line
 * of sight (same place on screen, deeper), scaled by priority, hover and selection, and, while
 * hovered, tilted toward the pointer and lifted toward the camera. Writes centres, scales,
 * matrices and depths into the frame, and the back borders (node order) into `backBorder`.
 */
export function poseCards(
  frame: CardFrame,
  view: CloudView,
  count: number,
  selected: number,
  tilt: PointerTilt,
  backBorder: THREE.InstancedMesh | null,
): void {
  const ready = frame.ready(count);
  for (let i = 0; i < count; i++) {
    frame.positionOf(i, _p);
    const recede = frame.recede[i] ?? 0;
    if (recede > 1e-3) {
      const d = _ray.copy(_p).sub(view.eye).dot(view.forward);
      if (d > 0.05) _p.copy(view.eye).addScaledVector(_ray, (d + recede) / d);
    }
    const h = frame.hover[i] ?? 0;
    let s = (frame.baseScales[i] ?? DEFAULT_CARD_SCALE) * (1 + (HOVER.scale - 1) * h);
    if (i === selected) s *= SELECTION.scale;
    _scale.set(s, s, 1);
    _rotation.copy(view.facing);
    if (h > 1e-3) {
      _rotation.multiply(_tilt.setFromAxisAngle(tilt.axis, tilt.angle * h));
      _p.addScaledVector(_toEye.copy(view.eye).sub(_p).normalize(), HOVER.lift * h);
    }
    _matrix.compose(_p, _rotation, _scale);
    if (i < frame.scales.length) {
      _p.toArray(frame.centres, i * 3);
      frame.scales[i] = s;
    }
    if (ready) {
      _matrix.toArray(frame.matrices, i * 16);
      frame.depth[i] = view.depthOf(_p.x, _p.y, _p.z);
    }
    backBorder?.setMatrixAt(i, _matrix);
  }
  if (backBorder) backBorder.instanceMatrix.needsUpdate = true;
}

/** The singularity never stands in front of the selected card either: its body shrinks away. */
export function shrinkSingularity(
  body: THREE.Object3D,
  view: CloudView,
  centre: THREE.Vector3,
  selected: number,
  selDepth: number,
  k: number,
): void {
  const inFront = selected >= 0 && view.depthOf(centre.x, centre.y, centre.z) < selDepth + SELECTION.frontGap + SELECTION.singularityMargin;
  const s = body.scale.x + ((inFront ? 0 : 1) - body.scale.x) * k;
  body.scale.setScalar(s < 1e-3 ? 1e-3 : s);
}
