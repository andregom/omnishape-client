import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Billboard, Grid, MapControls, OrbitControls, Text } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { neighboursOf, SceneEdge, sceneEdges } from '../../domain/model/EdgeView';
import { GraphNode } from '../../domain/model/GraphNode';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { priorityOf } from '../../domain/strategy/DrawerPerspectiveStrategy';
import { BlackHole } from './BlackHole';
import { SpaceLens } from './SpaceLens';
import { BACK_SPACE_LAYER } from '../spaceLens';
import { PanelViewOffset } from './PanelViewOffset';
import { EdgeLayer, EdgeLayerHandle } from './EdgeLayer';
import { CardActions, CardActionsHandle } from './CardActions';
import { ICON_TYPE, iconKeyOf, NODE_ICON_PATHS, TYPE_COLORS } from '../nodeIcons';
import { resolveBackdrop } from '../../domain/model/Backdrop';
import { cloudBounds, computeFocusTransform, FocusTransform, nearGuardPushBack } from '../focusTransform';
import { edgeAnchorOffset, labelAnchorY, labelUpOffset } from '../labelPlacement';
import { useGraphStore } from '../store/graphStore';
import { applyCameraPolicy, cameraPolicy } from '../scene/cameraPolicy';
import { asPointerKind, cursorFor, DRAG_THRESHOLD_PX, GestureArbiter } from '../scene/gestureArbiter';

// Module-scoped scratch objects reused every frame — Iris Xe 60 FPS invariant:
// FORBIDDEN: new THREE.Vector3/Color/Matrix4/Quaternion inside useFrame.
const _position = new THREE.Vector3();
const _target = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _camQuat = new THREE.Quaternion();
const _tiltQuat = new THREE.Quaternion();
const _tiltAxis = new THREE.Vector3();
const _localTilt = new THREE.Quaternion();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _iconScale = new THREE.Vector3(1.15, 1.15, 1.15);
const _plane = new THREE.Plane();
const _normal = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _grabOffset = new THREE.Vector3();
/** Camera position / orientation seen from inside the (possibly turned) cloud group. */
const _camLocal = new THREE.Vector3();
/** Camera forward seen from inside the cloud (depth sort) and a reusable tint. */
const _fwdLocal = new THREE.Vector3();
const _tint = new THREE.Color();
const _invCloudQuat = new THREE.Quaternion();
const _focusNode = new THREE.Vector3();
const _trailPos = new THREE.Vector3();
const _actionsAt = new THREE.Vector3();
const _ray = new THREE.Vector3();
/**
 * The selected card is always the frontmost (spec visual-language §2.1): any card closer to the
 * camera than it, plus this gap (layout units), recedes along its own line of sight until it is
 * behind. Along the ray it keeps its place on screen, only deeper (smaller): the spatial
 * arrangement holds, and the options around the selected card never sit over a nearer card.
 */
const FRONT_GAP = 1.2;
/** How fast a card recedes / comes back (1/s, exponential). */
const RECEDE_FOLLOW = 6;
/*
 * While a node is selected it is LOCKED at the centre of the view: the orbit turns around the
 * node itself (it never leaves the centre), within a small range of angles; panning off and the
 * short distance range too. All of it comes from the camera policy (ui/scene/cameraPolicy.ts),
 * the only place that sets the controls. A gesture that starts on the selected card moves the
 * camera (it is never a card drag).
 */
const _lockAt = new THREE.Vector3();
const _holeAt = new THREE.Vector3();
const _releaseAt = new THREE.Vector3();

const _centroid = new THREE.Vector3();
const _camDir = new THREE.Vector3();

/** Rate of the cloud gliding to a focused node (higher = snappier). */
const FOCUS_FOLLOW = 4;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Priority-scaled size: priority 1 → ~0.94, priority 5 → 1.5. */
function priorityScale(node: GraphNode): number {
  return 0.8 + priorityOf(node) * 0.14;
}



function strokePath(ctx: CanvasRenderingContext2D, type: string) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  switch (type) {
    case 'TASK':
      ctx.rect(36, 36, 56, 56);
      ctx.moveTo(48, 64);
      ctx.lineTo(59, 76);
      ctx.lineTo(82, 50);
      break;
    case 'COMPLETED':
      ctx.arc(64, 64, 29, 0, Math.PI * 2);
      ctx.moveTo(50, 64);
      ctx.lineTo(60, 74);
      ctx.lineTo(80, 52);
      break;
    case 'EVENT':
      ctx.rect(36, 42, 56, 50);
      ctx.moveTo(36, 56);
      ctx.lineTo(92, 56);
      ctx.moveTo(50, 34);
      ctx.lineTo(50, 46);
      ctx.moveTo(78, 34);
      ctx.lineTo(78, 46);
      ctx.moveTo(48, 68);
      ctx.lineTo(56, 68);
      ctx.moveTo(62, 68);
      ctx.lineTo(70, 68);
      ctx.moveTo(48, 78);
      ctx.lineTo(56, 78);
      break;
    case 'KNOWLEDGE':
      ctx.moveTo(64, 48);
      ctx.bezierCurveTo(55, 40, 44, 39, 34, 43);
      ctx.lineTo(34, 86);
      ctx.bezierCurveTo(44, 82, 55, 83, 64, 90);
      ctx.bezierCurveTo(73, 83, 84, 82, 94, 86);
      ctx.lineTo(94, 43);
      ctx.bezierCurveTo(84, 39, 73, 40, 64, 48);
      ctx.closePath();
      ctx.moveTo(64, 48);
      ctx.lineTo(64, 90);
      break;
    case 'DOCUMENT':
      ctx.rect(42, 32, 44, 64);
      ctx.moveTo(52, 48);
      ctx.lineTo(76, 48);
      ctx.moveTo(52, 60);
      ctx.lineTo(76, 60);
      ctx.moveTo(52, 72);
      ctx.lineTo(68, 72);
      break;
    case 'SPACE':
      // a cube seen from a corner: a container you can step into
      ctx.moveTo(64, 32);
      ctx.lineTo(92, 48);
      ctx.lineTo(92, 80);
      ctx.lineTo(64, 96);
      ctx.lineTo(36, 80);
      ctx.lineTo(36, 48);
      ctx.closePath();
      ctx.moveTo(36, 48);
      ctx.lineTo(64, 64);
      ctx.lineTo(92, 48);
      ctx.moveTo(64, 64);
      ctx.lineTo(64, 96);
      break;
    case 'NOTE':
    default:
      ctx.rect(36, 34, 56, 60);
      ctx.moveTo(48, 52);
      ctx.lineTo(80, 52);
      ctx.moveTo(48, 64);
      ctx.lineTo(80, 64);
      ctx.moveTo(48, 76);
      ctx.lineTo(70, 76);
      break;
  }
  ctx.stroke();
}

/**
 * Hover only — at rest every card is still and faces the camera.
 * Tilt: the card turns about a single axis perpendicular to the pointer offset, with the angle
 * capped by the *radial* distance from the centre. Independent X+Y angles used to add up at
 * the corners (~0.7 rad on the diagonal) and the square read as a rhombus.
 */
const TILT_MAX = 0.32;
/** Smoothing rate of the tilt following the pointer (higher = snappier). */
const TILT_FOLLOW = 9;
const HOVER_SCALE = 1.1;
const SELECTED_SCALE = 1.06;
/** Hovered card comes toward the camera a little (world units). */
const HOVER_LIFT = 0.35;
const HOVER_LIGHT = 2.2;
/** How far the hover highlight slides across the card with the pointer (world units). */
const SHEEN_TRAVEL = 1.1;
/**
 * Environment reflections (local RoomEnvironment, no HDR download). Passed per material: with
 * `scene.environment` three ignores `material.envMapIntensity`, and the face must stay dark.
 */
