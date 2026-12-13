import { GraphNode } from '../domain/model/GraphNode';
import { kindOf } from '../domain/model/NodeFields';
import { NodeType } from '../domain/model/NodeType';
import { ROOT_SPACES } from '../domain/model/spaceCatalog';

/**
 * Node icons beyond the type icon: one SVG path (24×24 viewBox, stroked) per key. Used by the
 * sidebar and drawn into the 3D icon atlas with Path2D, so both share one source.
 */
export const SPACE_CATALOG_ICONS: Readonly<Record<string, string>> = {
  personalDevelopment: 'M12 6l-8 4 8 4 8-4-8-4zm-6 6.6V15c0 1.7 2.7 3 6 3s6-1.3 6-3v-2.4',
  professionalDashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  readings: 'M4 5c2.5-1 5.5-1 8 1 2.5-2 5.5-2 8-1v13c-2.5-1-5.5-1-8 1-2.5-2-5.5-2-8-1V5z',
  health: 'M12 21C7 16.5 3 13 3 9a5 5 0 019-3 5 5 0 019 3c0 4-4 7.5-9 12z',
  exercises: 'M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10',
  homeAndChores: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  dayToDayLife: 'M12 3v2M12 19v2M3 12h2M19 12h2M12 8a4 4 0 100 8 4 4 0 000-8z',
};

const CALENDAR = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4';

/** Preset icons (key = preset id from the catalog) and a few shared ones. */
export const PRESET_ICONS: Readonly<Record<string, string>> = {
  appointment: 'M6 3v6a4 4 0 008 0V3M10 13v3a4 4 0 008 0v-2M18 14a2 2 0 100-4 2 2 0 000 4',
  exam: 'M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3M7 15h10',
  medication: 'M10.5 20.5l10-10a4.95 4.95 0 00-7-7l-10 10a4.95 4.95 0 007 7zM8.5 8.5l7 7',
  symptoms: 'M14 14.76V3.5a2.5 2.5 0 00-5 0v11.26a4.5 4.5 0 105 0zM11.5 9v6',
  checkup: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M9 14l2 2 4-4',
  strength: SPACE_CATALOG_ICONS.exercises,
  cardio: 'M3 12h4l2-4 4 8 2-4h6',
  stretching: 'M12 3a2 2 0 100 4 2 2 0 000-4zM4 10l8 2 8-2M12 12v4l-3 5M12 16l3 5',
  trainingPlan: CALENDAR,
  shoppingList: 'M3 4h2l2.5 11h11L21 7H6.5M9 20a1 1 0 100-2 1 1 0 000 2M18 20a1 1 0 100-2 1 1 0 000 2',
  weeklyCleaning: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8zM19 15l.8 1.7 1.7.8-1.7.8L19 20l-.8-1.7-1.7-.8 1.7-.8z',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h4',
  repair: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-3-3z',
  routine: 'M17 2l3 3-3 3M4 11V9a4 4 0 014-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 01-4 4H4',
  goal: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 17a5 5 0 100-10 5 5 0 000 10zM12 13a1 1 0 100-2 1 1 0 000 2z',
  dailyHabits: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 12l3 3 5-6',
  weeklyReview: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  course: SPACE_CATALOG_ICONS.personalDevelopment,
  journal: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  deadline: 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2 2M5 3L2 6M19 3l3 3',
  meeting: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20a6 6 0 0112 0M17 5a3 3 0 010 6M21 20a6 6 0 00-4-5.6',
  project: 'M3 6h6l2 2h10v11H3z',
  book: SPACE_CATALOG_ICONS.readings,
  article: 'M4 5h13v14H6a2 2 0 01-2-2zM17 9h3v8a2 2 0 01-2 2M7 9h7M7 13h7M7 16h4',
  academicWork: SPACE_CATALOG_ICONS.personalDevelopment,
  quote: 'M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6',
  author: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  reminder: 'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4',
  commitment: CALENDAR,
  errands: 'M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
  checklist: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
};

/**
 * More icons to choose from when creating or editing a node (icon picker), grouped by the type
 * they belong to. The card keeps its type's colour, so each type only offers its own icons.
 */
