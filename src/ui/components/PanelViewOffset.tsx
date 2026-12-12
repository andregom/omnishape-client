import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useGraphStore } from '../store/graphStore';

/**
 * The details panel floats over the right of the scene (spec visual-language §4). While it is
 * open, the camera's optical centre glides left by half the panel's width (a view offset, not a
 * camera move), so the focused card sits in the middle of the space the panel leaves free.
 * Focus, layout and the near guard are unaware of it.
 */
const GLIDE = 7; // 1/s, exponential

export function PanelViewOffset() {
  const camera = useThree((s) => s.camera);
  const open = useGraphStore((s) => s.selectedId !== null || s.creating);
  // at the front the sheet sits in the middle of the screen: the view goes back to its centre
  const forward = useGraphStore((s) => s.panelForward);
  const current = useRef(0);

  useEffect(
    () => () => {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.clearViewOffset();
        current.current = 0;
      }
    },
    [camera],
  );

  useFrame((state, delta) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const panel = open && !forward ? document.getElementById('node-details') : null;
    // panel width plus its margin from the right edge, halved: the free area's centre
    const target = panel ? (panel.offsetWidth + (parseFloat(getComputedStyle(panel).right) || 0)) / 2 : 0;
    const next = current.current + (target - current.current) * (1 - Math.exp(-delta * GLIDE));
    const settled = Math.abs(next - target) < 0.25 ? target : next;
    if (settled === current.current && (settled !== 0 || !camera.view?.enabled)) return;
    current.current = settled;
    const { width, height } = state.size;
    if (settled === 0) camera.clearViewOffset();
    else camera.setViewOffset(width, height, settled, 0, width, height);
  });

  return null;
}
