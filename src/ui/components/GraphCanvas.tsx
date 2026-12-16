import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, MapControls, OrbitControls } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { resolveBackdrop } from '../../domain/model/Backdrop';
import { neighboursOf, SceneEdge, sceneEdges } from '../../domain/model/EdgeView';
import { GraphNode } from '../../domain/model/GraphNode';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { prefersReducedMotion } from '../reducedMotion';
import { BACK_SPACE_LAYER } from '../spaceLens';
import { useGraphStore } from '../store/graphStore';
import { CameraRig } from '../scene/CameraRig';
import { CardLabels } from '../scene/CardLabels';
import { OrbitGuides } from '../scene/OrbitGuides';
import { CardMeshes, CardMeshRefs, useCardPaint } from '../scene/CardMeshes';
import { roomEnvironmentFor } from '../scene/cardGlass';
import { cardScaleFor, chipHalf, follow, MOTION, SELECTION } from '../scene/cardStyle';
import { glideCards, hoverCards, poseCards, recedeCards, selectedDepth, shrinkSingularity } from '../scene/frame/cardMotion';
import { writeDrawOrder } from '../scene/frame/drawOrder';
import { CardFrame, CloudView, PointerTilt } from '../scene/frame/frameState';
import { placeLabels, steerHoverLight, trailPoint } from '../scene/frame/overlays';
import { glideCloud, guardNear, lockCentreArrived, makeNearGuard, steerOrbitCentre } from '../scene/frame/viewMotion';
import { GestureArbiter } from '../scene/gestureArbiter';
import { SceneCursor } from '../scene/sceneCursor';
import { useCardInput } from '../scene/useCardInput';
import { SceneControls, useSceneView } from '../scene/useSceneView';
import { BlackHole } from './BlackHole';
import { SolarSystem } from './SolarSystem';
import { CardActions, CardActionsHandle } from './CardActions';
import { EdgeLayer, EdgeLayerHandle } from './EdgeLayer';
import { PanelViewOffset } from './PanelViewOffset';
import { SpaceLens } from './SpaceLens';

// where the Trail menu and the options sit this frame (reused, never allocated per frame)
const _trailAt = new THREE.Vector3();
const _actionsAt = new THREE.Vector3();

/**
 * The cards of the space being shown, in 3D. This component only COMPOSES; each concern lives
 * in its own module (ui/scene/):
 *  - cardStyle      every tuning number, named;
 *  - iconAtlas,     what a card looks like (icons as data, glass geometry and shaders), and its
 *    cardGlass,     materials: built once per renderer, so the shaders compile once at start-up
 *    cardMaterials
 *  - frame/*        what happens every frame, as plain steps over one CardFrame (no allocation);
 *  - useSceneView   focus, the lock on the selected node, the camera policy;
 *  - useCardInput   hover, click, drag (the gesture arbiter decides, for mouse, pen and touch);
 *  - CardMeshes,    the meshes and the names.
 *    CardLabels
 */
