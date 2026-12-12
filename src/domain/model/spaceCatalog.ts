import { NodeType } from './NodeType';

/**
 * Default root spaces (the former fixed sidebar categories) and their starter presets
 * (ADR-004 D2/D6). Text is NOT here: the caller translates the keys at seed time and the
 * result is stored as data in the space, so the user can rename, edit and delete it.
 *
 * A preset is meant to save typing, not just pick a type: it may bring a ready title
 * (`presetTitle.<id>`) and checklist items (`presetItem.<id>.<item>`).
 */
export interface PresetTemplate {
  readonly id: string;
  readonly type: NodeType;
  readonly kind?: string;
  /** Untranslated metadata (priority…). */
  readonly defaults?: Readonly<Record<string, unknown>>;
  /** The preset fills the title (translated from `presetTitle.<id>`). */
  readonly titled?: boolean;
  /** Checklist items (keys under `presetItem.<id>`), for `checklist` tasks. */
  readonly items?: readonly string[];
}

export interface RootSpaceTemplate {
  /** Stable key: drives the icon, the translated title and the deterministic id. Never rename. */
  readonly key: string;
  readonly presets: readonly PresetTemplate[];
}

/**
 * Bump when the default presets change: spaces still carrying untouched defaults from an
 * older version get the new ones (SeedRootSpaces.upgrade); spaces the user edited keep theirs.
 */
/**
 * 3: presets carry their icon (`defaults.icon` = preset id), shown on the cards they create.
 * 4: default spaces linked as "related themes" (SPACE_AFFINITIES).
 */
export const CATALOG_VERSION = 4;

/**
 * Default spaces linked as "related themes" (docs/roadmap/ARESTAS.md): REFERENCE edges with a
 * deterministic id, created once. There is no "academic life" space: academic work is a Readings
 * preset, and Readings ↔ Professional dashboard carries that bridge.
 */
export const SPACE_AFFINITIES: readonly (readonly [string, string])[] = [
  ['health', 'exercises'],
  ['exercises', 'personalDevelopment'],
  ['personalDevelopment', 'readings'],
  ['readings', 'professionalDashboard'],
];

export const ROOT_SPACES: readonly RootSpaceTemplate[] = [
  {
    key: 'health',
    presets: [
      { id: 'appointment', type: NodeType.EVENT, kind: 'appointment', defaults: { priority: 4 } },
      { id: 'exam', type: NodeType.EVENT, kind: 'appointment', defaults: { priority: 4 } },
      {
        id: 'medication',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        defaults: { priority: 5 },
        items: ['morning', 'afternoon', 'night'],
      },
      { id: 'symptoms', type: NodeType.NOTE, titled: true },
      {
        id: 'checkup',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        defaults: { priority: 3 },
        items: ['bloodTest', 'dentist', 'eyes', 'vaccines'],
      },
    ],
  },
  {
    key: 'exercises',
    presets: [
      {
        id: 'strength',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['warmUp', 'squat', 'pushUp', 'row', 'plank'],
      },
      { id: 'cardio', type: NodeType.EVENT, kind: 'class', titled: true },
      {
        id: 'stretching',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['neck', 'shoulders', 'back', 'hamstrings', 'hips'],
      },
      { id: 'trainingPlan', type: NodeType.SPACE, kind: 'program', titled: true },
    ],
  },
  {
    key: 'homeAndChores',
    presets: [
      {
        id: 'shoppingList',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['rice', 'beans', 'milk', 'eggs', 'fruit', 'coffee', 'cleaning'],
      },
      {
        id: 'weeklyCleaning',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['kitchen', 'bathroom', 'floors', 'bedding', 'trash'],
      },
      {
        id: 'bills',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        defaults: { priority: 4 },
        items: ['rent', 'electricity', 'water', 'internet', 'phone'],
      },
      { id: 'repair', type: NodeType.TASK, defaults: { priority: 3 } },
      { id: 'routine', type: NodeType.SPACE, kind: 'program' },
    ],
  },
  {
    key: 'personalDevelopment',
    presets: [
      { id: 'goal', type: NodeType.TASK, defaults: { priority: 4 } },
      {
        id: 'dailyHabits',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['meditate', 'read', 'water', 'planTomorrow'],
      },
      {
        id: 'weeklyReview',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['wins', 'lessons', 'goals', 'nextWeek'],
      },
      { id: 'course', type: NodeType.EVENT, kind: 'class' },
      { id: 'journal', type: NodeType.NOTE, titled: true },
    ],
  },
  {
    key: 'professionalDashboard',
    presets: [
      { id: 'task', type: NodeType.TASK },
      { id: 'deadline', type: NodeType.TASK, defaults: { priority: 5 } },
      { id: 'meeting', type: NodeType.EVENT, kind: 'meeting' },
      { id: 'project', type: NodeType.SPACE, kind: 'project' },
      { id: 'document', type: NodeType.DOCUMENT },
    ],
  },
  {
    key: 'readings',
    presets: [
      { id: 'book', type: NodeType.KNOWLEDGE, kind: 'book' },
      { id: 'article', type: NodeType.KNOWLEDGE, kind: 'article' },
      { id: 'academicWork', type: NodeType.KNOWLEDGE, kind: 'academic.article' },
      { id: 'quote', type: NodeType.NOTE, kind: 'quote' },
      { id: 'author', type: NodeType.KNOWLEDGE, kind: 'person' },
    ],
  },
  {
    key: 'dayToDayLife',
    presets: [
      { id: 'reminder', type: NodeType.TASK },
      { id: 'commitment', type: NodeType.EVENT, kind: 'appointment' },
      {
        id: 'errands',
        type: NodeType.TASK,
        kind: 'checklist',
        titled: true,
        items: ['bank', 'postOffice', 'pharmacy'],
      },
      { id: 'note', type: NodeType.NOTE },
    ],
  },
];
