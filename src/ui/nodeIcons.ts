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
export const NODE_ICON_PATHS: Readonly<Record<string, string>> = { ...SPACE_CATALOG_ICONS, ...PRESET_ICONS };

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
