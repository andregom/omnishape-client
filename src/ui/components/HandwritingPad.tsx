import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  appendPoint,
  inkAddStroke,
  inkClear,
  inkHistory,
  inkUndo,
  toGrid,
  type InkHistory,
  type InkPoint,
  type InkStroke,
} from '../../domain/model/Ink';
import { drawSegment, paintInk } from '../inkCanvas';

/** Inks of the pad: light on the dark glass, plus the accents of the palette. */
const INKS = [
  { name: 'light', hex: '#e2e8f0' },
  { name: 'blue', hex: '#38bdf8' },
  { name: 'amber', hex: '#f7b24f' },
  { name: 'pink', hex: '#f472b6' },
] as const;
/** Pen widths in grid units (thin / thick). */
const WIDTHS = [5, 11] as const;

/**
 * Drawing surface of a handwriting Note (ADR-006): pen, touch and mouse through pointer events,
 * with pressure when the device has it. Undo and Clear (Undo also brings back a Clear).
 *
 *  - `touch-action: none`: a finger draws instead of scrolling the sheet or turning the carousel
 *    (`data-no-swipe`: the carousel never starts a drag here);
 *  - one stroke at a time: other pointers are ignored until it ends, and once a pen has drawn,
 *    touches are ignored (the palm resting on the screen);
 *  - coalesced events: the browser's in-between points, so fast strokes stay smooth.
 */
export const HandwritingPad = memo(function HandwritingPad({
  value,
  onChange,
}: {
  value: readonly InkStroke[];
  onChange(strokes: readonly InkStroke[]): void;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [history, setHistory] = useState<InkHistory>(() => inkHistory(value));
  const [color, setColor] = useState<string>(INKS[0].hex);
  const [width, setWidth] = useState<number>(WIDTHS[0]);
  const scale = useRef(1);
  const live = useRef<{ id: number; stroke: InkStroke } | null>(null);
  const penSeen = useRef(false);

  // the parent always holds the strokes on screen (saved with the form)
  const commit = (next: InkHistory) => {
    setHistory(next);
    onChange(next.strokes);
  };

  // full redraw on every change and whenever the pad is resized (the sheet grows at the front)
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) scale.current = paintInk(canvas, history.strokes);
  }, [history]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      scale.current = paintInk(canvas, history.strokes);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [history]);

  const pointOf = (e: PointerEvent, pressure: boolean): InkPoint => {
    const r = canvasRef.current!.getBoundingClientRect();
    return toGrid(e.clientX - r.left, e.clientY - r.top, r.width, r.height, pressure ? e.pressure : 0.5);
  };

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (live.current) return; // one stroke at a time
    if (e.pointerType === 'pen') penSeen.current = true;
    else if (e.pointerType === 'touch' && penSeen.current) return; // palm rejection
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pressure = e.pointerType === 'pen';
    const first = pointOf(e.nativeEvent, pressure);
    live.current = { id: e.pointerId, stroke: { color, width, pressure, points: [first] } };
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawSegment(ctx, live.current.stroke, first, first, scale.current);
  };

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cur = live.current;
    if (!cur || cur.id !== e.pointerId) return;
    const ctx = canvasRef.current?.getContext('2d');
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const before = cur.stroke.points;
      const points = appendPoint(before, pointOf(ev, cur.stroke.pressure));
      if (points === before) continue;
      cur.stroke = { ...cur.stroke, points };
      if (ctx) drawSegment(ctx, cur.stroke, points[points.length - 2] ?? points[0], points[points.length - 1], scale.current);
    }
  };

  const onEnd = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const cur = live.current;
    if (!cur || cur.id !== e.pointerId) return;
    live.current = null;
    commit(inkAddStroke(history, cur.stroke));
  };

  const count = history.strokes.length;
  const tool = 'flex min-h-11 min-w-11 items-center justify-center rounded-lg text-xs transition-colors';
  return (
    <div className="flex flex-col gap-1.5" data-no-swipe>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t('ink.area', { count })}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        className="ink-pad aspect-[16/10] w-full cursor-crosshair touch-none rounded-xl"
      />
      <div role="toolbar" aria-label={t('ink.tools')} className="flex flex-wrap items-center gap-1">
        {INKS.map((c) => (
          <button
            key={c.hex}
            type="button"
            aria-label={t(`ink.colors.${c.name}`)}
            aria-pressed={color === c.hex}
            onClick={() => setColor(c.hex)}
            className={`${tool} ${color === c.hex ? 'bg-slate-700/70' : 'hover:bg-slate-800'}`}
          >
            <span className="h-4 w-4 rounded-full ring-1 ring-white/25" style={{ background: c.hex }} aria-hidden />
          </button>
        ))}
        {WIDTHS.map((w, i) => (
          <button
            key={w}
            type="button"
            aria-label={t(i === 0 ? 'ink.thin' : 'ink.thick')}
            aria-pressed={width === w}
            onClick={() => setWidth(w)}
            className={`${tool} ${width === w ? 'bg-slate-700/70' : 'hover:bg-slate-800'}`}
          >
            <span className="rounded-full bg-slate-200" style={{ width: 4 + i * 6, height: 4 + i * 6 }} aria-hidden />
          </button>
        ))}
        <span className="ml-auto" />
        <button
          type="button"
          onClick={() => commit(inkUndo(history))}
          disabled={history.past.length === 0}
          className={`${tool} px-3 text-slate-300 hover:bg-slate-800 disabled:opacity-35`}
        >
          ↶ {t('ink.undo')}
        </button>
        <button
          type="button"
          onClick={() => commit(inkClear(history))}
          disabled={count === 0}
          className={`${tool} px-3 text-slate-300 hover:bg-slate-800 disabled:opacity-35`}
        >
          {t('ink.clear')}
        </button>
      </div>
    </div>
  );
});

/** Ink shown, not edited (the carousel card, the node page). */
export const InkView = memo(function InkView({ strokes, label }: { strokes: readonly InkStroke[]; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    paintInk(canvas, strokes);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => paintInk(canvas, strokes));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [strokes]);
  return <canvas ref={ref} role="img" aria-label={label} className="ink-pad aspect-[16/10] w-full rounded-xl" />;
});