const GLASS_EDGE_ENV = 0.45;
const GLASS_CAP_ENV = 0.25;
/**
 * Fresnel silhouette of the glass side walls: real glass reflects far more at grazing angles,
 * so the outer contour joining the front and back rounded corners lights up, while a wall seen
 * head-on stays clear. Without it the two corner arcs looked disconnected. Strength chosen by
 * the user from a side-by-side comparison (2026-12-11, "v3"); slightly tinted by the type colour.
 */
const GLASS_FRESNEL = 1.1;
function addGlassFresnel(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <dithering_fragment>',
    `#include <dithering_fragment>
    {
      float glassEdge = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
      #if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
        vec3 glassTint = mix(vec3(1.0), vColor, 0.35);
      #else
        vec3 glassTint = vec3(1.0);
      #endif
      gl_FragColor.rgb += glassTint * pow(glassEdge, 3.0) * ${GLASS_FRESNEL.toFixed(2)};
    }`,
  );
}
const FACE_ENV = 0.12;

/**
 * Glass card: the icon face at z=0, a copy of its border GLASS_DEPTH behind it, and a
 * translucent rounded slab filling the gap. Rounded rect matches the chip in the texture
 * (120/128 wide, radius 28/128). At rest the card faces the camera; the depth and the rim
 * reflections open up as the hovered card tilts, and through perspective off-centre.
 */
const GLASS_DEPTH = 0.28;
/** Rounded glass rim: catches the environment and the hover light along the edges. */
const GLASS_BEVEL = 0.045;
const CHIP_W = 120 / 128;
const CHIP_R = 28 / 128;
/** Rounded rect with true circular corners — the same geometry canvas `roundRect` draws. */
function roundedRectShape(half: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const e = half - radius;
  shape.moveTo(-e, -half);
  shape.lineTo(e, -half);
  shape.absarc(e, -e, radius, -Math.PI / 2, 0, false);
  shape.lineTo(half, e);
  shape.absarc(e, e, radius, 0, Math.PI / 2, false);
  shape.lineTo(-e, half);
  shape.absarc(-e, e, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(-half, -e);
  shape.absarc(-e, -e, radius, Math.PI, Math.PI * 1.5, false);
  return shape;
}

const glassGeometry = (() => {
  // The bevel grows the outline by bevelSize; inset half-size AND radius by the same amount so
  // the outer offset curve lands exactly on the face border: same radius, parallel everywhere.
  const bevelSize = GLASS_BEVEL * 0.6;
  const shape = roundedRectShape(CHIP_W / 2 - bevelSize, CHIP_R - bevelSize);
  const inner = GLASS_DEPTH - 2 * GLASS_BEVEL - 0.006;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: inner,
    bevelEnabled: true,
    bevelThickness: GLASS_BEVEL,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 16,
  });
  // bevel adds GLASS_BEVEL on both ends: span [-GLASS_DEPTH, -0.006], just behind the face
  geo.translate(0, 0, -GLASS_DEPTH + GLASS_BEVEL);
  return geo;
})();
const backBorderGeometry = new THREE.PlaneGeometry(1, 1).translate(0, 0, -GLASS_DEPTH);

/** White rounded-rect outline, tinted per instance with the type colour. */
const backBorderTexture = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(4, 4, 120, 120, 28);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
})();

function typeColor(type: string, out: THREE.Color): THREE.Color {
  return out.set(TYPE_COLORS[type] ?? '#9aa8bf');
}

/** Draws one type's icon chip into a 128×128 cell of `ctx` (origin at the cell's top-left). */
function drawIcon(ctx: CanvasRenderingContext2D, type: string): void {
  const color = TYPE_COLORS[type] ?? '#9aa8bf';
  drawChip(ctx, color);
  ctx.strokeStyle = color;
  strokePath(ctx, type);
}

/** A preset/space icon (SVG path, 24×24) on the same chip, in its type's colour. */
function drawPathIcon(ctx: CanvasRenderingContext2D, key: string): void {
  const color = TYPE_COLORS[ICON_TYPE[key]] ?? '#9aa8bf';
  drawChip(ctx, color);
  ctx.save();
  ctx.translate(64, 64);
  ctx.scale(2.4, 2.4);
  ctx.translate(-12, -12);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8 / 2.4; // same stroke weight as the type icons
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(NODE_ICON_PATHS[key]));
  ctx.restore();
}

function drawChip(ctx: CanvasRenderingContext2D, color: string): void {
  // chip backdrop so icons read over the dark scene
  ctx.fillStyle = 'rgba(15, 23, 42, 0.68)'; // tinted glass: the back border shows through
  ctx.beginPath();
  ctx.roundRect(4, 4, 120, 120, 28);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(4, 4, 120, 120, 28);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * All icons (type icons, then preset/space icons) in ONE texture (8 columns of 128 px cells), so every card face is a single
 * InstancedMesh that can be sorted back-to-front each frame (spec visual-language, law F3:
 * translucency between cards must not depend on their type). Each instance picks its cell
 * through the `aAtlas` attribute (UV offset).
 */
const ATLAS_TYPES = Object.keys(TYPE_COLORS);
/** Preset/space icons follow the type icons (ui/nodeIcons.ts). */
const ATLAS_ICONS = Object.keys(NODE_ICON_PATHS);
const ATLAS_COLS = 8;
const ATLAS_ROWS = Math.ceil((ATLAS_TYPES.length + ATLAS_ICONS.length) / ATLAS_COLS);
function atlasCell(node: GraphNode): number {
  const icon = iconKeyOf(node);
  if (icon) return ATLAS_TYPES.length + ATLAS_ICONS.indexOf(icon);
  const i = ATLAS_TYPES.indexOf(node.type);
  return i >= 0 ? i : ATLAS_TYPES.indexOf('NOTE');
}
const iconAtlas = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128 * ATLAS_COLS;
  canvas.height = 128 * ATLAS_ROWS;
  const ctx = canvas.getContext('2d')!;
  ATLAS_TYPES.forEach((type, i) => {
    ctx.save();
    ctx.translate((i % ATLAS_COLS) * 128, Math.floor(i / ATLAS_COLS) * 128);
    drawIcon(ctx, type);
    ctx.restore();
  });
  ATLAS_ICONS.forEach((key, j) => {
    const i = ATLAS_TYPES.length + j;
    ctx.save();
    ctx.translate((i % ATLAS_COLS) * 128, Math.floor(i / ATLAS_COLS) * 128);
    drawPathIcon(ctx, key);
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
})();
/** UV offset of a cell (texture flipY: v grows upward, rows are counted from the top). */
function atlasOffset(node: GraphNode, out: Float32Array, at: number): void {
  const cell = atlasCell(node);
  out[at] = (cell % ATLAS_COLS) / ATLAS_COLS;
  out[at + 1] = 1 - (Math.floor(cell / ATLAS_COLS) + 1) / ATLAS_ROWS;
}
function addAtlasUv(shader: { vertexShader: string }): void {
  const scale = `vec2(${(1 / ATLAS_COLS).toFixed(4)}, ${(1 / ATLAS_ROWS).toFixed(4)})`;
  shader.vertexShader =
    'attribute vec2 aAtlas;\n' +
    shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_MAP
        vMapUv = vMapUv * ${scale} + aAtlas;
      #endif
      #ifdef USE_EMISSIVEMAP
        vEmissiveMapUv = vEmissiveMapUv * ${scale} + aAtlas;
      #endif`,
    );
}

