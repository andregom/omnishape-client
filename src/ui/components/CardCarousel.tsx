import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { prefersReducedMotion } from '../reducedMotion';
import { asPointerKind, GestureArbiter } from '../scene/gestureArbiter';
import {
  CAROUSEL,
  carouselPitch,
  carouselStep,
  carouselWindow,
  easeOutCubic,
  poseTransform,
  releaseStep,
  slotPose,
} from '../panel/carousel';

/** Where a drag must not start: text editing, pickers and the handwriting pad keep their gestures. */
const NO_SWIPE = 'input, textarea, select, [contenteditable="true"], [data-no-swipe], .carousel-nav';

const isTextTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"]');

/** One sheet width (px): the unit of the poses. Side cards have the front width, never animated. */
const unitOf = (stage: HTMLElement | null) => stage?.querySelector<HTMLElement>('.carousel-card')?.offsetWidth || 544;
/** Distance between two slots (px) on this stage. */
const pitchPxOf = (stage: HTMLElement | null) => {
  const w = unitOf(stage);
  return carouselPitch(stage?.clientWidth ?? 0, w) * w;
};

/** A card of the row: the panel's name and what its side card shows. */
export interface CarouselItem {
  readonly id: string;
  readonly label: string;
  readonly preview: ReactNode;
}

/**
 * The details sheet at the front as a 3D carousel of the node's CONTENT PANELS (spec
 * visual-language §4; panels listed in ui/panel/contentPanels.ts): the current panel is the sheet
 * in the middle, the other panels are cards cut off at the screen edges, turned a little in
 * perspective.
 *
 * Moving along it, every way leads to the same `go(step)`:
 *  - drag or swipe the sheet or a side card (mouse, pen, touch) — the scene's gesture arbiter
 *    decides what a press is, with the scene's own thresholds (drag ≠ click);
 *  - tap or click a side card; the ‹ › buttons and the named dots under the sheet (the
 *    gesture's visible twin, §3.1);
 *  - ← → keys (outside text fields, which keep their arrows).
 * Reduced motion: no turn and no depth, the same end result.
 *
 * The transforms are written straight to the slots (no React render per frame): one pose
 * function for every slot, continuous, so a drag and the turn that follows are one movement.
 */
