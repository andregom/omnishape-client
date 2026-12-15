import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { childCount, isDefaultSpace, isSpace } from '../../domain/model/Space';
import { cardActionArc, CardActionKind } from '../cardActions';
import { FOCUS_DISTANCE } from '../focusTransform';
import { labelUpOffset } from '../labelPlacement';
import { TYPE_COLORS } from '../nodeIcons';
import { isolateFromScene } from '../overlayEvents';
import { CARD_ACTIONS, FOCUS_VEIL, LABEL } from '../scene/cardStyle';
import { useGraphStore } from '../store/graphStore';

/**
 * Options around the selected card (upper semicircle): open, edit, relations, link, details,
 * delete. Same glass language as the cards, told apart just enough: round, neutral glass, only a
 * hint of the node's colour on the rim. Touch first: 44 px targets and labels always visible.
 * They pop out from the card one after another (reduced motion: they simply appear).
 *
 * Follows the card from the parent's frame loop (`update`), like the edges; the radius tracks the
 * card's size on screen through a CSS variable, so nothing re-renders per frame.
 *
 * While they are open, a veil (FOCUS_VEIL) puts the scene behind them slightly out of focus: one
 * CSS backdrop blur laid right over the canvas, under these options, with soft clear holes over
 * the selected card and its name. It fades in and out (instantly with reduced motion).
 */
export interface CardActionsHandle {
  /** `at` = selected card centre (cloud-local) or null; `half` = card half size (local units). */
  update(at: THREE.Vector3 | null, half: number): void;
}

const ACTION_ICONS: Readonly<Record<CardActionKind, string>> = {
  open: 'M14 4h5v16h-5M10 8l4 4-4 4M14 12H3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  relations: 'M6 12a2 2 0 100-4 2 2 0 000 4zM18 6a2 2 0 100-4 2 2 0 000 4zM18 22a2 2 0 100-4 2 2 0 000 4zM7.7 9.1l8.6-4.2M7.7 10.9l8.6 8.2',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  details: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7.5v.5',
  remove: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  disable: 'M12 21a9 9 0 100-18 9 9 0 000 18zM5.6 5.6l12.8 12.8',
};


const _world = new THREE.Vector3();
const _edge = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _name = new THREE.Vector3();

/** The veil's clear holes on screen (CSS px): card centre + radius, name centre + half sizes. */
type VeilHoles = [cx: number, cy: number, cr: number, nx: number, ny: number, nw: number, nh: number];
const VEIL_VARS = ['--cx', '--cy', '--cr', '--nx', '--ny', '--nw', '--nh'] as const;

interface Props {
  readonly node: GraphNode | null;
}

