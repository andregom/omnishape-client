import { GraphNode } from '../../domain/model/GraphNode';
import { priorityOf } from '../../domain/strategy/DrawerPerspectiveStrategy';

/**
 * Every tuning number of the cards in the 3D scene, in one place, named and explained.
 * The scene code reads them; it never carries a bare number of its own. Values marked "user"
 * were chosen by the user from side-by-side comparisons: change them only with their OK
 * (memory: 3D card visuals need approval).
 */

/** The card's chip: the rounded square drawn in the icon atlas (128 px cells). */
export const CHIP = {
  /** Width of the chip relative to its cell (120 of 128 px). */
  width: 120 / 128,
  /** Corner radius relative to the cell (28 of 128 px). */
  radius: 28 / 128,
} as const;

/** Half the chip's width at a card scale: the distance from its centre to its edge. */
export const chipHalf = (scale: number): number => (CHIP.width / 2) * scale;

/** Card size by priority: priority 1 → ~0.94, priority 5 → 1.5. */
export function cardScaleFor(node: GraphNode): number {
  return 0.8 + priorityOf(node) * 0.14;
}
/** Scale assumed for a card whose priority is not known yet. */
export const DEFAULT_CARD_SCALE = 1.15;

/** Glass body of the card (spec visual-language F1–F3). */
export const GLASS = {
  /** Depth of the slab between the icon face and its back border (layout units). */
  depth: 0.28,
  /** Rounded rim that catches the environment and the hover light. */
  bevel: 0.045,
  /** Fresnel brightness of the side walls at grazing angles (user, 2026-12-11 "v3"). */
  fresnel: 1.1,
  /** Environment reflections per material (the face must stay dark). */
  edgeEnv: 0.45,
  capEnv: 0.25,
  faceEnv: 0.12,
} as const;

/** Hover: the card under the pointer comes alive. */
export const HOVER = {
  /** Extra size of the hovered card. */
  scale: 1.1,
  /** Comes toward the camera a little (world units). */
  lift: 0.35,
  /** Peak intensity of the light that slides over the hovered glass. */
  light: 2.2,
  /** How far that highlight slides with the pointer (world units). */
  sheenTravel: 1.1,
  /**
   * Max tilt toward the pointer (radians), capped radially: a corner tilts as much as an edge.
   * Larger read as a rhombus at the corners.
   */
  tiltMax: 0.32,
  /** Rates (1/s, exponential): tilt following the pointer; hover in; hover out; the light. */
  tiltFollow: 9,
  inRate: 12,
  outRate: 3,
  lightRate: 10,
} as const;

/** The selected card (law F7: locked at the centre and always in front). */
export const SELECTION = {
  /**
   * Size of the selected card relative to its priority size. Below 1 on purpose (user, 2026-12-13):
   * the card at the centre should look as it does from 8.5 units away while the camera stays at the
   * focus distance (7), so the cards around it keep their size. 1.06 × 7 / 8.5 ≈ 0.87.
   */
  scale: 0.87,
  /**
   * Any card nearer to the camera than the selected one, plus this gap (layout units), recedes
   * along its own line of sight until it is behind: same place on screen, only deeper.
   */
  frontGap: 1.2,
  /** How fast a card recedes / comes back (1/s, exponential). */
  recedeRate: 6,
  /** The singularity shrinks away while its body is within this much of the selected card. */
  singularityMargin: 2.5,
} as const;

/**
 * While the options around the selected card are open, the rest of the scene behind them
 * (other cards, names, lines, background) goes slightly out of focus: one CSS backdrop blur over
 * the canvas, with soft clear holes over the selected card and its name (components/CardActions).
 * Costs nothing while closed (the veil is hidden, not just transparent).
 */
export const FOCUS_VEIL = {
  /** Blur radius of the scene behind the options (CSS px). */
  blurPx: 2.5,
  /** A faint darkening on top, so the options read against bright neighbours (0–1). */
  dim: 0.1,
  /** Clear hole over the card: its radius, in card half-sizes on screen (covers the glass walls). */
  cardHole: 1.6,
  /** The name's clear hole: half height in label font sizes; half width per character, in font sizes. */
  nameHalfHeight: 1.1,
  nameCharWidth: 0.34,
  /** Fade in / out (ms); none with reduced motion. */
  fadeMs: 320,
} as const;

/**
 * The options around the selected card (components/CardActions). Zooming in on the selected card
 * makes them grow with it (in proportion to how near the card is compared with the focus distance),
 * up to maxScale; zooming out they keep their size: 44 px is the touch minimum (spec §3.1).
 */
