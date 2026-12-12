import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fadeToward, LENS_RADIUS_CSS, LENS_STRENGTH, lensRegion } from '../spaceLens';

/**
 * The space bends around the cursor or touch point (ROADMAP U.13, ui/spaceLens.ts): after the
 * scene is drawn, a square around the pointer is copied from the frame and redrawn through a
 * soft gravitational lens (magnified centre, faint Einstein ring, a touch of chromatic shift at
 * the rim). Outside the lens nothing changes. Off with prefers-reduced-motion.
 *
 * Takes over the render loop (useFrame priority 1): renders the scene, then the lens on top.
 */
const _pos = new THREE.Vector2();

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uFrame;
  uniform vec2 uCentre;
  uniform float uStrength;
  uniform float uAmount;
  varying vec2 vUv;
  // radius of the lens = half the square (uv units)
  const float R = 0.5;
  void main() {
    vec2 delta = vUv - uCentre;
    float d = length(delta) / R;
    if (d >= 1.0) discard; // the untouched frame shows through
    float falloff = (1.0 - d * d) * (1.0 - d * d);
    float k = 1.0 - uStrength * uAmount * falloff;
    // chromatic shift grows toward the rim and vanishes at it (seamless edge)
    float chroma = 0.012 * uAmount * d * (1.0 - d);
    vec2 dir = d > 0.0 ? delta / (d * R) : vec2(0.0);
    vec3 colour = vec3(
      texture2D(uFrame, uCentre + delta * k + dir * chroma).r,
      texture2D(uFrame, uCentre + delta * k).g,
      texture2D(uFrame, uCentre + delta * k - dir * chroma).b
    );
    // faint Einstein ring where the bending is strongest
    float ring = exp(-pow((d - 0.62) / 0.07, 2.0)) * 0.10 * uAmount;
    colour += vec3(0.62, 0.72, 1.0) * ring;
    gl_FragColor = vec4(colour, 1.0);
  }
`;

export function SpaceLens({ enabled }: { enabled: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const dpr = useThree((s) => s.viewport.dpr);
  /** Pointer in CSS pixels from the canvas' top-left, and whether it is over the canvas. */
  const pointer = useRef({ x: 0, y: 0, over: false });
  const smooth = useRef({ x: 0, y: 0, amount: 0 });

  const side = Math.round(LENS_RADIUS_CSS * 2 * dpr);
  const frame = useMemo(() => new THREE.FramebufferTexture(side, side), [side]);
  useEffect(() => () => frame.dispose(), [frame]);

  const lens = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uFrame: { value: null },
        uCentre: { value: new THREE.Vector2(0.5, 0.5) },
        uStrength: { value: LENS_STRENGTH },
        uAmount: { value: 0 },
      },
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false, // the copied pixels are already final (tone mapped, sRGB)
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    mesh.frustumCulled = false;
    const lensScene = new THREE.Scene();
    lensScene.add(mesh);
    return { material, mesh, lensScene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, []);
  useEffect(
    () => () => {
      lens.mesh.geometry.dispose();
      lens.material.dispose();
    },
    [lens],
  );
  useEffect(() => {
    lens.material.uniforms.uFrame.value = frame;
  }, [lens, frame]);

  // pointer and touch: the lens follows a hovering mouse, or a finger while it is down
  useEffect(() => {
    const el = gl.domElement;
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.current.x = e.clientX - r.left;
      pointer.current.y = e.clientY - r.top;
    };
    const move = (e: PointerEvent) => {
      at(e);
      if (e.pointerType !== 'touch') pointer.current.over = true;
    };
    const down = (e: PointerEvent) => {
      at(e);
      if (!pointer.current.over && smooth.current.amount === 0) {
        smooth.current.x = pointer.current.x; // appear where the finger lands, not slide in
        smooth.current.y = pointer.current.y;
      }
      pointer.current.over = true;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'touch') pointer.current.over = false;
    };
    const leave = () => {
      pointer.current.over = false;
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', leave);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', leave);
      el.removeEventListener('pointerleave', leave);
    };
  }, [gl]);

  useFrame((state, delta) => {
    gl.render(scene, camera);
    if (!enabled) return;
    const s = smooth.current;
    const p = pointer.current;
    s.amount = fadeToward(s.amount, p.over ? 1 : 0, delta);
    if (s.amount <= 0) {
      s.x = p.x;
      s.y = p.y;
      return;
    }
    // the lens trails the pointer slightly: it feels like mass, not a cursor sprite
    const follow = 1 - Math.exp(-delta * 18);
    s.x += (p.x - s.x) * follow;
    s.y += (p.y - s.y) * follow;

    const bufferW = Math.floor(state.size.width * dpr);
    const bufferH = Math.floor(state.size.height * dpr);
    if (bufferW < side || bufferH < side) return;
    const region = lensRegion(s.x * dpr, s.y * dpr, side, bufferW, bufferH);
    gl.copyFramebufferToTexture(frame, _pos.set(region.x, region.y));
    const u = lens.material.uniforms;
    (u.uCentre.value as THREE.Vector2).set(region.cx, region.cy);
    u.uAmount.value = s.amount;
    const autoClear = gl.autoClear;
    gl.autoClear = false;
    gl.setViewport(region.x / dpr, region.y / dpr, side / dpr, side / dpr);
    gl.render(lens.lensScene, lens.camera);
    gl.setViewport(0, 0, state.size.width, state.size.height);
    gl.autoClear = autoClear;
  }, 1);

  return null;
}