function GraphScene({ nodes, scene }: { nodes: GraphNode[]; scene: SceneEdge[] }) {
  const linkSourceId = useGraphStore((s) => s.linkSourceId);
  const linkPick = useGraphStore((s) => s.linkPick);
  const edgeLayerRef = useRef<EdgeLayerHandle>(null);
  const cardActionsRef = useRef<CardActionsHandle>(null);
  const targets = useGraphStore((s) => s.targets);
  const selectedId = useGraphStore((s) => s.selectedId);
  const labelPlacement = useGraphStore((s) => s.labelPlacement);
  const edgeAnchor = useGraphStore((s) => s.edgeAnchor);
  const showEdges = useGraphStore((s) => s.showEdges);
  /** Per-node edge end (local space): just above/below the name, filled with the labels. */
  const anchorRef = useRef<Float32Array>(new Float32Array(0));
  const selectNode = useGraphStore((s) => s.selectNode);
  const positionsRef = useRef<Float32Array>(new Float32Array(0));
  const labelRefs = useRef<(THREE.Group | null)[]>([]);
  /** Every card face in one mesh (icon atlas): sortable back-to-front, law F3. */
  const faceMeshRef = useRef<THREE.InstancedMesh>(null!);
  /** Per-frame draw order: slot -> node index, far to near. Also maps pointer instanceId to node. */
  const faceOrderRef = useRef<number[]>([]);
  const depthRef = useRef<Float32Array>(new Float32Array(0));
  /** Each node's final card matrix this frame (16 floats per node). */
  const nodeMatrixRef = useRef<Float32Array>(new Float32Array(0));
  const glassMeshRef = useRef<THREE.InstancedMesh>(null!);
  const backBorderMeshRef = useRef<THREE.InstancedMesh>(null!);
  const hoverLightRef = useRef<THREE.PointLight>(null!);
  const hoveredRef = useRef(-1);
  const hoverAnimRef = useRef<Float32Array>(new Float32Array(0));
  /** Extra depth each card currently recedes by, so the selected one stays in front (eased). */
  const recedeRef = useRef<Float32Array>(new Float32Array(0));
  /** The singularity's body: shrinks away while it would stand in front of the selected node. */
  const holeBodyRef = useRef<THREE.Group>(null);
  /** After a deselection: the orbit centre glides back to the cloud's centre (local point), then null. */
  const releaseRef = useRef<THREE.Vector3 | null>(null);
  const tiltRef = useRef({ x: 0, y: 0 });
  const tiltSmoothRef = useRef({ x: 0, y: 0 });
  /** Final per-frame card centre (incl. hover lift) and scale, so labels follow the card. */
  const cardPosRef = useRef<Float32Array>(new Float32Array(0));
  const cardScaleRef = useRef<Float32Array>(new Float32Array(0));
  const gl = useThree((s) => s.gl);
  const envMap = useMemo(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const tex = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    return tex;
  }, [gl]);
  useEffect(() => () => envMap.dispose(), [envMap]);
  /**
   * The single owner of gestures over the scene (ui/scene/gestureArbiter.ts): click vs card drag
   * vs camera gesture, for mouse, pen and touch. The card handlers, the camera policy and the
   * cursor all read it; none of them keeps its own copy of "what is going on".
   */
  const arbiter = useMemo(() => new GestureArbiter(), []);
  /** The card held by the current press (index into `nodes`), or -1. */
  const pressIndexRef = useRef(-1);
  /** Set when a real drag just ended: swallows the click that follows its pointerup. */
  const suppressClickRef = useRef(false);
  /** Pointer over a card / camera being dragged: the other inputs of the cursor. */
  const cursorFlags = useRef({ hover: false, cameraDrag: false });
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as {
    enabled: boolean;
    target: THREE.Vector3;
    minDistance: number;
    maxDistance: number;
    enablePan: boolean;
    minAzimuthAngle: number;
    maxAzimuthAngle: number;
    minPolarAngle: number;
    maxPolarAngle: number;
    update(): void;
    addEventListener(type: string, fn: () => void): void;
    removeEventListener(type: string, fn: () => void): void;
  } | null;
  const releaseDraggedNode = useGraphStore((s) => s.releaseDraggedNode);
  const layout = useGraphStore((s) => s.layout);
  const focusRequest = useGraphStore((s) => s.focusRequest);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const enterSpace = useGraphStore((s) => s.enterSpace);
  /**
   * The whole cloud (cards, edges, labels, hover light). Focusing moves and turns this group;
   * the camera never moves. Node positions inside it stay in layout space, so strategies,
   * dragging and persistence are unaware of the focus.
   */
  const cloudRef = useRef<THREE.Group>(null!);
  const focusGoal = useMemo<FocusTransform>(
    () => ({
      position: new THREE.Vector3(),
      rotation: new THREE.Quaternion(),
      focusPoint: new THREE.Vector3(),
      pivot: new THREE.Vector3(),
    }),
    [],
  );
  const handledFocusRef = useRef(0);
  /** Near-guard callbacks: created once (never inside useFrame), read the latest refs. */
  const scalesRef = useRef<number[]>([]);
  const guardCentreAt = useMemo(
    () => (i: number, out: THREE.Vector3) => {
      const p = positionsRef.current;
      out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      const c = cloudRef.current;
      if (c) out.applyQuaternion(c.quaternion).add(c.position);
    },
    [],
  );
  // half the card diagonal (chip ~0.94 wide) times its priority scale
  const guardRadiusAt = useMemo(() => (i: number) => 0.7 * (scalesRef.current[i] ?? 1.15), []);
  const reducedMotion = useMemo(prefersReducedMotion, []);
  /**
   * Backdrop of the space shown (ROADMAP U.11): optional, the home screen follows the user's
   * preference and a space may choose its own (resolveBackdrop). 3D cloud only.
   */
  const homeBackdrop = useGraphStore((s) => s.homeBackdrop);
  const motion = useGraphStore((s) => s.motion);
  const currentSpace = useGraphStore((s) => s.nodes.find((n) => n.id === s.currentSpaceId));
  const home =
    layout === LayoutKind.CLOUD_3D && resolveBackdrop(currentSpace, homeBackdrop) === 'singularity';
  // the layout's centre (the 3D cloud is a sphere around the origin), not the nodes' centroid:
  // in a space with a single node the centroid IS that node, and the singularity swallowed it
  const homeCentre = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  // a small space gets a small singularity (the camera frames few nodes from close by)
  const homeScale = Math.min(1, Math.max(0.35, Math.cbrt(Math.max(nodes.length, 1)) / 2.4));
  /** Seconds left of the slow "emerge from the singularity" glide (home only). */
  const emergeRef = useRef(0);

  // a new layout, space or node count re-frames the camera (CameraRig): the cloud drops its focus.
  // 3D cloud: the orbit/zoom never takes the camera inside the cloud's bounding sphere.
  useEffect(() => {
    focusGoal.position.set(0, 0, 0);
    focusGoal.rotation.identity();
    cloudRef.current?.position.set(0, 0, 0);
    cloudRef.current?.quaternion.identity();
    // (distance limits: the camera policy, applied every frame)
  }, [layout, nodes.length, currentSpaceId, focusGoal]);

  // every selection (any caller of selectNode) brings that node in front of the camera
  useEffect(() => {
    if (focusRequest === handledFocusRef.current) return;
    handledFocusRef.current = focusRequest;
    const { focusId: id, targets: layoutTargets } = useGraphStore.getState();
    const target = id ? layoutTargets.get(id) : undefined;
    const cloud = cloudRef.current;
    if (!target || !cloud || layoutTargets.size === 0) return;
    _focusNode.set(target.x, target.y, target.z);
    const points = [...layoutTargets.values()];
    cloudBounds(points, _centroid);
    const rotate = layout === LayoutKind.CLOUD_3D;
    camera.getWorldDirection(_camDir);
    computeFocusTransform(
      {
        node: _focusNode,
        centroid: _centroid,
        currentPosition: cloud.position,
        currentRotation: cloud.quaternion,
        cameraPosition: camera.position,
        cameraDirection: _camDir,
        points,
        rotate,
      },
      focusGoal,
    );
    // the new pivot lies on the view axis (behind the node in 3D), so the camera does not jump;
    // the camera is never locked to the node: orbit, pan and zoom stay free
    // (limits: the camera policy; a selection then locks the orbit onto the node, frame loop)
    if (controls) {
      controls.target.copy(focusGoal.pivot);
      controls.update();
    }
    if (reducedMotion) {
      cloud.position.copy(focusGoal.position);
      cloud.quaternion.copy(focusGoal.rotation);
    }
  }, [focusRequest, camera, controls, layout, focusGoal, reducedMotion]);

  /**
   * The view angles from the selected node to the camera at the moment it was selected: while
   * locked the orbit may move only a little around them (camera policy), so the node never goes
   * behind others. The focus brings the node onto the view axis, so it is the camera's backward
   * direction, in OrbitControls' convention (azimuth around +Y from +Z, polar from +Y).
   */
  const lockAnglesRef = useRef<{ azimuth: number; polar: number } | null>(null);
  useEffect(() => {
    if (selectedId === null) {
      lockAnglesRef.current = null;
      return;
    }
    camera.getWorldDirection(_camDir);
    lockAnglesRef.current = {
      azimuth: Math.atan2(-_camDir.x, -_camDir.z),
      polar: Math.acos(Math.max(-1, Math.min(1, -_camDir.y))),
    };
  }, [selectedId, camera]);

  // deselected: the orbit turns around the space again, not around the node that was selected
  // (pan and distance limits come back through the camera policy on their own)
  useEffect(() => {
    if (selectedId !== null || !controls) return;
    const points = [...useGraphStore.getState().targets.values()];
    if (points.length) cloudBounds(points, _centroid);
    releaseRef.current = points.length ? _centroid.clone() : null;
  }, [selectedId, controls, layout]);

  /**
   * Ends a node drag and persists the position. Called from the card's pointerup AND from
   * window-level pointerup/pointercancel/blur: a touch drag that ends off the card, or a
   * gesture the browser cancels, never reaches the mesh handler — the drag stayed "active",
   * the controls stayed disabled and a later mouse fell into the stale drag (no hover, no
   * click, no drag). Latest closure kept in a ref for the window listeners.
   */
  const endDragRef = useRef<(commit: boolean) => void>(() => {});
  endDragRef.current = (commit) => {
    const index = pressIndexRef.current;
    const ended = arbiter.release();
    pressIndexRef.current = -1;
    syncInputRef.current(); // the camera is free again, the cursor follows
    if (!ended) return;
    // a drag is not a click: the card must not open on its release
    suppressClickRef.current = ended.moved;
    const node = nodes[index];
    // a plain click never moved the card: nothing to pin or persist
    if (!commit || !ended.moved || !node) return;
    const pos = positionsRef.current;
    void releaseDraggedNode(node.id, {
      x: pos[index * 3],
      y: pos[index * 3 + 1],
      z: pos[index * 3 + 2],
    });
  };

  /**
   * Fingers on the screen right now (window capture: counted before any scene handler). A second
   * finger means a camera gesture (pinch / two-finger pan), never a card drag: a pinch with one
   * finger on a card used to start dragging that card and switch the camera controls off, so the
   * pinch did nothing (worst while a card is selected: it sits right in the middle).
   */
  useEffect(() => {
    const down = (e: PointerEvent) => {
      // a second finger takes over: the card press of the first is cancelled, the camera gets it
      if (arbiter.pointerDown(e.pointerId, asPointerKind(e.pointerType), e.isPrimary) === 'cancelPress') {
        pressIndexRef.current = -1;
        syncInputRef.current();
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
  }, [arbiter]);

  useEffect(() => {
    const onUp = (e: PointerEvent) => {
      if (arbiter.pressing && e.pointerId === arbiter.pressId) endDragRef.current(true);
    };
    const onCancel = onUp;
    const onBlur = () => {
      if (arbiter.pressing) endDragRef.current(true);
      arbiter.reset(); // no finger or press survives the window losing focus
      syncInputRef.current();
    };
    const onHidden = () => {
      if (document.hidden) onBlur();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [arbiter]);

  const applyCursor = () => {
    const f = cursorFlags.current;
    const next = cursorFor({
      hoverCard: f.hover,
      // a mouse/pen press on a card grabs it; a finger has no cursor
      cardHeld: arbiter.cameraHeld,
      cameraDragging: f.cameraDrag,
    });
    if (document.body.style.cursor !== next) document.body.style.cursor = next;
  };

  useEffect(() => {
    if (!controls) return;
    const onStart = () => {
      cursorFlags.current.cameraDrag = true;
      syncInputRef.current();
    };
    const onEnd = () => {
      cursorFlags.current.cameraDrag = false;
      syncInputRef.current();
    };
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
    };
  }, [controls]);

  /**
   * Hover never outlives what it was about. Following the Trail (or anything that changes the
   * cards shown) rebuilds the card mesh, and a hovered card that disappears never sends its
   * "pointer out": the cursor stayed a hand and a card of the new space looked hovered. The
   * same when the pointer leaves the canvas for an overlay (the Trail menu, the options).
   */
  const clearHover = () => {
    hoveredRef.current = -1;
    tiltRef.current.x = 0;
    tiltRef.current.y = 0;
    cursorFlags.current.hover = false;
    applyCursor();
  };
  const clearHoverRef = useRef(clearHover);
  clearHoverRef.current = clearHover;
  useEffect(() => {
    clearHoverRef.current();
  }, [nodes]);
  const gl3 = useThree((s) => s.gl);
  useEffect(() => {
    const el = gl3.domElement;
    const onLeave = () => clearHoverRef.current();
    el.addEventListener('pointerleave', onLeave);
    return () => el.removeEventListener('pointerleave', onLeave);
  }, [gl3]);

  /** Per-node atlas cell (UV offset) and type tint, computed when nodes change, read every frame. */
  const nodeAtlas = useMemo(() => {
    const arr = new Float32Array(nodes.length * 2);
    nodes.forEach((n, i) => atlasOffset(n, arr, i * 2));
    return arr;
  }, [nodes]);
  const nodeTint = useMemo(() => {
    const arr = new Float32Array(nodes.length * 3);
    const c = new THREE.Color();
    nodes.forEach((n, i) => typeColor(n.type, c).toArray(arr, i * 3));
    return arr;
  }, [nodes]);
  /** Face geometry carries the per-instance atlas offset; rebuilt only when the count changes. */
  const faceGeometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(nodes.length, 1) * 2), 2);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAtlas', attr);
    return geo;
  }, [nodes.length]);
  useEffect(() => () => faceGeometry.dispose(), [faceGeometry]);
  /** Far-to-near comparator, created once (sorting must not allocate per frame). */
  const farFirst = useMemo(() => (a: number, b: number) => depthRef.current[b] - depthRef.current[a], []);
  /** Pointer events on the face mesh report a draw slot: map it back to the node. */
  const slotNode = (instanceId: number | undefined) =>
    instanceId === undefined ? undefined : faceOrderRef.current[instanceId];

  const scales = useMemo(() => nodes.map((n) => priorityScale(n)), [nodes]);
  useEffect(() => {
    scalesRef.current = scales;
  }, [scales]);

  const priorities = useMemo(() => nodes.map((n) => priorityOf(n)), [nodes]);

  /** Focus highlight: names away from the selected node and its neighbours recede. */
  const selectedEdgeKey = useGraphStore((s) => s.selectedEdgeKey);
  const focused = useMemo(() => {
    // a clicked line: its two nodes are the lit group
    const edge = selectedEdgeKey ? scene.find((e) => e.key === selectedEdgeKey) : undefined;
    if (edge) return { id: null, neighbours: new Set([edge.sourceId, edge.targetId]) };
    if (!selectedId) return null;
    return { id: selectedId, neighbours: neighboursOf(selectedId, scene) };
  }, [selectedId, selectedEdgeKey, scene]);

  const selectedIndex = useMemo(() => nodes.findIndex((n) => n.id === selectedId), [nodes, selectedId]);

  /** Radius of the laid-out cloud: the camera policy keeps an orbiting camera outside it. */
  const cloudRadius = useMemo(
    () => (targets.size ? cloudBounds([...targets.values()], new THREE.Vector3()) : 0),
    [targets],
  );
  /**
   * The ONE place that sets the camera controls (enabled, pan, distance limits) and the cursor,
   * from the current state: called every frame and right after each gesture decision.
   */
  const syncInputRef = useRef(() => {});
  syncInputRef.current = () => {
    if (controls) {
      applyCameraPolicy(
        controls,
        cameraPolicy({
          orbit3d: layout === LayoutKind.CLOUD_3D,
          cloudRadius,
          selected: selectedIndex >= 0,
          cardHeld: arbiter.cameraHeld,
          lockAngles: lockAnglesRef.current,
        }),
      );
    }
    applyCursor();
  };

  // per-instance type tint of the back border (node order): computed when nodes change, never in
  // useFrame. The glass is re-tinted per frame because it is drawn in depth order (see useFrame).
  useEffect(() => {
    const mesh = backBorderMeshRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    nodes.forEach((n, i) => mesh.setColorAt(i, typeColor(n.type, c)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [nodes]);

  useEffect(() => {
    if (positionsRef.current.length !== nodes.length * 3) {
      const arr = new Float32Array(nodes.length * 3);
      nodes.forEach((n, i) => {
        const t = targets.get(n.id);
        arr[i * 3] = t?.x ?? 0;
        arr[i * 3 + 1] = t?.y ?? 0;
        arr[i * 3 + 2] = t?.z ?? 0;
      });
      positionsRef.current = arr;
    }
    if (hoverAnimRef.current.length !== nodes.length) {
      hoverAnimRef.current = new Float32Array(nodes.length);
    }
    if (recedeRef.current.length !== nodes.length) {
      recedeRef.current = new Float32Array(nodes.length);
    }
    if (cardScaleRef.current.length !== nodes.length) {
      cardPosRef.current = new Float32Array(nodes.length * 3);
      cardScaleRef.current = new Float32Array(nodes.length);
      depthRef.current = new Float32Array(nodes.length);
      anchorRef.current = new Float32Array(nodes.length * 3);
      nodeMatrixRef.current = new Float32Array(nodes.length * 16);
      faceOrderRef.current = nodes.map((_, i) => i);
    }
  }, [nodes, targets]);

  // entering home: every card starts at the singularity and emerges (skipped with reduced motion)
  useEffect(() => {
    if (!home || reducedMotion) return;
    const pos = positionsRef.current;
    if (pos.length !== nodes.length * 3) return;
    for (let i = 0; i < nodes.length; i++) homeCentre.toArray(pos, i * 3);
    emergeRef.current = 3;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when arriving home / count changes
  }, [home, nodes.length]);

  useFrame((state, delta) => {
    syncInputRef.current(); // camera policy + cursor, from the current state (cheap, idempotent)
    const pos = positionsRef.current;
    if (pos.length === 0) return;
    // arriving home, cards glide out of the singularity slowly; otherwise the usual pace
    if (emergeRef.current > 0) emergeRef.current = Math.max(0, emergeRef.current - delta);
    const k = 1 - Math.exp(-(emergeRef.current > 0 ? 1.4 : 5) * delta);

    // cloud glides toward the focus transform; everything below works in the cloud's local
    // (layout) space, so the camera is brought into it once per frame
    const cloud = cloudRef.current;
    if (cloud) {
      const kf = reducedMotion ? 1 : 1 - Math.exp(-FOCUS_FOLLOW * delta);
      cloud.position.lerp(focusGoal.position, kf);
      cloud.quaternion.slerp(focusGoal.rotation, kf);
    }
    // near guard, every frame and every layout (not only on focus): zoom, pan or orbit can
    // never bring a visible card closer than NEAR_CLEARANCE — the camera backs off instead.
    // Rest positions are used, so the small hover lift never makes the camera jitter.
    const push = nearGuardPushBack(state.camera, nodes.length, guardCentreAt, guardRadiusAt);
    if (push > 0) {
      state.camera.getWorldDirection(_camDir);
      state.camera.position.addScaledVector(_camDir, -push);
      state.camera.updateMatrixWorld();
    }
    // the selected node is locked at the centre: the orbit target glides onto it and stays there
    const locked = selectedIndex >= 0 && selectedIndex < nodes.length && cloud && controls;
    if (locked) {
      cloud.updateMatrixWorld();
      _lockAt.set(pos[selectedIndex * 3], pos[selectedIndex * 3 + 1], pos[selectedIndex * 3 + 2]);
      cloud.localToWorld(_lockAt);
      controls.target.lerp(_lockAt, reducedMotion ? 1 : 1 - Math.exp(-FOCUS_FOLLOW * delta));
    }
    // released (nothing selected any more): the orbit centre glides back to the cloud's centre
    const release = releaseRef.current;
    if (!locked && release && cloud && controls) {
      cloud.updateMatrixWorld();
      cloud.localToWorld(_releaseAt.copy(release));
      controls.target.lerp(_releaseAt, reducedMotion ? 1 : 1 - Math.exp(-FOCUS_FOLLOW * delta));
      if (controls.target.distanceToSquared(_releaseAt) < 1e-4) releaseRef.current = null;
    } else if (locked) {
      releaseRef.current = null;
    }
    if (cloud) {
      _invCloudQuat.copy(cloud.quaternion).invert();
      _camLocal.copy(state.camera.position).sub(cloud.position).applyQuaternion(_invCloudQuat);
    } else {
      _invCloudQuat.identity();
      _camLocal.copy(state.camera.position);
    }

    for (let i = 0; i < nodes.length; i++) {
      if (i === pressIndexRef.current && arbiter.pressing) continue;
      const t = targets.get(nodes[i].id);
      if (!t) continue;
      _position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      _target.set(t.x, t.y, t.z);
      _position.lerp(_target, k);
      pos[i * 3] = _position.x;
      pos[i * 3 + 1] = _position.y;
      pos[i * 3 + 2] = _position.z;
    }

    // facing the camera from inside a turned cloud: undo the cloud's rotation first
    _camQuat.copy(_invCloudQuat).multiply(state.camera.quaternion);
    // pointer offset on the hovered card (-1..1), eased so the tilt flows instead of jumping
    const tilt = tiltSmoothRef.current;
    const kt = 1 - Math.exp(-TILT_FOLLOW * delta);
    tilt.x += (tiltRef.current.x - tilt.x) * kt;
    tilt.y += (tiltRef.current.y - tilt.y) * kt;
    const tiltR = Math.hypot(tilt.x, tilt.y);
    // radial cap: a corner tilts as much as an edge, never more
    const tiltAngle = TILT_MAX * Math.min(1, tiltR);
    if (tiltR > 1e-4) _tiltAxis.set(-tilt.y / tiltR, tilt.x / tiltR, 0);
    else _tiltAxis.set(1, 0, 0);
    const hoverAnim = hoverAnimRef.current;
    const kh = 1 - Math.exp(-10 * delta);
    const khIn = 1 - Math.exp(-12 * delta);
    const khOut = 1 - Math.exp(-3 * delta);
    // camera forward in cloud space: depth of each card for the far-to-near sort
    _fwdLocal.set(0, 0, -1).applyQuaternion(_camQuat);
    const depth = depthRef.current;
    const nodeMatrix = nodeMatrixRef.current;
    const ready = depth.length === nodes.length && nodeMatrix.length === nodes.length * 16;
    // the selected card's depth along the view: nothing may stand in front of it
    const recede = recedeRef.current;
    const sel = selectedIndex;
    const selDepth =
      sel >= 0 && sel < nodes.length
        ? _ray.set(pos[sel * 3], pos[sel * 3 + 1], pos[sel * 3 + 2]).sub(_camLocal).dot(_fwdLocal)
        : Infinity;
    const kr = reducedMotion ? 1 : 1 - Math.exp(-RECEDE_FOLLOW * delta);
    // the singularity never stands in front of the selected node either: its body shrinks away
    const body = holeBodyRef.current;
    if (body) {
      const holeDepth = _holeAt.copy(homeCentre).sub(_camLocal).dot(_fwdLocal);
      const inFront = sel >= 0 && holeDepth < selDepth + FRONT_GAP + 2.5;
      const s = body.scale.x + ((inFront ? 0 : 1) - body.scale.x) * kr;
      body.scale.setScalar(s < 1e-3 ? 1e-3 : s);
    }
    for (let ni = 0; ni < nodes.length; ni++) {
      _position.set(pos[ni * 3], pos[ni * 3 + 1], pos[ni * 3 + 2]);
      if (ni < recede.length) {
        _ray.copy(_position).sub(_camLocal);
        const d = _ray.dot(_fwdLocal);
        const need = ni !== sel && d > 0.05 && d < selDepth + FRONT_GAP ? selDepth + FRONT_GAP - d : 0;
        recede[ni] += (need - recede[ni]) * kr;
        // slide back along its own line of sight: same place on screen, deeper
        if (recede[ni] > 1e-3 && d > 0.05) _position.copy(_camLocal).addScaledVector(_ray, (d + recede[ni]) / d);
      }
      let s = scales[ni] ?? 1.15;
      const hoverTarget = ni === hoveredRef.current ? 1 : 0;
      const khv = hoverTarget > hoverAnim[ni] ? khIn : khOut;
      hoverAnim[ni] += (hoverTarget - hoverAnim[ni]) * khv;
      // eased by hover progress so the growth is smooth, not a jump
      s *= 1 + (HOVER_SCALE - 1) * hoverAnim[ni];
      if (nodes[ni].id === selectedId) s *= SELECTED_SCALE;
      _iconScale.set(s, s, 1);
      // hover only: single-axis tilt + small lift toward the camera, both eased by hover progress
      const h = hoverAnim[ni];
      _tiltQuat.copy(_camQuat);
      if (h > 1e-3) {
        _localTilt.setFromAxisAngle(_tiltAxis, tiltAngle * h);
        _tiltQuat.multiply(_localTilt);
        _delta.copy(_camLocal).sub(_position).normalize();
        _position.addScaledVector(_delta, HOVER_LIFT * h);
      }
      _matrix.compose(_position, _tiltQuat, _iconScale);
      if (ni < cardScaleRef.current.length) {
        cardPosRef.current[ni * 3] = _position.x;
        cardPosRef.current[ni * 3 + 1] = _position.y;
        cardPosRef.current[ni * 3 + 2] = _position.z;
        cardScaleRef.current[ni] = s;
      }
      if (ready) {
        _matrix.toArray(nodeMatrix, ni * 16);
        depth[ni] = _delta.copy(_position).sub(_camLocal).dot(_fwdLocal);
      }
      // back border keeps node order (colours set when nodes change)
      backBorderMeshRef.current?.setMatrixAt(ni, _matrix);
    }
    if (backBorderMeshRef.current) backBorderMeshRef.current.instanceMatrix.needsUpdate = true;

    // Depth-correct composition (spec visual-language, laws F1–F3):
    //  - faces far -> near, so a translucent face always veils what is really behind it;
    //  - glass near -> far: its side walls write depth, so a nearer card's walls hide whatever
    //    of a farther card lies behind them (more glass, more opacity), whatever the type.
    const order = faceOrderRef.current;
    const face = faceMeshRef.current;
    const glass = glassMeshRef.current;
    if (ready && order.length === nodes.length) {
      order.sort(farFirst);
      const atlasAttr = face?.geometry.getAttribute('aAtlas') as THREE.InstancedBufferAttribute | undefined;
      for (let slot = 0; slot < order.length; slot++) {
        const ni = order[slot];
        if (face) {
          _matrix.fromArray(nodeMatrix, ni * 16);
          face.setMatrixAt(slot, _matrix);
          atlasAttr?.setXY(slot, nodeAtlas[ni * 2], nodeAtlas[ni * 2 + 1]);
        }
        if (glass) {
          const gi = order[order.length - 1 - slot];
          _matrix.fromArray(nodeMatrix, gi * 16);
          glass.setMatrixAt(slot, _matrix);
          glass.setColorAt(slot, _tint.fromArray(nodeTint, gi * 3));
        }
      }
      if (face) {
        face.instanceMatrix.needsUpdate = true;
        if (atlasAttr) atlasAttr.needsUpdate = true;
        // InstancedMesh.raycast culls with a boundingSphere computed ONCE, lazily, on the first
        // raycast. If that happened mid-animation (e.g. an early touch), cards that later moved
        // outside it could never be hovered/clicked again. Drop it so the next raycast recomputes
        // it from the current matrices (cost only when a pointer actually raycasts).
        face.boundingSphere = null;
      }
      if (glass) {
        glass.instanceMatrix.needsUpdate = true;
        if (glass.instanceColor) glass.instanceColor.needsUpdate = true;
      }
    }

    // reflexo de luz: point light posicionada entre o nó hovered e a câmera,
    // intensidade acompanha o progresso do hover
    const light = hoverLightRef.current;
    if (light) {
      const hi = hoveredRef.current;
      let targetI = 0;
      if (hi >= 0) {
        _position.set(pos[hi * 3], pos[hi * 3 + 1], pos[hi * 3 + 2]);
        _delta.copy(_camLocal).sub(_position).normalize();
        _right.setFromMatrixColumn(state.camera.matrixWorld, 0).applyQuaternion(_invCloudQuat);
        _up.setFromMatrixColumn(state.camera.matrixWorld, 1).applyQuaternion(_invCloudQuat);
        // the highlight slides opposite to the pointer, like a light fixed above a tilting glass
        light.position
          .copy(_position)
          .addScaledVector(_delta, 2.6)
          .addScaledVector(_right, -tilt.x * SHEEN_TRAVEL)
          .addScaledVector(_up, 0.7 - tilt.y * SHEEN_TRAVEL);
        targetI = HOVER_LIGHT * (hoverAnim[hi] ?? 0);
      }
      light.intensity += (targetI - light.intensity) * kh;
    }

    // labels: offset along the camera's up vector so "above/below" hold while orbiting
    _up.setFromMatrixColumn(state.camera.matrixWorld, 1).applyQuaternion(_invCloudQuat);
    const cardPos = cardPosRef.current;
    const cardScale = cardScaleRef.current;
    const anchors = anchorRef.current;
    for (let i = 0; i < nodes.length; i++) {
      const group = labelRefs.current[i];
      if (!group || i >= cardScale.length) continue;
      // the selected card's name goes BELOW it: the options own the upper semicircle
      const up = labelUpOffset(i === selectedIndex ? 'below' : labelPlacement, (CHIP_W / 2) * cardScale[i]);
      group.position
        .set(cardPos[i * 3], cardPos[i * 3 + 1], cardPos[i * 3 + 2])
        .addScaledVector(_up, up);
      // edge end of this node: just above or below its name (REQUISITOS-2026-12-12 #5)
      if (anchors.length === nodes.length * 3) {
        _delta
          .set(cardPos[i * 3], cardPos[i * 3 + 1], cardPos[i * 3 + 2])
          .addScaledVector(_up, edgeAnchorOffset(labelPlacement, (CHIP_W / 2) * cardScale[i], edgeAnchor));
        _delta.toArray(anchors, i * 3);
      }
    }

    // edges, their labels and the Trail follow the anchors of this very frame
    const edgeLayer = edgeLayerRef.current;
    if (edgeLayer) {
      const si = selectedIndex;
      let trailAt: THREE.Vector3 | null = null;
      if (si >= 0 && si < cardScale.length) {
        // under the card, and under its name when names sit below
        // under the card AND under its name (the selected card's name always sits below it)
        const below = (CHIP_W / 2) * cardScale[si] + 0.28 + 0.42;
        trailAt = _trailPos.set(cardPos[si * 3], cardPos[si * 3 + 1], cardPos[si * 3 + 2]).addScaledVector(_up, -below);
      }
      edgeLayer.update(anchors, trailAt, state.clock.elapsedTime);
    }
    // options around the selected card follow it (and its size on screen)
    const si = selectedIndex;
    if (si >= 0 && si < cardScale.length) {
      _actionsAt.set(cardPos[si * 3], cardPos[si * 3 + 1], cardPos[si * 3 + 2]);
      cardActionsRef.current?.update(_actionsAt, (CHIP_W / 2) * cardScale[si]);
    }
  });

  return (
    <group ref={cloudRef}>
      <pointLight ref={hoverLightRef} intensity={0} distance={10} decay={1.1} />
      {home && nodes.length > 0 && (
        <BlackHole centre={homeCentre} scale={homeScale} animate={!reducedMotion && motion} bodyRef={holeBodyRef} />
      )}
      {/* glass cards, not pickable except the face. Draw order (spec visual-language F1–F3):
          glass (near -> far, side walls write depth) -> back border -> faces (far -> near). */}
      <instancedMesh
        key={`border-${nodes.length}`}
        ref={backBorderMeshRef}
        args={[backBorderGeometry, undefined, nodes.length]}
        raycast={() => null}
        frustumCulled={false}
        renderOrder={2}
      >
        {/* after the glass walls: a farther card's back border is hidden behind a nearer card's
            walls; polygonOffset wins the tie with the card's OWN wall rim, which ends on it */}
        <meshBasicMaterial
          map={backBorderTexture}
          transparent
          opacity={0.7}
          depthWrite={false}
          toneMapped={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-4}
        />
      </instancedMesh>
      <instancedMesh
        key={`glass-${nodes.length}`}
        ref={glassMeshRef}
        args={[glassGeometry, undefined, nodes.length]}
        raycast={() => null}
        frustumCulled={false}
        renderOrder={1}
      >
        {/* glass: almost no diffuse (dark base x type tint), light comes from reflections.
            ExtrudeGeometry groups: 0 = flat caps (faint, keeps the icon dark), 1 = sides + rounded rim */}
        <meshPhysicalMaterial
          attach="material-0"
          color="#3a4660"
          transparent
          opacity={0.12}
          roughness={0.06}
          metalness={0}
          envMap={envMap}
          envMapIntensity={GLASS_CAP_ENV}
          depthWrite={false}
        />
        {/* rim: additive, near-black base — it ADDS its reflections, so the edge reads as clear
            glass. It WRITES DEPTH (law F2: a wall is a long path through glass, so it hides what
            lies behind it; the parallel faces stay see-through). Front side only: drawing the
            inner walls too stacked two layers of light into a dense white band. */}
        <meshPhysicalMaterial
          attach="material-1"
          color="#0a0f1c"
          onBeforeCompile={addGlassFresnel}
          roughness={0.05}
          metalness={0}
          specularIntensity={0.35}
          clearcoat={0.15}
          clearcoatRoughness={0.04}
          envMap={envMap}
          envMapIntensity={GLASS_EDGE_ENV}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite
        />
      </instancedMesh>
      {/* all faces in one mesh, re-ordered far -> near every frame (instanceId = draw slot).
          Only with something to show: an InstancedMesh needs at least 1 instance, and an empty
          space would otherwise render a stray card at the origin (bug seen 2026-12-11). */}
      {nodes.length > 0 && (
        <instancedMesh
          key={`faces-${nodes.length}`}
          ref={faceMeshRef}
          args={[faceGeometry, undefined, nodes.length]}
          frustumCulled={false}
          renderOrder={3}
          onPointerOver={(e) => {
            e.stopPropagation();
            const ni = slotNode(e.instanceId);
            if (ni !== undefined) {
              hoveredRef.current = ni;
              cursorFlags.current.hover = true;
              applyCursor();
            }
          }}
          onPointerOut={() => {
            hoveredRef.current = -1;
            cursorFlags.current.hover = false;
            applyCursor();
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            const ni = slotNode(e.instanceId);
            if (ni === undefined) return;
            // a press that travelled (a camera drag ending on a card) is not a click
            if (e.delta > DRAG_THRESHOLD_PX[asPointerKind(e.nativeEvent instanceof PointerEvent ? e.nativeEvent.pointerType : 'mouse')]) return;
            // the selected card is already in focus: clicking it again changes nothing (no refocus)
            if (nodes[ni].id === selectedId && linkSourceId === null && !e.nativeEvent.shiftKey) return;
            // Shift+click links in the scene: first card = source, second = target (ARESTAS.md)
            if (e.nativeEvent.shiftKey || linkSourceId !== null) void linkPick(nodes[ni].id);
            else selectNode(nodes[ni].id);
          }}
          onDoubleClick={(e) => {
            // double click on a space steps into it (its panel has the same "Open space" button)
            e.stopPropagation();
            const ni = slotNode(e.instanceId);
            if (ni !== undefined && nodes[ni].type === 'SPACE') enterSpace(nodes[ni].id);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            const ni = slotNode(e.instanceId);
            if (ni === undefined) return;
            // the selected card is locked at the centre: a gesture that starts on it moves the camera
            // (limited freedom, camera policy), it never drags the card
            if (ni === selectedIndex) return;
            // a press left over by another pointer (e.g. an interrupted touch) never blocks a new one
            if (arbiter.pressing) endDragRef.current(true);
            // the arbiter decides: a second finger on a card is a camera gesture, not a card press
            if (!arbiter.pressCard(e.pointerId, asPointerKind(e.pointerType), e.nativeEvent.clientX, e.nativeEvent.clientY)) return;
            pressIndexRef.current = ni;
            (e.target as Element).setPointerCapture(e.pointerId);
            suppressClickRef.current = false;
            const pos = positionsRef.current;
            camera.getWorldDirection(_normal);
            // drag plane and grab offset live in world space (the ray's); positions are local
            _position.set(pos[ni * 3], pos[ni * 3 + 1], pos[ni * 3 + 2]);
            cloudRef.current?.localToWorld(_position);
            _plane.setFromNormalAndCoplanarPoint(_normal, _position);
            if (e.ray.intersectPlane(_plane, _hit)) {
              _grabOffset.copy(_position).sub(_hit);
            } else {
              _grabOffset.set(0, 0, 0);
            }
            // mouse/pen: the camera holds still from the press; touch: once the card really drags
            syncInputRef.current();
          }}
          onPointerMove={(e) => {
            const step = arbiter.moveCard(e.pointerId, e.nativeEvent.clientX, e.nativeEvent.clientY);
            if (step !== 'other') {
              e.stopPropagation();
              if (step === 'still') return; // still a click: the card stays put
              if (step === 'dragStart') syncInputRef.current(); // touch: now the camera holds still
              if (!e.ray.intersectPlane(_plane, _hit)) return;
              const ni = pressIndexRef.current;
              if (ni < 0) return;
              const pos = positionsRef.current;
              _hit.add(_grabOffset);
              cloudRef.current?.worldToLocal(_hit);
              pos[ni * 3] = _hit.x;
              pos[ni * 3 + 1] = _hit.y;
              pos[ni * 3 + 2] = _hit.z;
              return;
            }
            const ni = slotNode(e.instanceId);
            if (ni === undefined) return;
            const pos = positionsRef.current;
            _position.set(pos[ni * 3], pos[ni * 3 + 1], pos[ni * 3 + 2]);
            cloudRef.current?.localToWorld(_position);
            camera.getWorldDirection(_normal);
            _plane.setFromNormalAndCoplanarPoint(_normal, _position);
            if (!e.ray.intersectPlane(_plane, _hit)) return;
            _delta.copy(_hit).sub(_position);
            _right.setFromMatrixColumn(camera.matrixWorld, 0);
            _up.setFromMatrixColumn(camera.matrixWorld, 1);
            const half = 0.55 * (scales[ni] ?? 1.15);
            tiltRef.current.x = Math.max(-1, Math.min(1, _delta.dot(_right) / half));
            tiltRef.current.y = Math.max(-1, Math.min(1, _delta.dot(_up) / half));
          }}
          onPointerUp={(e) => {
            if ((e.target as Element).hasPointerCapture?.(e.pointerId)) {
              (e.target as Element).releasePointerCapture(e.pointerId);
            }
            // touch has no "pointer out": drop the hover so the card relaxes after the tap
            if (e.pointerType === 'touch') {
              hoveredRef.current = -1;
              cursorFlags.current.hover = false;
            }
            if (!arbiter.pressing || e.pointerId !== arbiter.pressId) return;
            e.stopPropagation();
            endDragRef.current(true);
          }}
        >
          <meshStandardMaterial
            onBeforeCompile={addAtlasUv}
            map={iconAtlas}
            emissiveMap={iconAtlas}
            emissive="#ffffff"
            emissiveIntensity={0.75}
            roughness={0.42}
            metalness={0.15}
            envMap={envMap}
            envMapIntensity={FACE_ENV}
            transparent
            alphaTest={0.05}
            depthWrite
          />
        </instancedMesh>
      )}
      <CardActions ref={cardActionsRef} node={selectedIndex >= 0 ? nodes[selectedIndex] : null} />
      <EdgeLayer
        ref={edgeLayerRef}
        nodes={nodes}
        scene={scene}
        selectedId={selectedId}
        visible={showEdges}
        animate={!reducedMotion && motion}
      />
      {nodes.map((n, i) => (
        <group
          key={n.id}
          ref={(el) => {
            labelRefs.current[i] = el;
          }}
        >
          <Billboard>
            <Text
              fontSize={0.24}
              color={
                n.id === linkSourceId
                  ? '#5eead4' // the start of a link being made in the scene
                  : n.id === selectedId
                    ? '#ffffff'
                    : focused && !focused.neighbours.has(n.id)
                      ? '#55617a' // focus highlight: names away from the selection recede
                      : (priorities[i] ?? 1) >= 4
                        ? '#fbbf24'
                        : '#c7d2e5'
              }
              outlineWidth={0.015}
              outlineColor="#0b1020"
              outlineOpacity={0.9}
              anchorY={labelAnchorY(n.id === selectedId ? 'below' : labelPlacement)}
              renderOrder={10}
            >
              {n.title}
              {/* always visible: drawn last and never hidden behind cards or glass */}
              <meshBasicMaterial depthTest={false} depthWrite={false} transparent toneMapped={false} />
            </Text>
          </Billboard>
        </group>
      ))}
    </group>
  );
}

/** Frames the camera on the layout's bounding box when the layout, space or node count changes. */
function CameraRig() {
  const layout = useGraphStore((s) => s.layout);
  const nodeCount = useGraphStore((s) => s.visibleNodes.length);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target: THREE.Vector3; update(): void } | null;

  useEffect(() => {
    const targets = useGraphStore.getState().targets;
    if (targets.size === 0) return;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cx = 0, cy = 0, cz = 0;
    targets.forEach((t) => {
      cx += t.x; cy += t.y; cz += t.z;
      minX = Math.min(minX, t.x); maxX = Math.max(maxX, t.x);
      minY = Math.min(minY, t.y); maxY = Math.max(maxY, t.y);
      minZ = Math.min(minZ, t.z); maxZ = Math.max(maxZ, t.z);
    });
    cx /= targets.size; cy /= targets.size; cz /= targets.size;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 2);
    const persp = camera as THREE.PerspectiveCamera;
    const fitDist = (span / 2 / Math.tan((persp.fov * Math.PI) / 360)) * 1.3 + 2.5;

    if (layout === LayoutKind.CLOUD_3D) {
      camera.position.set(cx, cy + fitDist * 0.35, cz + fitDist);
    } else if (layout === LayoutKind.DRAWER_PERSPECTIVE) {
      // stand in front of the drawer, slightly above, looking down the file line
      camera.position.set(cx, cy + fitDist * 0.3, maxZ + fitDist * 0.85);
    } else {
      camera.position.set(cx, cy, cz + fitDist);
    }
    camera.lookAt(cx, cy, cz);
    if (controls) {
      controls.target.set(cx, cy, cz);
      controls.update();
    }
  }, [layout, nodeCount, currentSpaceId, camera, controls]);

  return null;
}