function GraphScene({ nodes, scene }: { nodes: GraphNode[]; scene: SceneEdge[] }) {
  const targets = useGraphStore((s) => s.targets);
  const selectedId = useGraphStore((s) => s.selectedId);
  const selectedEdgeKey = useGraphStore((s) => s.selectedEdgeKey);
  const linkSourceId = useGraphStore((s) => s.linkSourceId);
  const labelPlacement = useGraphStore((s) => s.labelPlacement);
  const edgeAnchor = useGraphStore((s) => s.edgeAnchor);
  const showEdges = useGraphStore((s) => s.showEdges);
  const layout = useGraphStore((s) => s.layout);
  const currentSpaceId = useGraphStore((s) => s.currentSpaceId);
  const homeBackdrop = useGraphStore((s) => s.homeBackdrop);
  const cloudArrangement = useGraphStore((s) => s.cloudArrangement);
  const motion = useGraphStore((s) => s.motion);
  const currentSpace = useGraphStore((s) => s.nodes.find((n) => n.id === s.currentSpaceId));
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as SceneControls | null;
  const envMap = roomEnvironmentFor(gl);
  const reducedMotion = useMemo(prefersReducedMotion, []);

  // the state the frame loop works on: created once, mutated in place (ui/scene/frame/frameState)
  const frame = useMemo(() => new CardFrame(), []);
  const view = useMemo(() => new CloudView(), []);
  const tilt = useMemo(() => new PointerTilt(), []);
  const arbiter = useMemo(() => new GestureArbiter(), []);
  const cursor = useMemo(() => new SceneCursor(arbiter), [arbiter]);

  // scene objects the frame loop moves
  /** The whole cloud: focusing moves and turns this group, never the camera. */
  const cloudRef = useRef<THREE.Group>(null);
  const faceRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const backBorderRef = useRef<THREE.InstancedMesh>(null);
  const meshes = useMemo<CardMeshRefs>(() => ({ face: faceRef, glass: glassRef, backBorder: backBorderRef }), []);
  const labelGroups = useRef<(THREE.Group | null)[]>([]);
  const hoverLightRef = useRef<THREE.PointLight>(null);
  const holeBodyRef = useRef<THREE.Group>(null);
  const edgeLayerRef = useRef<EdgeLayerHandle>(null);
  const cardActionsRef = useRef<CardActionsHandle>(null);
  const guard = useMemo(() => makeNearGuard(frame, () => cloudRef.current), [frame]);

  const selectedIndex = useMemo(() => nodes.findIndex((n) => n.id === selectedId), [nodes, selectedId]);
  /** The lit group: the selected node and its neighbours, or a clicked line's two ends. */
  const litGroup = useMemo<ReadonlySet<string> | null>(() => {
    const edge = selectedEdgeKey ? scene.find((e) => e.key === selectedEdgeKey) : undefined;
    if (edge) return new Set([edge.sourceId, edge.targetId]);
    return selectedId ? neighboursOf(selectedId, scene) : null;
  }, [selectedId, selectedEdgeKey, scene]);
  const paint = useCardPaint(nodes);

  const sceneView = useSceneView({
    camera,
    controls,
    cloudRef,
    layout,
    nodeCount: nodes.length,
    currentSpaceId,
    targets,
    selectedId,
    selectedIndex,
    arbiter,
    cursor,
    reducedMotion,
  });
  const input = useCardInput({
    nodes,
    frame,
    tilt,
    cloudRef,
    camera,
    canvas: gl.domElement,
    selectedId,
    selectedIndex,
    linkSourceId,
    arbiter,
    cursor,
    sync: sceneView.sync,
  });

  /** Backdrop of the space shown (ROADMAP U.11): the home preference, or the space's own. 3D only. */
  const backdrop = layout === LayoutKind.CLOUD_3D ? resolveBackdrop(currentSpace, homeBackdrop) : 'none';
  const home = backdrop === 'singularity';
  const orbits = layout === LayoutKind.CLOUD_3D && cloudArrangement === 'orbits';
  // the layout's centre (the 3D cloud is a sphere around the origin), not the nodes' centroid:
  // in a space with a single node the centroid IS that node, and the singularity swallowed it
  const homeCentre = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  // a small space gets a small singularity (the camera frames few nodes from close by)
  const homeScale = Math.min(1, Math.max(0.35, Math.cbrt(Math.max(nodes.length, 1)) / 2.4));

  useEffect(() => {
    frame.baseScales = nodes.map(cardScaleFor);
    frame.fit(nodes, targets);
  }, [frame, nodes, targets]);

  // entering home: every card starts at the singularity and emerges (skipped with reduced motion)
  useEffect(() => {
    if (!home || reducedMotion || frame.positions.length !== nodes.length * 3) return;
    for (let i = 0; i < nodes.length; i++) homeCentre.toArray(frame.positions, i * 3);
    frame.emerge = MOTION.emergeSeconds;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when arriving home / count changes
  }, [home, nodes.length]);

  useFrame((state, delta) => {
    sceneView.sync(); // camera policy + cursor, from the current state (cheap, idempotent)
    const count = nodes.length;
    if (frame.positions.length === 0) return;
    const cloud = cloudRef.current;

    // 1. the view: the cloud glides to its focus, the camera keeps clear of the cards, the orbit
    //    centre stays on the selected card (or glides back after a deselection)
    const kFocus = reducedMotion ? 1 : follow(MOTION.focusRate, delta);
    if (cloud) glideCloud(cloud, sceneView.goal, kFocus);
    guardNear(state.camera, count, guard);
    if (cloud && controls) {
      const lock = selectedIndex < count ? selectedIndex : -1;
      sceneView.release.current = steerOrbitCentre(controls, cloud, frame, lock, sceneView.release.current, kFocus);
      if (sceneView.lockSettling.current && lockCentreArrived(controls, cloud, frame, lock)) sceneView.lockSettling.current = false;
    }
    view.update(state.camera, cloud);

    // 2. the cards: glide to their places (slowly while emerging at home), nearer cards recede
    //    behind the selected one (and the singularity shrinks), hover eases, then the final pose
    if (frame.emerge > 0) frame.emerge = Math.max(0, frame.emerge - delta);
    glideCards(frame, nodes, targets, follow(frame.emerge > 0 ? MOTION.emergeRate : MOTION.glideRate, delta), input.heldIndex());
    tilt.step(delta);
    const kRecede = reducedMotion ? 1 : follow(SELECTION.recedeRate, delta);
    const selDepth = selectedDepth(frame, view, selectedIndex, count);
    recedeCards(frame, view, count, selectedIndex, selDepth, kRecede);
    if (holeBodyRef.current) shrinkSingularity(holeBodyRef.current, view, homeCentre, selectedIndex, selDepth, kRecede);
    hoverCards(frame, count, input.hovered.current, delta);
    poseCards(frame, view, count, selectedIndex, tilt, backBorderRef.current);
    writeDrawOrder(frame, count, faceRef.current, glassRef.current, paint.atlas, paint.tint);
    if (hoverLightRef.current) steerHoverLight(hoverLightRef.current, frame, view, input.hovered.current, tilt, delta);

    // 3. what follows the cards this very frame: names, line ends, the Trail and the options
    placeLabels(frame, view, labelGroups.current, count, selectedIndex, labelPlacement, edgeAnchor);
    edgeLayerRef.current?.update(frame.anchors, trailPoint(frame, view, selectedIndex, _trailAt) ? _trailAt : null, state.clock.elapsedTime);
    if (selectedIndex >= 0 && selectedIndex < frame.scales.length) {
      cardActionsRef.current?.update(frame.centreOf(selectedIndex, _actionsAt), chipHalf(frame.scales[selectedIndex]));
    }
  });

  return (
    <group ref={cloudRef}>
      <pointLight ref={hoverLightRef} intensity={0} distance={10} decay={1.1} />
      {home && nodes.length > 0 && (
        <BlackHole centre={homeCentre} scale={homeScale} animate={!reducedMotion && motion} bodyRef={holeBodyRef} />
      )}
      {/* the sun takes the singularity's place: it shrinks the same way in front of the selected node */}
      {backdrop === 'solar' && nodes.length > 0 && (
        <SolarSystem centre={homeCentre} scale={homeScale} animate={!reducedMotion && motion} bodyRef={holeBodyRef} />
      )}
      {orbits && <OrbitGuides nodes={nodes} />}
      <CardMeshes nodes={nodes} envMap={envMap} meshes={meshes} handlers={input.handlers} />
      <CardActions ref={cardActionsRef} node={selectedIndex >= 0 ? nodes[selectedIndex] : null} />
      <EdgeLayer
        ref={edgeLayerRef}
        nodes={nodes}
        scene={scene}
        selectedId={selectedId}
        visible={showEdges}
        animate={!reducedMotion && motion}
      />
      <CardLabels
        nodes={nodes}
        groups={labelGroups}
        selectedId={selectedId}
        linkSourceId={linkSourceId}
        litGroup={litGroup}
        placement={labelPlacement}
      />
    </group>
  );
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
    <Canvas camera={{ position: [0, 4, 14], fov: 55 }} resize={{ debounce: 50 }} onPointerMissed={() => selectNode(null)}>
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
