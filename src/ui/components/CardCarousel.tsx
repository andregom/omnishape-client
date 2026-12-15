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
import type { GraphNode } from '../../domain/model/GraphNode';
import { decodeInk } from '../../domain/model/Ink';
import { kindOf, defaultKind } from '../../domain/model/NodeFields';
import { TYPE_COLORS } from '../nodeIcons';
import { prefersReducedMotion } from '../reducedMotion';
import { asPointerKind, GestureArbiter } from '../scene/gestureArbiter';
import {
  CAROUSEL,
  carouselPitch,
  carouselStep,
  carouselWindow,
  dotWindow,
  easeOutCubic,
  poseTransform,
  releaseStep,
  slotPose,
} from '../panel/carousel';
import { useGraphStore } from '../store/graphStore';
import { InkView } from './HandwritingPad';

/** Where a drag must not start: text editing, pickers and the handwriting pad keep their gestures. */
const NO_SWIPE = 'input, textarea, select, [contenteditable="true"], [data-no-swipe]';

const isTextTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"]');

/** A neighbour as a card of the carousel: what the node is, at a glance. */
const NodePreview = memo(function NodePreview({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const kind = kindOf(node.type, node.metadata);
  const ink = useMemo(() => (kind === 'handwriting' ? decodeInk(node.metadata.ink) : []), [kind, node.metadata]);
  const date = typeof node.metadata.startDate === 'string' ? node.metadata.startDate : null;
  return (
    <>
      <span className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-slate-400">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TYPE_COLORS[node.type] }} aria-hidden />
        {t(`nodeType.${node.type}`)}
        {kind !== defaultKind(node.type) && <span className="normal-case text-slate-500">· {t(`kind.${kind}`)}</span>}
      </span>
      <span className="mt-3 line-clamp-2 text-lg font-semibold leading-snug text-slate-50">{node.title}</span>
      {date && <span className="mt-1 text-xs text-slate-400">{date}</span>}
      {ink.length > 0 && (
        <span className="mt-4 block">
          <InkView strokes={ink} label={t('ink.preview', { title: node.title })} />
        </span>
      )}
      {node.contentMarkdown && (
        <span className="mt-4 line-clamp-6 whitespace-pre-line text-sm leading-relaxed text-slate-300">
          {node.contentMarkdown}
        </span>
      )}
    </>
  );
});

/**
 * The details sheet at the front as a 3D card carousel (spec visual-language §4.1): the selected
 * node in the middle, its neighbours in the current space cut off at the screen edges, turned
 * a little in perspective (ring and order: ui/panel/carousel.ts).
 *
 * Moving through it, every way leads to the same `go(step)`:
 *  - drag or swipe the sheet or a side card (mouse, pen, touch) — the gesture arbiter of the
 *    scene decides what a press is, with the scene's own thresholds (drag ≠ click);
 *  - tap or click a side card; the ‹ › buttons under the sheet (the gesture's visible twin);
 *  - ← → keys (outside text fields, which keep their arrows).
 * Selecting the neighbour is a normal selection (the camera glides to it behind the sheet);
 * the sheet stays at the front and the ring turns into place. Reduced motion: no turn, flat.
 *
 * The transforms are written straight to the slots (no React render per frame): one pose
 * function for every slot, continuous, so a drag and the turn that follows are one movement.
 */
export const CardCarousel = memo(function CardCarousel({
  node,
  active,
  onBrowse,
  children,
}: {
  node: GraphNode | null;
  /** The sheet is at the front showing a node: the ring is shown. */
  active: boolean;
  /** Called with the node the carousel moves to, before it is selected. */
  onBrowse(id: string): void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const visible = useGraphStore((s) => s.visibleNodes);
  const browseNode = useGraphStore((s) => s.browseNode);
  const ids = useMemo(() => visible.map((n) => n.id), [visible]);
  const byId = useMemo(() => new Map(visible.map((n) => [n.id, n])), [visible]);
  const on = active && !!node && ids.length > 1 && byId.has(node.id);
  const slots = useMemo(() => (on && node ? carouselWindow(ids, node.id) : []), [on, ids, node]);
  const flat = useMemo(prefersReducedMotion, []);

  const stageRef = useRef<HTMLDivElement>(null);
  const centreRef = useRef<HTMLDivElement>(null);
  const slotEls = useRef(new Map<string, HTMLDivElement>());
  /** Travel of the whole ring, in slots (+1 = everything one slot to the right). */
  const offset = useRef(0);
  const tween = useRef(0);
  const arbiter = useMemo(() => new GestureArbiter(), []);
  const drag = useRef<{ id: number; x0: number; lastX: number; lastT: number; speed: number } | null>(null);
  const swallowClick = useRef(false);
  /** Focus was inside the sheet when it moved: the new sheet takes it. */
  const pendingFocus = useRef(false);

  /** One sheet width (px): the unit of the poses. The side cards have the front width, never animated. */
  const unit = () => {
    const card = stageRef.current?.querySelector<HTMLElement>('.carousel-card');
    return card?.offsetWidth || stageRef.current?.querySelector<HTMLElement>('.detail-panel')?.offsetWidth || 544;
  };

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
    // at rest the sheet is left exactly as it is without the carousel (no transform of ours)
    if (off === 0 && !drag.current) {
      centre.style.transform = '';
      centre.style.opacity = '';
      centre.style.zIndex = '20';
    } else place(centre, off);
  }, [slots, flat]);

  const turnHome = useCallback(() => {
    cancelAnimationFrame(tween.current);
    const from = offset.current;
    if (flat || from === 0) {
      offset.current = 0;
      apply();
      return;
    }
    const ms = CAROUSEL.turnMs * Math.min(1.4, Math.max(0.45, Math.abs(from)));
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      offset.current = from * (1 - easeOutCubic(k));
      apply();
      if (k < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
  }, [apply, flat]);

  /** Moves `step` cards (+1 next, −1 previous), continuing from the ring's current travel. */
  const go = useCallback(
    (step: number) => {
      if (!node || !on) return;
      const target = carouselStep(ids, node.id, step);
      if (!target) return;
      // focus inside the sheet goes with it (the sheet remounts for the new node)
      const keepFocus = !!stageRef.current?.querySelector('.detail-panel')?.contains(document.activeElement);
      cancelAnimationFrame(tween.current);
      offset.current += step; // the new centre starts where it stood: one slot to that side
      pendingFocus.current = keepFocus;
      onBrowse(target);
      browseNode(target);
    },
    [node, on, ids, onBrowse, browseNode],
  );

  // every render: the slots stand where the ring is; a fresh centre turns into place
  useLayoutEffect(() => {
    apply();
    if (offset.current !== 0 && !drag.current) turnHome();
    if (pendingFocus.current) {
      pendingFocus.current = false;
      stageRef.current?.querySelector<HTMLElement>('.detail-panel')?.focus({ preventScroll: true });
    }
  });
  useEffect(() => {
    const onResize = () => apply();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(tween.current);
    };
  }, [apply]);
  // leaving the carousel (sheet sent back, closed): nothing of ours stays on the sheet
  useEffect(() => {
    if (on) return;
    cancelAnimationFrame(tween.current);
    offset.current = 0;
    drag.current = null;
    arbiter.reset();
    apply();
  }, [on, apply, arbiter]);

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
      const dt = Math.max(1, now - d.lastT);
      d.speed = 0.6 * d.speed + 0.4 * ((e.clientX - d.lastX) / dt);
      d.lastX = e.clientX;
      d.lastT = now;
      const w = unit();
      const pitchPx = carouselPitch(stageRef.current?.clientWidth ?? 0, w) * w;
      offset.current = Math.max(-1.25, Math.min(1.25, (e.clientX - d.x0) / pitchPx));
      apply();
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
  }, [arbiter, apply]);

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
    const w = unit();
    const pitchPx = carouselPitch(stageRef.current?.clientWidth ?? 0, w) * w;
    drag.current = { id: e.pointerId, x0: e.clientX - offset.current * pitchPx, lastX: e.clientX, lastT: performance.now(), speed: 0 };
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

  const index = on && node ? ids.indexOf(node.id) : -1;
  const dots = on ? dotWindow(ids.length, index) : [];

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
          const n = byId.get(s.id)!;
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
                aria-label={t(s.slot < 0 ? 'carousel.previousCard' : 'carousel.nextCard', { title: n.title })}
                style={{ ['--tint' as string]: TYPE_COLORS[n.type] ?? '#38bdf8' }}
                onClick={() => go(Math.sign(s.slot) * (side ? 1 : 2))}
              >
                <NodePreview node={n} />
              </button>
            </div>
          );
        })}
      <div ref={centreRef} className="carousel-slot carousel-centre">
        {children}
      </div>
      {on && (
        <nav className="carousel-nav" aria-label={t('carousel.nav')}>
          <button type="button" className="carousel-arrow" aria-label={t('carousel.previous')} onClick={() => go(-1)}>
            ‹
          </button>
          <span className="flex items-center gap-1.5" aria-hidden>
            {dots.map((i) => (
              <span key={i} className="carousel-dot" data-current={i === index ? '' : undefined} />
            ))}
          </span>
          <span className="carousel-count" aria-live="polite">
            {t('carousel.position', { index: index + 1, total: ids.length })}
          </span>
          <button type="button" className="carousel-arrow" aria-label={t('carousel.next')} onClick={() => go(1)}>
            ›
          </button>
        </nav>
      )}
    </div>
  );
});
