import * as THREE from 'three';
import { CardFrame } from './frameState';

/*
 * Depth-correct composition (spec visual-language, laws F1–F3), every frame:
 *  - faces far → near, so a translucent face always veils what is really behind it;
 *  - glass near → far: its side walls write depth, so a nearer card's walls hide whatever of a
 *    farther card lies behind them (more glass, more opacity), whatever the type.
 * Scratch objects: module scope, never allocated per frame.
 */
const _matrix = new THREE.Matrix4();
const _tint = new THREE.Color();

/**
 * Sorts the cards by this frame's depth and writes the face and glass instances in draw order.
 * `atlas` (2 per card) and `tint` (3 per card) are in card order, like the frame's buffers.
 */
export function writeDrawOrder(
  frame: CardFrame,
  count: number,
  face: THREE.InstancedMesh | null,
  glass: THREE.InstancedMesh | null,
  atlas: Float32Array,
  tint: Float32Array,
): void {
  if (!frame.ready(count)) return;
  const order = frame.order;
  order.sort(frame.farFirst);
  const atlasAttr = face?.geometry.getAttribute('aAtlas') as THREE.InstancedBufferAttribute | undefined;
  for (let slot = 0; slot < order.length; slot++) {
    if (face) {
      const i = order[slot];
      face.setMatrixAt(slot, _matrix.fromArray(frame.matrices, i * 16));
      atlasAttr?.setXY(slot, atlas[i * 2], atlas[i * 2 + 1]);
    }
    if (glass) {
      const g = order[order.length - 1 - slot];
      glass.setMatrixAt(slot, _matrix.fromArray(frame.matrices, g * 16));
      glass.setColorAt(slot, _tint.fromArray(tint, g * 3));
    }
  }
  if (face) {
    face.instanceMatrix.needsUpdate = true;
    if (atlasAttr) atlasAttr.needsUpdate = true;
    // InstancedMesh.raycast culls with a bounding sphere computed ONCE, lazily, on the first
    // raycast: if that happened mid-animation (an early touch), cards that later moved outside it
    // could never be hovered or clicked again. Dropped, the next raycast recomputes it.
    face.boundingSphere = null;
  }
  if (glass) {
    glass.instanceMatrix.needsUpdate = true;
    if (glass.instanceColor) glass.instanceColor.needsUpdate = true;
  }
}