export function GraphCanvas() {
  const nodes = useGraphStore((s) => s.visibleNodes);
  const allNodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const scene = useMemo(() => sceneEdges(allNodes, nodes, edges), [allNodes, nodes, edges]);
  const layout = useGraphStore((s) => s.layout);
  const selectNode = useGraphStore((s) => s.selectNode);
  const isOrbit = layout === LayoutKind.CLOUD_3D || layout === LayoutKind.DRAWER_PERSPECTIVE;
  const selectedId = useGraphStore((s) => s.selectedId);
  const motion = useGraphStore((s) => s.motion);
  // the "Move" button: the camera circles slowly around the 3D cloud, with or without a backdrop
  const orbitHome = layout === LayoutKind.CLOUD_3D && motion && selectedId === null && !prefersReducedMotion();
  return (
    <Canvas
      camera={{ position: [0, 4, 14], fov: 55 }}
      resize={{ debounce: 50 }}
      onPointerMissed={() => selectNode(null)}
    >
      <color attach="background" args={['#0b1020']} />
      {layout === LayoutKind.CLOUD_3D && <fog attach="fog" args={['#0b1020', 16, 42]} />}
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 10, 6]} intensity={1.1} />
      <pointLight position={[-8, -4, -6]} intensity={0.5} color="#4f8ef7" />
      {layout === LayoutKind.CLOUD_3D && (
        <Grid
          onUpdate={(o: THREE.Object3D) => o.layers.set(BACK_SPACE_LAYER)}
          position={[0, -4.5, 0]}
          infiniteGrid
          cellSize={1}
          sectionSize={5}
          cellColor="#16223a"
          sectionColor="#233457"
          fadeDistance={34}
          fadeStrength={2}
        />
      )}
      {isOrbit ? (
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} autoRotate={orbitHome} autoRotateSpeed={0.35} />
      ) : (
        <MapControls makeDefault enableDamping dampingFactor={0.08} screenSpacePanning />
      )}
      <CameraRig />
      <GraphScene nodes={nodes} scene={scene} />
      {/* the space bends around the cursor / touch point (ROADMAP U.13) */}
      <SpaceLens enabled={!prefersReducedMotion()} />
      {/* the floating details panel leaves the left part free: the view glides there */}
      <PanelViewOffset />
    </Canvas>
  );
}
