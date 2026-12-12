import { describe, expect, it } from 'vitest';
import { NO_SHEET, nextSheetMemory, sheetStateOf, type SheetMemory } from '../ui/panel/sheetState';

/** Runs a sequence of (key, forward) renders and returns the sheet state after each. */
function run(steps: ReadonlyArray<readonly [string | null, boolean]>): string[] {
  let memory: SheetMemory = NO_SHEET;
  return steps.map(([key, forward]) => {
    memory = nextSheetMemory(memory, key, forward);
    return key === null ? '-' : sheetStateOf(memory, forward);
  });
}

describe('details sheet: which animation plays', () => {
  it('select → slide in; Details → flip forward; Send back → mirrored flip', () => {
    expect(run([['a', false], ['a', true], ['a', false]])).toEqual(['false', 'true', 'back']);
  });

  it('an edited node selected again later only slides in (bug 2026-12-12)', () => {
    // edit, send back, deselect, select the same node again
    expect(run([['a', false], ['a', true], ['a', false], [null, false], ['a', false]])).toEqual([
      'false',
      'true',
      'back',
      '-',
      'false',
    ]);
  });

  it('another node, then the edited one again: both only slide in', () => {
    expect(run([['a', true], ['a', false], ['b', false], ['a', false]])).toEqual(['true', 'back', 'false', 'false']);
  });

  it('a sheet that appears already at the front (create form) flips back when sent back', () => {
    expect(run([['new', true], ['new', false]])).toEqual(['true', 'back']);
  });

  it('nothing changed: the same memory object (no extra render)', () => {
    const m = nextSheetMemory(NO_SHEET, 'a', false);
    expect(nextSheetMemory(m, 'a', false)).toBe(m);
    expect(nextSheetMemory(NO_SHEET, null, false)).toBe(NO_SHEET);
  });
});
