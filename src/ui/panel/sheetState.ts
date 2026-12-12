/**
 * Where the details sheet stands and so which animation it plays (spec visual-language §4):
 *  - 'false' at the side; a sheet that just appeared only slides in;
 *  - 'true'  at the front (Details / Edit, or touched): the one flip to the centre;
 *  - 'back'  at the side again AFTER being at the front in this same showing: the mirrored flip.
 *
 * "This same showing" is the whole point. Having been at the front belongs to ONE appearance
 * of ONE sheet: it is forgotten when the sheet goes away or shows another node. (Before, it was
 * remembered per node id forever, so selecting an edited node again replayed the return flip
 * as it appeared — bug reported 2026-12-12.)
 *
 * Pure: the panel feeds it (sheet key, forward) on every render; unit-tested on its own.
 */
export type SheetState = 'false' | 'true' | 'back';

export interface SheetMemory {
  /** The node shown (its id), 'new' for the create form, null when no sheet is shown. */
  readonly key: string | null;
  /** This showing has been at the front. */
  readonly beenForward: boolean;
}

export const NO_SHEET: SheetMemory = { key: null, beenForward: false };

/** The memory after this render. Returns `prev` itself when nothing changed (no re-render). */
export function nextSheetMemory(prev: SheetMemory, key: string | null, forward: boolean): SheetMemory {
  if (key === null) return prev.key === null ? prev : NO_SHEET;
  if (key !== prev.key) return { key, beenForward: forward };
  if (forward && !prev.beenForward) return { key, beenForward: true };
  return prev;
}

export function sheetStateOf(memory: SheetMemory, forward: boolean): SheetState {
  if (forward) return 'true';
  return memory.beenForward ? 'back' : 'false';
}