export const CardCarousel = memo(function CardCarousel({
  items,
  currentId,
  active,
  onSelect,
  children,
}: {
  items: readonly CarouselItem[];
  currentId: string;
  /** The sheet is at the front: the row is shown. */
  active: boolean;
  onSelect(id: string): void;
  /** The sheet: the current panel, interactive. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const on = active && ids.length > 1 && ids.includes(currentId);
  const slots = useMemo(() => (on ? carouselWindow(ids, currentId) : []), [on, ids, currentId]);
  const flat = useMemo(prefersReducedMotion, []);

  const stageRef = useRef<HTMLDivElement>(null);
  const centreRef = useRef<HTMLDivElement>(null);
  const slotEls = useRef(new Map<string, HTMLDivElement>());
  /** Travel of the whole row, in slots (+1 = everything one slot to the right). */
  const offset = useRef(0);
  const tween = useRef(0);
  const arbiter = useMemo(() => new GestureArbiter(), []);
  const drag = useRef<{ x0: number; lastX: number; lastT: number; speed: number } | null>(null);
  const swallowClick = useRef(false);
  /** Is there a panel on each side? Past an end the drag resists (and springs back). */
  const ends = useRef({ prev: false, next: false });
  ends.current = { prev: ids.indexOf(currentId) > 0, next: ids.indexOf(currentId) < ids.length - 1 };

  const unit = () => unitOf(stageRef.current);
  const pitchPx = () => pitchPxOf(stageRef.current);

  const apply = useCallback(() => {
    const w = unit();
    const pitch = carouselPitch(stageRef.current?.clientWidth ?? 0, w);
    const off = offset.current;
    const place = (el: HTMLElement, p: number) => {
      const pose = slotPose(p, flat, pitch);
      el.style.transform = poseTransform(pose, w);
      el.style.opacity = pose.opacity.toFixed(3);
      el.style.zIndex = String(20 - Math.round(Math.abs(p) * 4));
      el.style.setProperty('--glint', (pose.turn / CAROUSEL.turnDeg).toFixed(3));
    };
    for (const s of slots) {
      const el = slotEls.current.get(s.id);
      if (el) place(el, s.slot + off);
    }
    const centre = centreRef.current;
    if (!centre) return;
    // at rest the sheet is left exactly as it is without the carousel: flat, facing the view
    if (off === 0) {
      centre.style.transform = '';
      centre.style.opacity = '';
      centre.style.zIndex = '20';
    } else place(centre, off);
  }, [slots, flat]);
  const applyRef = useRef(apply);
  applyRef.current = apply;

  /** Turns the row back to rest (offset 0). Always ends AT rest, even if a frame is skipped. */
  const turnHome = useCallback(() => {
    cancelAnimationFrame(tween.current);
    const from = offset.current;
    if (flat || from === 0) {
      offset.current = 0;
      applyRef.current();
      return;
    }
    const ms = CAROUSEL.turnMs * Math.min(1.4, Math.max(0.45, Math.abs(from)));
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      offset.current = k >= 1 ? 0 : from * (1 - easeOutCubic(k));
      applyRef.current();
      if (k < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
  }, [flat]);

  /** Moves `step` panels (+1 next, −1 previous), continuing from the row's current travel. */
  const go = useCallback(
    (step: number) => {
      const target = on ? carouselStep(ids, currentId, step) : null;
      if (!target) {
        turnHome(); // an end of the row: spring back
        return;
      }
      cancelAnimationFrame(tween.current);
      offset.current += step; // the new centre starts where it stood: one slot to that side
      onSelect(target);
    },
    [on, ids, currentId, onSelect, turnHome],
  );

  // every render: the slots stand where the row is; a fresh centre turns into place
  useLayoutEffect(() => {
    apply();
    if (offset.current !== 0 && !drag.current) turnHome();
  });
  // (the tween is cancelled only on unmount: an effect that re-ran on every change used to
  // cancel the turn that had just started, leaving the row frozen half-way — the card tilted
  // and the sheet off screen, reported 2026-12-16)
  useEffect(() => () => cancelAnimationFrame(tween.current), []);
  useEffect(() => {
    const onResize = () => applyRef.current();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // leaving the carousel (sheet sent back, closed): nothing of ours stays on the sheet
  useEffect(() => {
    if (on) return;
    cancelAnimationFrame(tween.current);
    offset.current = 0;
    drag.current = null;
    arbiter.reset();
    applyRef.current();
  }, [on, arbiter]);

  // ---- drag / swipe: the scene's gesture arbiter decides click vs drag ----
  const endDrag = useRef<(e: PointerEvent | null) => void>(() => {});
  endDrag.current = (e) => {
    const ended = arbiter.release(e?.pointerId);
    if (!ended) return;
    const d = drag.current;
    drag.current = null;
    stageRef.current?.removeAttribute('data-dragging');
    if (!ended.moved || !d) return;
    // a drag is not a click: the click that follows the release must not open a side card
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);
    const step = e && e.type !== 'pointercancel' ? releaseStep(offset.current, d.speed) : 0;
    if (step) go(step);
    else turnHome();
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const r = arbiter.moveCard(e.pointerId, e.clientX, e.clientY);
      if (r === 'other' || r === 'still') return;
      const d = drag.current;
      if (!d) return;
      if (r === 'dragStart') {
        cancelAnimationFrame(tween.current);
        stageRef.current?.setAttribute('data-dragging', '');
        window.getSelection()?.removeAllRanges();
      }
      const now = performance.now();
      d.speed = 0.6 * d.speed + 0.4 * ((e.clientX - d.lastX) / Math.max(1, now - d.lastT));
      d.lastX = e.clientX;
      d.lastT = now;
      let travel = (e.clientX - d.x0) / pitchPxOf(stageRef.current);
      if ((travel > 0 && !ends.current.prev) || (travel < 0 && !ends.current.next)) travel *= 0.3;
      offset.current = Math.max(-1.25, Math.min(1.25, travel));
      applyRef.current();
    };
    const up = (e: PointerEvent) => {
      arbiter.pointerUp(e.pointerId, asPointerKind(e.pointerType));
      if (arbiter.pressId === e.pointerId) endDrag.current(e);
    };
    const lost = () => {
      if (arbiter.pressing) endDrag.current(null);
      arbiter.reset();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', lost);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', lost);
    };
  }, [arbiter]);

  const onPointerDownCapture = (e: ReactPointerEvent) => {
    // a second finger turns a touch press into nothing (two fingers are never a swipe)
    if (arbiter.pointerDown(e.pointerId, asPointerKind(e.pointerType), e.isPrimary) === 'cancelPress') {
      drag.current = null;
      stageRef.current?.removeAttribute('data-dragging');
      turnHome();
    }
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (!on || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target instanceof Element && e.target.closest(NO_SWIPE)) return;
    if (!arbiter.pressCard(e.pointerId, asPointerKind(e.pointerType), e.clientX, e.clientY)) return;
    drag.current = { x0: e.clientX - offset.current * pitchPx(), lastX: e.clientX, lastT: performance.now(), speed: 0 };
  };
  const onClickCapture = (e: ReactMouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (!on || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTextTarget(e.target)) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      go(e.key === 'ArrowRight' ? 1 : -1);
    }
  };

  const index = ids.indexOf(currentId);
  return (
    <div
      ref={stageRef}
      className="card-carousel"
      data-active={on ? '' : undefined}
      onPointerDownCapture={onPointerDownCapture}
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
      onKeyDown={onKeyDown}
    >
      {slots
        .filter((s) => s.slot !== 0)
        .map((s) => {
          const item = byId.get(s.id)!;
          const side = Math.abs(s.slot) === 1;
          return (
            <div
              key={s.id}
              ref={(el) => {
                if (el) slotEls.current.set(s.id, el);
                else slotEls.current.delete(s.id);
              }}
              className="carousel-slot"
              data-side={s.slot < 0 ? 'left' : 'right'}
              data-far={side ? undefined : ''}
            >
              <button
                type="button"
                className="carousel-card"
                tabIndex={side ? 0 : -1}
                aria-hidden={side ? undefined : true}
                aria-label={t('carousel.show', { panel: item.label })}
                onClick={() => go(s.slot)}
              >
                <span className="text-[11px] uppercase tracking-wide text-slate-400">{item.label}</span>
                <span className="mt-3 block w-full">{item.preview}</span>
              </button>
            </div>
          );
        })}
      <div ref={centreRef} className="carousel-slot carousel-centre">
        {children}
      </div>
      {on && (
        <nav className="carousel-nav" aria-label={t('carousel.nav')}>
          <button
            type="button"
            className="carousel-arrow"
            aria-label={t('carousel.previous')}
            // aria-disabled, not disabled: a disabled button drops the keyboard focus (and the arrows with it)
            aria-disabled={index <= 0}
            onClick={() => go(-1)}
          >
            ‹
          </button>
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className="carousel-tab"
              aria-label={item.label}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => go(i - index)}
            >
              <span className="carousel-dot" aria-hidden />
              <span className="carousel-tab-label">{item.label}</span>
            </button>
          ))}
          <button
            type="button"
            className="carousel-arrow"
            aria-label={t('carousel.next')}
            aria-disabled={index >= ids.length - 1}
            onClick={() => go(1)}
          >
            ›
          </button>
        </nav>
      )}
    </div>
  );
});