export const EXTRA_ICONS: Readonly<Record<string, { path: string; type: NodeType }>> = {
  flag: { type: NodeType.TASK, path: 'M5 21V4M5 4h11l-2 4 2 4H5' },
  star: { type: NodeType.TASK, path: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z' },
  phone: { type: NodeType.TASK, path: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z' },
  mail: { type: NodeType.TASK, path: 'M3 6h18v12H3zM3 7l9 6 9-6' },
  code: { type: NodeType.TASK, path: 'M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14' },
  clock: { type: NodeType.EVENT, path: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2' },
  plane: { type: NodeType.EVENT, path: 'M2 13l20-8-8 16-2-6-10-2zM12 15l4-4' },
  cake: { type: NodeType.EVENT, path: 'M4 21h16v-8H4zM4 16c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1 4 0M12 13V9M12 6a1 1 0 100-2 1 1 0 000 2' },
  music: { type: NodeType.EVENT, path: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z' },
  lightbulb: { type: NodeType.NOTE, path: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9V16h7v-2.1A6 6 0 0012 3z' },
  pushpin: { type: NodeType.NOTE, path: 'M9 3h6l-1 6 4 4H6l4-4zM12 13v8' },
  chat: { type: NodeType.NOTE, path: 'M4 5h16v11H9l-5 4z' },
  graduation: { type: NodeType.KNOWLEDGE, path: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6' },
  flask: { type: NodeType.KNOWLEDGE, path: 'M9 3h6M10 3v6l-5 10a1.5 1.5 0 001.3 2h11.4a1.5 1.5 0 001.3-2L14 9V3M7.5 15h9' },
  globe: { type: NodeType.KNOWLEDGE, path: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z' },
  video: { type: NodeType.KNOWLEDGE, path: 'M3 6h13v12H3zM16 10l5-3v10l-5-3' },
  file: { type: NodeType.DOCUMENT, path: 'M6 3h8l4 4v14H6zM14 3v4h4' },
  sheet: { type: NodeType.DOCUMENT, path: 'M5 3h14v18H5zM5 9h14M5 15h14M10 3v18' },
  folder: { type: NodeType.DOCUMENT, path: 'M3 6h6l2 2h10v11H3zM3 10h18' },
  signature: { type: NodeType.DOCUMENT, path: 'M6 3h8l4 4v14H6zM9 17c1-2 2-2 3 0s2 1 3-1' },
  briefcase: { type: NodeType.SPACE, path: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16' },
  plant: { type: NodeType.SPACE, path: 'M12 21v-9M12 12c0-4 3-7 7-7 0 4-3 7-7 7zM12 14c0-3-2-5-6-5 0 3 2 5 6 5' },
  palette: { type: NodeType.SPACE, path: 'M12 3a9 9 0 000 18c1.5 0 2-1 1.5-2s0-2 1.5-2H18a3 3 0 003-3c0-6-4-11-9-11zM7.5 11.5a1 1 0 100-2 1 1 0 000 2M12 8a1 1 0 100-2 1 1 0 000 2M16.5 11.5a1 1 0 100-2 1 1 0 000 2' },
  trophy: { type: NodeType.COMPLETED, path: 'M8 4h8v5a4 4 0 01-8 0zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 21h8M9 17h6' },
  medal: { type: NodeType.COMPLETED, path: 'M8 3l2 6M16 3l-2 6M12 21a6 6 0 100-12 6 6 0 000 12zM12 13v4' },
};

/** Colour of each node type (cards, icons, picker): one source for the scene and the panels. */
export const TYPE_COLORS: Readonly<Record<string, string>> = {
  TASK: '#4f8ef7',
  COMPLETED: '#3fbf6f',
  EVENT: '#f7b24f',
  KNOWLEDGE: '#b06ff7',
  NOTE: '#f7e15d',
  DOCUMENT: '#6fd7f7',
  SPACE: '#5eead4',
};

/**
 * The icon of each node type: one SVG path in a 128×128 cell (stroke 8), the same drawing the
 * 3D atlas always had, now as data instead of canvas calls. Unknown types draw the NOTE icon.
 */
export const TYPE_ICON_PATHS: Readonly<Record<string, string>> = {
  TASK: 'M36 36h56v56h-56zM48 64L59 76L82 50',
  COMPLETED: 'M93 64A29 29 0 1 1 35 64A29 29 0 1 1 93 64M50 64L60 74L80 52',
  EVENT: 'M36 42h56v50h-56zM36 56L92 56M50 34L50 46M78 34L78 46M48 68L56 68M62 68L70 68M48 78L56 78',
  KNOWLEDGE: 'M64 48C55 40 44 39 34 43L34 86C44 82 55 83 64 90C73 83 84 82 94 86L94 43C84 39 73 40 64 48zM64 48L64 90',
  NOTE: 'M36 34h56v60h-56zM48 52L80 52M48 64L80 64M48 76L70 76',
  DOCUMENT: 'M42 32h44v64h-44zM52 48L76 48M52 60L76 60M52 72L68 72',
  // a cube seen from a corner: a container you can step into
  SPACE: 'M64 32L92 48L92 80L64 96L36 80L36 48zM36 48L64 64L92 48M64 64L64 96',
};

/** Icon by subtype, when the node has no icon of its own. */
const KIND_ICONS: Readonly<Record<string, string>> = {
  book: 'book',
  article: 'article',
  'academic.article': 'academicWork',
  'academic.survey': 'academicWork',
  'academic.systematicReview': 'academicWork',
  person: 'author',
  quote: 'quote',
  meeting: 'meeting',
  class: 'course',
  checklist: 'checklist',
  program: 'routine',
  project: 'project',
};

/** Every extra icon key (atlas cells after the type icons). */
export const NODE_ICON_PATHS: Readonly<Record<string, string>> = {
  ...SPACE_CATALOG_ICONS,
  ...PRESET_ICONS,
  ...Object.fromEntries(Object.entries(EXTRA_ICONS).map(([k, v]) => [k, v.path])),
};

/**
 * The type each icon belongs to: its atlas cell is drawn in that type's colour, and a node only
 * uses an icon of its own type, so the card colour never changes (spec visual-language).
 */
export const ICON_TYPE: Readonly<Record<string, NodeType>> = (() => {
  const map: Record<string, NodeType> = {};
  for (const key of Object.keys(SPACE_CATALOG_ICONS)) map[key] = NodeType.SPACE;
  for (const space of ROOT_SPACES) for (const p of space.presets) map[p.id] = p.type;
  Object.assign(map, {
    book: NodeType.KNOWLEDGE,
    article: NodeType.KNOWLEDGE,
    academicWork: NodeType.KNOWLEDGE,
    author: NodeType.KNOWLEDGE,
    quote: NodeType.NOTE,
    meeting: NodeType.EVENT,
    course: NodeType.EVENT,
    checklist: NodeType.TASK,
    routine: NodeType.SPACE,
    project: NodeType.SPACE,
  });
  for (const [key, icon] of Object.entries(EXTRA_ICONS)) map[key] = icon.type;
  return map;
})();

/**
 * The icon a card shows: the node's own (`metadata.icon`, set by presets), else its default
 * space's, else its subtype's; `undefined` = the type icon.
 */
export function iconKeyOf(node: GraphNode): string | undefined {
  const fits = (key: unknown): key is string =>
    typeof key === 'string' && !!NODE_ICON_PATHS[key] && ICON_TYPE[key] === node.type;
  if (fits(node.metadata.icon)) return node.metadata.icon;
  if (fits(node.metadata.catalogKey)) return node.metadata.catalogKey;
  const byKind = KIND_ICONS[kindOf(node.type, node.metadata)];
  return fits(byKind) ? byKind : undefined;
}

/**
 * Icons a node of `type` can wear, for the picker: the suggestions of its scope first (icons of
 * the presets of the space that holds it), then every other icon of that type. Only icons of the
 * node's own type, so the card colour never changes.
 */
export function iconChoices(type: NodeType, scopeSuggestions: readonly string[] = []): string[] {
  const own = Object.keys(NODE_ICON_PATHS).filter((k) => ICON_TYPE[k] === type);
  const first = scopeSuggestions.filter((k, i, all) => own.includes(k) && all.indexOf(k) === i);
  return [...first, ...own.filter((k) => !first.includes(k))];
}

/** The icon a node gets with no choice of its own ("Auto"): its preset's, else its subtype's. */
export function autoIconOf(type: NodeType, metadata: Readonly<Record<string, unknown>>): string | undefined {
  return iconKeyOf({ type, metadata } as unknown as GraphNode);
}
