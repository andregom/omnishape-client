import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { useGraphStore } from '../store/graphStore';
import { DEFAULT_CARD_SCALE } from './cardStyle';
import { CardFrame, PointerTilt } from './frame/frameState';
import { asPointerKind, DRAG_THRESHOLD_PX, GestureArbiter } from './gestureArbiter';
import { SceneCursor } from './sceneCursor';

export interface CardInputDeps {
  nodes: readonly GraphNode[];
  frame: CardFrame;
  tilt: PointerTilt;
  cloudRef: RefObject<THREE.Group | null>;
  camera: THREE.Camera;
  /** The canvas: leaving it drops the hover. */
  canvas: HTMLElement;
  selectedId: string | null;
  selectedIndex: number;
  linkSourceId: string | null;
  arbiter: GestureArbiter;
  cursor: SceneCursor;
  /** Re-applies the camera policy and the cursor (useSceneView). */
  sync: () => void;
}

type CardEvent = ThreeEvent<PointerEvent>;
type CardMouseEvent = ThreeEvent<MouseEvent>;

/** Pointer handlers of the card faces (the face mesh reports draw slots; the frame maps them). */
export interface CardHandlers {
  onPointerOver(e: CardEvent): void;
  onPointerOut(): void;
  onPointerDown(e: CardEvent): void;
  onPointerMove(e: CardEvent): void;
  onPointerUp(e: CardEvent): void;
  onClick(e: CardMouseEvent): void;
  onDoubleClick(e: CardMouseEvent): void;
}

export interface CardInput {
  readonly handlers: CardHandlers;
  /** The card under the pointer (index into nodes), or -1. */
  readonly hovered: { current: number };
  /** The card held by a press right now, or -1: the frame loop leaves it where the pointer has it. */
  heldIndex(): number;
}

// scratch for pointer events (not per frame)
const _p = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _hoverPlane = new THREE.Plane();

/**
 * Everything a pointer does to the cards: hover (tilt + cursor), click (select, Shift-link,
 * double-click into a space) and dragging a card. The gesture arbiter decides what a press is,
 * for mouse, pen and touch alike (ui/scene/gestureArbiter.ts); this hook only carries it out.
 */
