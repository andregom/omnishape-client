import * as THREE from 'three';
import { GraphNode } from '../../domain/model/GraphNode';
import { ICON_TYPE, iconKeyOf, NODE_ICON_PATHS, TYPE_COLORS, TYPE_ICON_PATHS } from '../nodeIcons';

/**
 * Every card icon (type icons, then preset/space icons) in ONE texture, so all card faces are a
 * single InstancedMesh that can be sorted back-to-front each frame (spec visual-language, law F3:
 * translucency between cards must not depend on their type). Each instance picks its cell with
 * the `aAtlas` attribute (a UV offset, see addAtlasUv).
 *
 * The drawings themselves are data (ui/nodeIcons.ts): type icons are paths in a 128-px cell,
 * preset icons paths in a 24-px box. This module only lays them out on chips.
 */
const CELL = 128;
const COLS = 8;
const TYPES = Object.keys(TYPE_COLORS);
const ICONS = Object.keys(NODE_ICON_PATHS);
const ROWS = Math.ceil((TYPES.length + ICONS.length) / COLS);
const FALLBACK_COLOR = '#9aa8bf';
/** Stroke weight of every icon, in cell pixels. */
const STROKE = 8;

/** The atlas cell of a node: its own icon if it has one, else its type's icon. */
export function atlasCell(node: GraphNode): number {
  const icon = iconKeyOf(node);
  if (icon) return TYPES.length + ICONS.indexOf(icon);
  const i = TYPES.indexOf(node.type);
  return i >= 0 ? i : TYPES.indexOf('NOTE');
}

/** UV offset of a node's cell into `out[at..at+1]` (texture flipY: rows counted from the top). */
export function atlasOffset(node: GraphNode, out: Float32Array, at: number): void {
  const cell = atlasCell(node);
  out[at] = (cell % COLS) / COLS;
  out[at + 1] = 1 - (Math.floor(cell / COLS) + 1) / ROWS;
}

/** Shader patch: the face mesh reads its map/emissive map from its instance's cell. */
export function addAtlasUv(shader: { vertexShader: string }): void {
  const scale = `vec2(${(1 / COLS).toFixed(4)}, ${(1 / ROWS).toFixed(4)})`;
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

/** The chip: tinted glass (the back border shows through) with a coloured outline. */
function drawChip(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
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

/** One icon on its chip, in a cell whose top-left is the current origin. `box` = path units per cell side. */
function drawIcon(ctx: CanvasRenderingContext2D, path: string, color: string, box: number): void {
  drawChip(ctx, color);
  const scale = box === CELL ? 1 : 2.4; // 24-px icons fill the chip like the type icons do
  ctx.save();
  ctx.translate(CELL / 2, CELL / 2);
  ctx.scale(scale, scale);
  ctx.translate(-box / 2, -box / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = STROKE / scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(path));
  ctx.restore();
}

/** Draws the whole atlas onto a canvas (exported for the pixel comparison test). */
export function drawAtlas(canvas: HTMLCanvasElement): void {
  canvas.width = CELL * COLS;
  canvas.height = CELL * ROWS;
  const ctx = canvas.getContext('2d')!;
  const at = (i: number) => ctx.translate((i % COLS) * CELL, Math.floor(i / COLS) * CELL);
  TYPES.forEach((type, i) => {
    ctx.save();
    at(i);
    drawIcon(ctx, TYPE_ICON_PATHS[type] ?? TYPE_ICON_PATHS.NOTE, TYPE_COLORS[type] ?? FALLBACK_COLOR, CELL);
    ctx.restore();
  });
  ICONS.forEach((key, j) => {
    ctx.save();
    at(TYPES.length + j);
    drawIcon(ctx, NODE_ICON_PATHS[key], TYPE_COLORS[ICON_TYPE[key]] ?? FALLBACK_COLOR, 24);
    ctx.restore();
  });
}

/** The atlas texture, drawn once per page (null outside a browser). */
export const iconAtlas: THREE.CanvasTexture | null = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  drawAtlas(canvas);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace; // sRGB drawing (R3F used to set this on assignment)
  return tex;
})();