export const CardActions = forwardRef<CardActionsHandle, Props>(function CardActions({ node }, ref) {
  const { t } = useTranslation();
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const radiusRef = useRef(0);
  const growRef = useRef(1);
  const veilRef = useRef<HTMLDivElement | null>(null);
  const veilOn = useRef(false);
  const holes = useRef<VeilHoles>([0, 0, 0, 0, 0, 0, 0]);
  /** What the veil's CSS variables hold now: written only when a hole moves by half a pixel. */
  const applied = useRef<VeilHoles>([-1, -1, -1, -1, -1, -1, -1]);
  const titleLength = useRef(0);
  const gl = useThree((s) => s.gl);
  const nodes = useGraphStore((s) => s.nodes);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const linkPick = useGraphStore((s) => s.linkPick);
  const selectNode = useGraphStore((s) => s.selectNode);
  const deleteNode = useGraphStore((s) => s.deleteNode);
  const setSpaceDisabled = useGraphStore((s) => s.setSpaceDisabled);
  const bringPanelForward = useGraphStore((s) => s.bringPanelForward);
  // the details sheet at the front is the focus: the options step aside until it goes back
  const panelForward = useGraphStore((s) => s.panelForward);

  const kinds = useMemo<CardActionKind[]>(() => {
    if (!node) return [];
    const out: CardActionKind[] = [];
    if (isSpace(node)) out.push('open');
    out.push('edit', 'relations', 'link', 'details');
    // default spaces are disabled, never deleted (ADR-005)
    out.push(isDefaultSpace(node) ? 'disable' : 'remove');
    return out;
  }, [node]);
  const arc = useMemo(() => cardActionArc(kinds.length), [kinds.length]);
  titleLength.current = node?.title.length ?? 0;

  // the veil: one element right over the canvas (under every overlay drei adds after it)
  useEffect(() => {
    const canvas = gl.domElement;
    if (!canvas.parentElement) return;
    const veil = document.createElement('div');
    veil.className = 'focus-veil';
    veil.setAttribute('aria-hidden', 'true');
    veil.style.setProperty('--veil-blur', `${FOCUS_VEIL.blurPx}px`);
    veil.style.setProperty('--veil-dim', String(FOCUS_VEIL.dim));
    veil.style.setProperty('--veil-fade', `${FOCUS_VEIL.fadeMs}ms`);
    canvas.after(veil);
    veilRef.current = veil;
    return () => {
      veil.remove();
      veilRef.current = null;
    };
  }, [gl]);
  const open = node !== null && !panelForward;
  useEffect(() => {
    veilOn.current = open;
    veilRef.current?.classList.toggle('is-on', open);
  }, [open]);

  useImperativeHandle(
    ref,
    () => ({
      update(at, half) {
        const group = groupRef.current;
        const ring = ringRef.current;
        if (!group || !ring || !at || !group.parent) return;
        group.position.copy(at);
        // card radius on screen: project its centre and a point half a card to the camera's right
        group.parent.localToWorld(_world.copy(at));
        _right.setFromMatrixColumn(camera.matrixWorld, 0);
        _edge.copy(_world).addScaledVector(_right, half);
        // nearer than the focus distance, the options grow with the card (never below 44 px)
        const near = _world.distanceTo(camera.position);
        const grow = Math.min(CARD_ACTIONS.maxScale, Math.max(1, near > 1e-3 ? FOCUS_DISTANCE / near : 1));
        if (Math.abs(grow - growRef.current) > 0.01) {
          growRef.current = grow;
          ring.style.setProperty('--s', grow.toFixed(3));
        }
        _world.project(camera);
        _edge.project(camera);
        const halfPx = (Math.abs(_edge.x - _world.x) * size.width) / 2;
        const px = halfPx + CARD_ACTIONS.ringGapPx * growRef.current;
        if (Math.abs(px - radiusRef.current) > 0.5) {
          radiusRef.current = px;
          ring.style.setProperty('--r', `${px.toFixed(1)}px`);
        }
        const veil = veilRef.current;
        if (!veil || !veilOn.current || half <= 0) return;
        // the name sits under the card (anchored at its top), centred on the card
        _up.setFromMatrixColumn(camera.matrixWorld, 1);
        group.parent.localToWorld(_name.copy(at));
        _name.addScaledVector(_up, labelUpOffset('below', half) - LABEL.fontSize * 0.6).project(camera);
        const pxPerUnit = halfPx / half;
        const nh = FOCUS_VEIL.nameHalfHeight * LABEL.fontSize * pxPerUnit;
        const h = holes.current;
        h[0] = ((_world.x + 1) / 2) * size.width;
        h[1] = ((1 - _world.y) / 2) * size.height;
        h[2] = halfPx * FOCUS_VEIL.cardHole;
        h[3] = ((_name.x + 1) / 2) * size.width;
        h[4] = ((1 - _name.y) / 2) * size.height;
        h[5] = Math.max(halfPx, titleLength.current * FOCUS_VEIL.nameCharWidth * LABEL.fontSize * pxPerUnit) + nh;
        h[6] = nh;
        const a = applied.current;
        for (let i = 0; i < VEIL_VARS.length; i++) {
          if (Math.abs(h[i] - a[i]) < 0.5) continue;
          a[i] = h[i];
          veil.style.setProperty(VEIL_VARS[i], `${h[i].toFixed(1)}px`);
        }
      },
    }),
    [camera, size.width, size.height],
  );

  if (!node || panelForward) return null;
  const tint = TYPE_COLORS[node.type] ?? '#94a3b8';

  function run(kind: CardActionKind) {
    if (!node) return;
    const panel = document.getElementById('node-details');
    switch (kind) {
      case 'open':
        enterSpace(node.id);
        return;
      case 'edit': {
        bringPanelForward(true);
        const title = document.getElementById('node-title') as HTMLInputElement | null;
        title?.focus();
        title?.select();
        return;
      }
      case 'relations':
        bringPanelForward(true);
        document.getElementById('node-links')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      case 'link':
        // back to the space to pick the other node: the hint at the top says so (✕ or Esc aborts)
        void linkPick(node.id);
        selectNode(null);
        return;
      case 'details':
        bringPanelForward(true);
        panel?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      case 'disable':
        void setSpaceDisabled(node.id, true);
        return;
      case 'remove':
        // a space with content needs a choice (move content up or delete all): the panel asks
        if (isSpace(node) && childCount(nodes, node.id) > 0) {
          document.getElementById('node-delete')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          void deleteNode(node.id);
        }
    }
  }

  return (
    <group ref={groupRef}>
      <Html center zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
        <div
          ref={(el) => {
            // the options are interface over the scene: taps on them never reach it (no deselect)
            ringRef.current = el;
            const undo = isolateFromScene(el);
            return () => {
              undo?.();
              ringRef.current = null;
            };
          }}
          key={node.id /* a new selection replays the pop-out */}
          role="toolbar"
          aria-label={t('actions.toolbar', { node: node.title })}
          className="card-actions relative h-0 w-0"
          style={{ ['--r' as string]: `${radiusRef.current || 90}px`, ['--s' as string]: growRef.current, ['--tint' as string]: tint }}
        >
          {kinds.map((kind, i) => (
            <div
              key={kind}
              className="card-action-slot absolute left-0 top-0"
              style={{
                ['--cx' as string]: arc[i].x.toFixed(3),
                ['--cy' as string]: arc[i].y.toFixed(3),
                ['--i' as string]: i,
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  run(kind);
                }}
                aria-label={t(`actions.${kind}`)}
                className={`card-action ${kind === 'remove' ? 'card-action-danger' : ''}`}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={ACTION_ICONS[kind]} />
                </svg>
                <span className="card-action-label">{t(`actions.${kind}`)}</span>
              </button>
            </div>
          ))}
        </div>
      </Html>
    </group>
  );
});