export function useCardInput(deps: CardInputDeps): CardInput {
  const { nodes, frame, tilt, cloudRef, camera, canvas, selectedId, selectedIndex, linkSourceId } = deps;
  const { arbiter, cursor, sync } = deps;
  const selectNode = useGraphStore((s) => s.selectNode);
  const linkPick = useGraphStore((s) => s.linkPick);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  const releaseDraggedNode = useGraphStore((s) => s.releaseDraggedNode);

  const hovered = useRef(-1);
  /** The card held by the current press, or -1. */
  const pressIndex = useRef(-1);
  /** Set when a real drag just ended: swallows the click that follows its pointerup. */
  const suppressClick = useRef(false);
  /** The plane a dragged card moves on (facing the camera) and where on the card it was grabbed. */
  const drag = useMemo(() => ({ plane: new THREE.Plane(), grab: new THREE.Vector3() }), []);

  /**
   * Ends a press and, when it was a real drag, persists the card's position. Called from the
   * card's pointerup AND from window-level pointerup / cancel / blur: a touch drag that ends off
   * the card, or a gesture the browser cancels, never reaches the mesh handler. Latest closure
   * kept in a ref for the window listeners.
   */
  const endPress = useRef<(commit: boolean) => void>(() => {});
  endPress.current = (commit) => {
    const index = pressIndex.current;
    const ended = arbiter.release();
    pressIndex.current = -1;
    sync(); // the camera is free again, the cursor follows
    if (!ended) return;
    suppressClick.current = ended.moved; // a drag is not a click: the card must not open on release
    const node = nodes[index];
    if (!commit || !ended.moved || !node) return; // a plain click never moved the card
    frame.positionOf(index, _p);
    void releaseDraggedNode(node.id, { x: _p.x, y: _p.y, z: _p.z });
  };

  // fingers on the screen, counted before any scene handler (window capture): a second finger
  // is a camera gesture (pinch / two-finger pan), never a card drag
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (arbiter.pointerDown(e.pointerId, asPointerKind(e.pointerType), e.isPrimary) === 'cancelPress') {
        pressIndex.current = -1;
        sync();
      }
    };
    const up = (e: PointerEvent) => arbiter.pointerUp(e.pointerId, asPointerKind(e.pointerType));
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [arbiter, sync]);

  // a press never outlives its pointer, nor the window losing focus
  useEffect(() => {
    const onUp = (e: PointerEvent) => {
      if (arbiter.pressing && e.pointerId === arbiter.pressId) endPress.current(true);
    };
    const onBlur = () => {
      if (arbiter.pressing) endPress.current(true);
      arbiter.reset();
      sync();
    };
    const onHidden = () => {
      if (document.hidden) onBlur();
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [arbiter, sync]);

  /**
   * Hover never outlives what it was about: following the Trail (anything that changes the cards
   * shown) rebuilds the card mesh, and a hovered card that disappears never sends its "pointer
   * out"; the same when the pointer leaves the canvas for an overlay.
   */
  const clearHover = useMemo(
    () => () => {
      hovered.current = -1;
      tilt.reset();
      cursor.hoverCard = false;
      cursor.apply();
    },
    [tilt, cursor],
  );
  useEffect(() => clearHover(), [nodes, clearHover]);
  useEffect(() => {
    canvas.addEventListener('pointerleave', clearHover);
    return () => canvas.removeEventListener('pointerleave', clearHover);
  }, [canvas, clearHover]);

  /** A card's rest position, in world space (the ray's). */
  const worldPositionOf = (i: number, out: THREE.Vector3) => {
    frame.positionOf(i, out);
    return cloudRef.current ? cloudRef.current.localToWorld(out) : out;
  };

  const handlers: CardHandlers = {
    onPointerOver(e) {
      e.stopPropagation();
      const i = frame.slotCard(e.instanceId);
      if (i === undefined) return;
      hovered.current = i;
      cursor.hoverCard = true;
      cursor.apply();
    },
    onPointerOut() {
      hovered.current = -1;
      cursor.hoverCard = false;
      cursor.apply();
    },
    onClick(e) {
      e.stopPropagation();
      if (suppressClick.current) {
        suppressClick.current = false;
        return;
      }
      const i = frame.slotCard(e.instanceId);
      if (i === undefined) return;
      // a press that travelled (a camera drag ending on a card) is not a click
      const kind = asPointerKind(e.nativeEvent instanceof PointerEvent ? e.nativeEvent.pointerType : 'mouse');
      if (e.delta > DRAG_THRESHOLD_PX[kind]) return;
      const id = nodes[i].id;
      // the selected card is already in focus: clicking it again changes nothing
      if (id === selectedId && linkSourceId === null && !e.nativeEvent.shiftKey) return;
      // Shift+click links in the scene: first card = source, second = target (ARESTAS.md)
      if (e.nativeEvent.shiftKey || linkSourceId !== null) void linkPick(id);
      else selectNode(id);
    },
    onDoubleClick(e) {
      // double click on a space steps into it (its panel has the same "Open space" button)
      e.stopPropagation();
      const i = frame.slotCard(e.instanceId);
      if (i !== undefined && nodes[i].type === 'SPACE') enterSpace(nodes[i].id);
    },
    onPointerDown(e) {
      e.stopPropagation();
      const i = frame.slotCard(e.instanceId);
      if (i === undefined) return;
      // the selected card is locked at the centre: a gesture on it moves the camera (limited)
      if (i === selectedIndex) return;
      // a press left over by another pointer (an interrupted touch) never blocks a new one
      if (arbiter.pressing) endPress.current(true);
      if (!arbiter.pressCard(e.pointerId, asPointerKind(e.pointerType), e.nativeEvent.clientX, e.nativeEvent.clientY)) return;
      pressIndex.current = i;
      (e.target as Element).setPointerCapture(e.pointerId);
      suppressClick.current = false;
      // drag plane and grab offset live in world space (the ray's); positions are cloud space
      worldPositionOf(i, _p);
      drag.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(_normal), _p);
      if (e.ray.intersectPlane(drag.plane, _hit)) drag.grab.copy(_p).sub(_hit);
      else drag.grab.set(0, 0, 0);
      sync(); // mouse/pen: the camera holds still from the press; touch: once the card really drags
    },
    onPointerMove(e) {
      const step = arbiter.moveCard(e.pointerId, e.nativeEvent.clientX, e.nativeEvent.clientY);
      if (step !== 'other') {
        // the pressing pointer: a click until it travels, then the card follows it
        e.stopPropagation();
        if (step === 'still') return;
        if (step === 'dragStart') sync(); // touch: now the camera holds still
        const i = pressIndex.current;
        if (i < 0 || !e.ray.intersectPlane(drag.plane, _hit)) return;
        _hit.add(drag.grab);
        cloudRef.current?.worldToLocal(_hit);
        frame.setPosition(i, _hit);
        return;
      }
      // any other pointer over a card: the hovered card tilts toward it
      const i = frame.slotCard(e.instanceId);
      if (i === undefined) return;
      worldPositionOf(i, _p);
      _hoverPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(_normal), _p);
      if (!e.ray.intersectPlane(_hoverPlane, _hit)) return;
      _offset.copy(_hit).sub(_p);
      _right.setFromMatrixColumn(camera.matrixWorld, 0);
      _up.setFromMatrixColumn(camera.matrixWorld, 1);
      const half = 0.55 * (frame.baseScales[i] ?? DEFAULT_CARD_SCALE);
      tilt.target.x = Math.max(-1, Math.min(1, _offset.dot(_right) / half));
      tilt.target.y = Math.max(-1, Math.min(1, _offset.dot(_up) / half));
    },
    onPointerUp(e) {
      if ((e.target as Element).hasPointerCapture?.(e.pointerId)) (e.target as Element).releasePointerCapture(e.pointerId);
      // touch has no "pointer out": drop the hover so the card relaxes after the tap
      if (e.pointerType === 'touch') {
        hovered.current = -1;
        cursor.hoverCard = false;
      }
      if (!arbiter.pressing || e.pointerId !== arbiter.pressId) return;
      e.stopPropagation();
      endPress.current(true);
    },
  };

  return {
    handlers,
    hovered,
    heldIndex: () => (arbiter.pressing ? pressIndex.current : -1),
  };
}
