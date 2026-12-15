import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { Vec3 } from '../../domain/model/Vec3';
import { LayoutKind } from '../../domain/port/ILayoutStrategy';
import { cloudBounds, computeFocusTransform, FocusTransform } from '../focusTransform';
import { useGraphStore } from '../store/graphStore';
import { applyCameraPolicy, cameraPolicy, LOCK_MIN_DISTANCE, PolicyTarget } from './cameraPolicy';
import { GestureArbiter } from './gestureArbiter';
import { SceneCursor } from './sceneCursor';

/** The camera controls as the scene uses them (OrbitControls / MapControls). */
export type SceneControls = PolicyTarget & {
  target: THREE.Vector3;
  update(): void;
  addEventListener(type: string, fn: () => void): void;
  removeEventListener(type: string, fn: () => void): void;
};

export interface SceneViewInput {
  camera: THREE.Camera;
  controls: SceneControls | null;
  /** The cloud group: focusing moves and turns it, never the camera. */
  cloudRef: RefObject<THREE.Group | null>;
  layout: LayoutKind;
  nodeCount: number;
  currentSpaceId: string | null;
  targets: ReadonlyMap<string, Vec3>;
  selectedId: string | null;
  selectedIndex: number;
  arbiter: GestureArbiter;
  cursor: SceneCursor;
  reducedMotion: boolean;
}

export interface SceneView {
  /** Where the cloud glides to (frame loop: glideCloud). */
  readonly goal: FocusTransform;
  /** After a deselection: the orbit centre glides back here (cloud space), then null. */
  readonly release: { current: THREE.Vector3 | null };
  /**
   * True from a selection until the orbit centre has reached the selected card (frame loop:
   * lockCentreArrived clears it). Meanwhile the camera policy keeps the far limit free.
   */
  readonly lockSettling: { current: boolean };
  /**
   * The ONE place that sets the camera controls (camera policy) and the cursor from the current
   * state. Stable; called every frame and right after each gesture decision.
   */
  readonly sync: () => void;
}

const _node = new THREE.Vector3();
const _centroid = new THREE.Vector3();
const _camDir = new THREE.Vector3();

/**
 * The view over the cloud: what is focused, how the camera is allowed to move, and where the
 * orbit turns. Every selection brings its node in front of the camera; while it stays selected
 * the node is locked at the centre and the orbit may turn only a little around it (law F7);
 * deselecting gives the camera its freedom back.
 */
export function useSceneView(input: SceneViewInput): SceneView {
  const { camera, controls, cloudRef, layout, nodeCount, currentSpaceId, targets, selectedId, selectedIndex } = input;
  const { arbiter, cursor, reducedMotion } = input;
  const focusRequest = useGraphStore((s) => s.focusRequest);
  const goal = useMemo<FocusTransform>(
    () => ({
      position: new THREE.Vector3(),
      rotation: new THREE.Quaternion(),
      focusPoint: new THREE.Vector3(),
      pivot: new THREE.Vector3(),
    }),
    [],
  );
  const release = useRef<THREE.Vector3 | null>(null);
  const lockSettling = useRef(false);
  const handledFocus = useRef(0);
  /**
   * The view angles from the selected node to the camera when it was selected: while locked the
   * orbit stays within a small range around them. The focus brings the node onto the view axis,
   * so they are the camera's backward direction (OrbitControls convention).
   */
  const lockAngles = useRef<{ azimuth: number; polar: number } | null>(null);
  const cloudRadius = useMemo(() => (targets.size ? cloudBounds([...targets.values()], new THREE.Vector3()) : 0), [targets]);

  const syncRef = useRef(() => {});
  syncRef.current = () => {
    if (controls) {
      applyCameraPolicy(
        controls,
        cameraPolicy({
          orbit3d: layout === LayoutKind.CLOUD_3D,
          cloudRadius,
          selected: selectedIndex >= 0,
          cardHeld: arbiter.cameraHeld,
          lockAngles: lockAngles.current,
          lockSettling: lockSettling.current,
        }),
      );
    }
    cursor.apply();
  };
  const sync = useMemo(() => () => syncRef.current(), []);

  // a new layout, space or node count re-frames the camera (CameraRig): the cloud drops its focus
  useEffect(() => {
    goal.position.set(0, 0, 0);
    goal.rotation.identity();
    cloudRef.current?.position.set(0, 0, 0);
    cloudRef.current?.quaternion.identity();
  }, [layout, nodeCount, currentSpaceId, goal, cloudRef]);

  // every selection (any caller of selectNode) brings that node in front of the camera
  useEffect(() => {
    if (focusRequest === handledFocus.current) return;
    handledFocus.current = focusRequest;
    const { focusId: id, targets: layoutTargets } = useGraphStore.getState();
    const target = id ? layoutTargets.get(id) : undefined;
    const cloud = cloudRef.current;
    if (!target || !cloud || layoutTargets.size === 0) return;
    const points = [...layoutTargets.values()];
    cloudBounds(points, _centroid);
    camera.getWorldDirection(_camDir);
    computeFocusTransform(
      {
        node: _node.set(target.x, target.y, target.z),
        centroid: _centroid,
        currentPosition: cloud.position,
        currentRotation: cloud.quaternion,
        cameraPosition: camera.position,
        cameraDirection: _camDir,
        points,
        rotate: layout === LayoutKind.CLOUD_3D,
        // a focus is a selection (locked within LOCK_MIN_DISTANCE): land there, no jump after
        minDistance: LOCK_MIN_DISTANCE,
      },
      goal,
    );
    // the new pivot lies on the view axis (behind the node in 3D), so the camera does not jump
    if (controls) {
      controls.target.copy(goal.pivot);
      controls.update();
    }
    if (reducedMotion) {
      cloud.position.copy(goal.position);
      cloud.quaternion.copy(goal.rotation);
    }
  }, [focusRequest, camera, controls, layout, goal, reducedMotion, cloudRef]);

  useEffect(() => {
    lockSettling.current = selectedId !== null;
    if (selectedId === null) {
      lockAngles.current = null;
      return;
    }
    camera.getWorldDirection(_camDir);
    lockAngles.current = {
      azimuth: Math.atan2(-_camDir.x, -_camDir.z),
      polar: Math.acos(Math.max(-1, Math.min(1, -_camDir.y))),
    };
  }, [selectedId, camera]);

  // deselected: the orbit turns around the space again, not around the node that was selected
  useEffect(() => {
    if (selectedId !== null || !controls) return;
    const points = [...useGraphStore.getState().targets.values()];
    if (points.length) cloudBounds(points, _centroid);
    release.current = points.length ? _centroid.clone() : null;
  }, [selectedId, controls, layout]);

  // a camera drag shows the grab cursor
  useEffect(() => {
    if (!controls) return;
    const onStart = () => {
      cursor.cameraDragging = true;
      sync();
    };
    const onEnd = () => {
      cursor.cameraDragging = false;
      sync();
    };
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
    };
  }, [controls, cursor, sync]);

  return { goal, release, lockSettling, sync };
}
