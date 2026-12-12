import * as THREE from 'three';
import { GraphNode } from '../../../domain/model/GraphNode';
import { Vec3 } from '../../../domain/model/Vec3';
import { HOVER } from '../cardStyle';

/**
 * The state the frame loop works on, in three objects instead of a scatter of refs. Each is
 * created ONCE per scene (useMemo) and mutated in place every frame: nothing here allocates per
 * frame (Iris Xe 60 FPS invariant; the [PERF-3D] gate checks this folder, see verify.ps1).
 */

/** Per-card buffers, indexed like `nodes` (3 floats per position, 16 per matrix). */
export class CardFrame {
  /** Where each card rests and glides (cloud/layout space): dragged, persisted, guarded. */
  positions = new Float32Array(0);
  /** Hover progress 0..1 (eased). */
  hover = new Float32Array(0);
  /** Extra depth each card recedes by, so the selected one stays in front (eased). */
  recede = new Float32Array(0);
  /** Final centre this frame (recede and hover lift included): labels and overlays follow it. */
  centres = new Float32Array(0);
  /** Final scale this frame (priority × hover × selection). */
  scales = new Float32Array(0);
  /** Depth along the view this frame, for the far-to-near sort. */
  depth = new Float32Array(0);
  /** Edge end of each card: just above / below its name. */
  anchors = new Float32Array(0);
  /** Final card matrix this frame. */
  matrices = new Float32Array(0);
  /** Draw slot → card index, far to near. Pointer events on the face mesh report a slot. */
  order: number[] = [];
  /** Size of each card by priority (set when the nodes change). */
  baseScales: readonly number[] = [];
  /** Seconds left of the slow "emerge from the singularity" glide (home only). */
  emerge = 0;

  /** Far-to-near comparator, made once (sorting must not allocate per frame). */
  readonly farFirst = (a: number, b: number): number => this.depth[b] - this.depth[a];

  /**
   * Sizes the buffers for `nodes`. Positions are kept while the count holds (cards glide from
   * where they are to their new targets); a new count starts every card at its target.
   */
  fit(nodes: readonly GraphNode[], targets: ReadonlyMap<string, Vec3>): void {
    const n = nodes.length;
    if (this.positions.length !== n * 3) {
      const arr = new Float32Array(n * 3);
      nodes.forEach((node, i) => {
        const t = targets.get(node.id);
        arr[i * 3] = t?.x ?? 0;
        arr[i * 3 + 1] = t?.y ?? 0;
        arr[i * 3 + 2] = t?.z ?? 0;
      });
      this.positions = arr;
    }
    if (this.hover.length !== n) this.hover = new Float32Array(n);
    if (this.recede.length !== n) this.recede = new Float32Array(n);
    if (this.scales.length !== n) {
      this.centres = new Float32Array(n * 3);
      this.scales = new Float32Array(n);
      this.depth = new Float32Array(n);
      this.anchors = new Float32Array(n * 3);
      this.matrices = new Float32Array(n * 16);
      this.order = nodes.map((_, i) => i);
    }
  }

  /** The buffers match `count` cards (between a render and its effect they may not yet). */
  ready(count: number): boolean {
    return this.depth.length === count && this.matrices.length === count * 16 && this.order.length === count;
  }

  /** The card drawn in a slot of the face mesh (a pointer event's instanceId). */
  slotCard(instanceId: number | undefined): number | undefined {
    return instanceId === undefined ? undefined : this.order[instanceId];
  }

  /** Rest position of card `i` into `out` (cloud space). */
  positionOf(i: number, out: THREE.Vector3): THREE.Vector3 {
    const p = this.positions;
    return out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
  }

  setPosition(i: number, v: THREE.Vector3): void {
    const p = this.positions;
    p[i * 3] = v.x;
    p[i * 3 + 1] = v.y;
    p[i * 3 + 2] = v.z;
  }

  /** Final centre of card `i` this frame into `out` (cloud space). */
  centreOf(i: number, out: THREE.Vector3): THREE.Vector3 {
    const c = this.centres;
    return out.set(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
  }
}

/**
 * The camera seen from inside the cloud. Focusing moves and turns the cloud group, never the
 * camera, and cards live in the cloud's (layout) space: so once per frame the camera is brought
 * into that space, and every step reads it from here.
 */
export class CloudView {
  /** Camera position. */
  readonly eye = new THREE.Vector3();
  /** Camera orientation. */
  readonly facing = new THREE.Quaternion();
  /** Undoes the cloud's rotation (world → cloud directions). */
  readonly inverse = new THREE.Quaternion();
  readonly forward = new THREE.Vector3();
  readonly up = new THREE.Vector3();
  readonly right = new THREE.Vector3();

  update(camera: THREE.Camera, cloud: THREE.Object3D | null): void {
    if (cloud) {
      this.inverse.copy(cloud.quaternion).invert();
      this.eye.copy(camera.position).sub(cloud.position).applyQuaternion(this.inverse);
    } else {
      this.inverse.identity();
      this.eye.copy(camera.position);
    }
    this.facing.copy(this.inverse).multiply(camera.quaternion);
    this.forward.set(0, 0, -1).applyQuaternion(this.facing);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0).applyQuaternion(this.inverse);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1).applyQuaternion(this.inverse);
  }

  /** Depth of a cloud-space point along the view (distance in front of the camera). */
  depthOf(x: number, y: number, z: number): number {
    return (x - this.eye.x) * this.forward.x + (y - this.eye.y) * this.forward.y + (z - this.eye.z) * this.forward.z;
  }
}

/**
 * The hovered card tilts toward the pointer about ONE axis perpendicular to the pointer offset,
 * the angle capped by the radial distance (independent X+Y angles added up at the corners and
 * the square read as a rhombus). The pointer sets `target` (-1..1 over the card); `step` eases.
 */
export class PointerTilt {
  /** Pointer offset on the hovered card, -1..1 on each axis. */
  readonly target = { x: 0, y: 0 };
  /** Eased offset (the tilt flows instead of jumping). */
  readonly smooth = { x: 0, y: 0 };
  readonly axis = new THREE.Vector3(1, 0, 0);
  angle = 0;

  step(delta: number): void {
    const k = 1 - Math.exp(-HOVER.tiltFollow * delta);
    const s = this.smooth;
    s.x += (this.target.x - s.x) * k;
    s.y += (this.target.y - s.y) * k;
    const r = Math.hypot(s.x, s.y);
    this.angle = HOVER.tiltMax * Math.min(1, r);
    if (r > 1e-4) this.axis.set(-s.y / r, s.x / r, 0);
    else this.axis.set(1, 0, 0);
  }

  reset(): void {
    this.target.x = 0;
    this.target.y = 0;
  }
}