export const CARD_ACTIONS = {
  /** Gap between the card's rim and the buttons at the focus distance (CSS px): clears the name. */
  ringGapPx: 96,
  /** Largest growth of the buttons, gap and labels (≥ 1). */
  maxScale: 1.3,
} as const;

/** Motion of the whole view. */
export const MOTION = {
  /** Rate of the cloud (and the orbit centre) gliding to a focused node (1/s). */
  focusRate: 4,
  /** Rate of cards gliding to their layout targets (1/s); slower while emerging at home. */
  glideRate: 5,
  emergeRate: 1.4,
  /** Seconds the cards take to emerge from the singularity when arriving home. */
  emergeSeconds: 3,
} as const;

/**
 * "Solar system" backdrop (components/SolarSystem): a sun at the centre and far planets. It must
 * never compete with the cards: small, desaturated, dim, round (the cards are square glass),
 * the planets in the back space (behind every card, bent by the lens), the motion very slow.
 */
export const SOLAR = {
  /** Radius of the sun at the centre (before the space's scale, like the singularity). */
  sunRadius: 0.5,
  /** Sun colour: a warm white, far from the cards' type colours. */
  sunColour: '#ffd7a0',
  /** Brightness of the sun's disc at its centre and at its rim (limb darkening: a ball, not a disc). */
  sunCentre: 1.7,
  sunRim: 0.75,
  /** Size of the sun's corona (plane side), its strength and its wide soft halo (0..1): it glows like the singularity. */
  coronaSize: 7.5,
  coronaStrength: 1,
  coronaHalo: 0.35,
  /** Planets: orbit radius (around the cloud; drawn in the back space, so always behind the cards), size, muted colour. */
  planets: [
    { orbit: 10, radius: 0.2, colour: '#8d96a6', phase: 0.4 },
    { orbit: 12.5, radius: 0.3, colour: '#a39277', phase: 2.3 },
    { orbit: 15, radius: 0.48, colour: '#73899a', phase: 4.1, ring: true },
    { orbit: 18, radius: 0.4, colour: '#977f70', phase: 5.6 },
    { orbit: 21, radius: 0.26, colour: '#7e978f', phase: 1.2 },
  ],
  /** Scale of every planet's radius (approved variant C: 0.9). */
  planetSize: 0.9,
  /** Brightness of the lit side of a planet and of its night side. */
  planetLight: 1,
  planetAmbient: 0.3,
  /** Faint full orbits under the planets: colour and opacity (0..1). */
  orbitLineColour: '#c9b892',
  orbitLineOpacity: 0.13,
  /** Segments of each orbit circle. */
  orbitLineSegments: 128,
  /** Tilt of the planets' plane (radians about X, then Z): seen a little from above. */
  eclipticTiltX: 0.32,
  eclipticTiltZ: 0.1,
  /** Angular speed of the innermost planet (rad/s); outer ones slower (Kepler, r^-1.5). A calm, slow drift. */
  orbitSpeed: 0.02,
  /** Strength of the planetary ring (0..1). */
  ringStrength: 0.3,
  /** The stars of this backdrop are a little dimmer than the singularity's. */
  starOpacity: 0.6,
} as const;

/** Faint circles along the orbits when the cloud is arranged in orbits (scene/OrbitGuides). */
export const ORBIT_GUIDE = {
  colour: '#8796b8',
  opacity: 0.16,
  /** Segments of each circle. */
  segments: 128,
} as const;

/** Names of the cards. */
export const LABEL = {
  fontSize: 0.24,
  outlineWidth: 0.015,
  outlineColor: '#0b1020',
  outlineOpacity: 0.9,
  colors: {
    /** The start of a link being made in the scene. */
    linkSource: '#5eead4',
    selected: '#ffffff',
    /** Names away from the selected node and its neighbours recede. */
    receded: '#55617a',
    highPriority: '#fbbf24',
    normal: '#c7d2e5',
  },
  /** Priority from which a name is drawn in the high-priority colour. */
  highPriorityFrom: 4,
} as const;

/** The Trail menu sits under the selected card and under its name (layout units). */
export const TRAIL_BELOW_NAME = 0.28 + 0.42;

/** Exponential smoothing factor for a rate (1/s) over `delta` seconds. */
export const follow = (rate: number, delta: number): number => 1 - Math.exp(-rate * delta);
