/**
 * The single owner of pointer gestures over the scene: mouse, pen and touch. It decides, for every
 * press, whether it is a click, a card drag or a camera gesture, so the pieces that react (card
 * handlers, camera controls, cursor) never have to guess from each other's flags.
 *
 * Rules (spec visual-language §3.1, touch first):
 *  - a press on a card is a CLICK until it moves past the threshold, then a CARD DRAG;
 *  - mouse/pen: the camera holds still from the press on a card (no orbit under the press);
 *  - touch: the camera holds still only once the card really drags, so a second finger can
 *    still turn the gesture into a pinch / two-finger pan;
 *  - a second finger cancels a touch press on a card: two fingers are always a camera gesture;
 *  - a card pressed while another finger is already down is not a card press at all;
 *  - a finger whose release never arrived (a native picker, e.g. the Trail menu, swallows it) is
 *    forgotten at the next fresh touch: the browser marks the first finger of a touch `isPrimary`.
 * Pure: no DOM, no three.js. GraphCanvas feeds it the events; unit-tested on its own.
 */
export type PointerKind = 'mouse' | 'pen' | 'touch';

/** How far a press must travel (CSS px) before it is a drag and no longer a click. */
export const DRAG_THRESHOLD_PX: Readonly<Record<PointerKind, number>> = { mouse: 4, pen: 4, touch: 8 };

export const asPointerKind = (type: string): PointerKind =>
  type === 'touch' || type === 'pen' ? type : 'mouse';

interface Press {
  readonly id: number;
  readonly kind: PointerKind;
  readonly x: number;
  readonly y: number;
  moved: boolean;
}

export type MoveResult = 'other' | 'still' | 'dragStart' | 'drag';

export class GestureArbiter {
  private readonly touches = new Set<number>();
  private press: Press | null = null;

  /** Fingers on the screen now. */
  get touchCount(): number {
    return this.touches.size;
  }

  /** A card is being pressed (click or drag). */
  get pressing(): boolean {
    return this.press !== null;
  }

  /** The pointer holding the card, or -1. */
  get pressId(): number {
    return this.press?.id ?? -1;
  }

  /** The press has become a drag (it is not a click any more). */
  get dragging(): boolean {
    return this.press?.moved ?? false;
  }

  /** The camera must hold still (see the rules above). */
  get cameraHeld(): boolean {
    return this.press !== null && (this.press.kind !== 'touch' || this.press.moved);
  }

  /**
   * Every pointer down anywhere (window, capture phase: before any scene handler). Returns
   * 'cancelPress' when a second finger turns a touch press on a card into a camera gesture.
   */
  pointerDown(id: number, kind: PointerKind, isPrimary = false): 'none' | 'cancelPress' {
    if (kind !== 'touch') return 'none';
    // the first finger of a new touch: no other finger is really down, whatever we remember
    if (isPrimary) this.touches.clear();
    this.touches.add(id);
    if (this.touches.size > 1 && this.press?.kind === 'touch') {
      this.press = null;
      return 'cancelPress';
    }
    return 'none';
  }

  /** Every pointer up / cancel anywhere. */
  pointerUp(id: number, kind: PointerKind): void {
    if (kind === 'touch') this.touches.delete(id);
  }

  /** Forget every finger and any press (window lost focus, page hidden): nothing can be held. */
  reset(): void {
    this.touches.clear();
    this.press = null;
  }

  /** A card was pressed. Returns false when it must not become a card press (a 2nd finger). */
  pressCard(id: number, kind: PointerKind, x: number, y: number): boolean {
    if (kind === 'touch' && this.touches.size > 1) return false;
    this.press = { id, kind, x, y, moved: false };
    return true;
  }

  /** The pressing pointer moved. 'other' = not the pressing pointer. */
  moveCard(id: number, x: number, y: number): MoveResult {
    const p = this.press;
    if (!p || p.id !== id) return 'other';
    if (p.moved) return 'drag';
    if (Math.hypot(x - p.x, y - p.y) < DRAG_THRESHOLD_PX[p.kind]) return 'still';
    p.moved = true;
    return 'dragStart';
  }

  /** The press ends (released, cancelled, or abandoned). Returns whether it had become a drag. */
  release(id?: number): { moved: boolean } | null {
    const p = this.press;
    if (!p || (id !== undefined && p.id !== id)) return null;
    this.press = null;
    return { moved: p.moved };
  }
}

/** The cursor follows the gesture state, never a stale flag. */
export function cursorFor(state: { hoverCard: boolean; cardHeld: boolean; cameraDragging: boolean }): string {
  if (state.cardHeld || state.cameraDragging) return 'grabbing';
  return state.hoverCard ? 'pointer' : '';
}
