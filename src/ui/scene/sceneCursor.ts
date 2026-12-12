import { cursorFor, GestureArbiter } from './gestureArbiter';

/**
 * The page cursor over the scene. Its inputs are a card under the pointer, a camera being
 * dragged, and the gesture arbiter's held card; `apply` derives the cursor from them each time
 * (cursorFor), so a stale flag can never leave a hand or a grab behind.
 */
export class SceneCursor {
  hoverCard = false;
  cameraDragging = false;

  constructor(private readonly arbiter: GestureArbiter) {}

  apply(): void {
    const next = cursorFor({
      hoverCard: this.hoverCard,
      // a mouse/pen press on a card grabs it; a finger has no cursor
      cardHeld: this.arbiter.cameraHeld,
      cameraDragging: this.cameraDragging,
    });
    if (document.body.style.cursor !== next) document.body.style.cursor = next;
  }
}
