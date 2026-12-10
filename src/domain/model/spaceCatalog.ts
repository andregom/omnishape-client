import { NodeType } from './NodeType';

/**
 * Default root spaces (the former fixed sidebar categories) and their starter presets
 * (ADR-004 D2/D6). Labels are NOT here: the caller translates `key`/preset `id` at seed
 * time and the result is stored as data, so the user can rename and edit them later.
 */
export interface PresetTemplate {
  readonly id: string;
  readonly type: NodeType;
  readonly kind?: string;
  readonly defaults?: Readonly<Record<string, unknown>>;
}

export interface RootSpaceTemplate {
  /** Stable key: drives the icon, the translated title and the deterministic id. */
  readonly key: string;
  readonly presets: readonly PresetTemplate[];
}

export const ROOT_SPACES: readonly RootSpaceTemplate[] = [
  {
    key: 'personalDevelopment',
    presets: [
      { id: 'goal', type: NodeType.TASK, defaults: { priority: 3 } },
      { id: 'course', type: NodeType.EVENT, kind: 'class' },
      { id: 'reflection', type: NodeType.NOTE },
    ],
  },
  {
    key: 'professionalDashboard',
    presets: [
      { id: 'task', type: NodeType.TASK },
      { id: 'meeting', type: NodeType.EVENT, kind: 'meeting' },
      { id: 'document', type: NodeType.DOCUMENT },
      { id: 'project', type: NodeType.SPACE, kind: 'project' },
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
    key: 'health',
    presets: [
      { id: 'appointment', type: NodeType.EVENT, kind: 'appointment', defaults: { priority: 4 } },
      { id: 'medication', type: NodeType.TASK, kind: 'checklist' },
    ],
  },
  {
    key: 'exercises',
    presets: [
      { id: 'workout', type: NodeType.EVENT, kind: 'class' },
      { id: 'routine', type: NodeType.TASK, kind: 'checklist' },
    ],
  },
  {
    key: 'homeAndChores',
    presets: [
      { id: 'shoppingList', type: NodeType.TASK, kind: 'checklist' },
      { id: 'chore', type: NodeType.TASK },
      { id: 'program', type: NodeType.SPACE, kind: 'program' },
    ],
  },
  {
    key: 'dayToDayLife',
    presets: [
      { id: 'reminder', type: NodeType.TASK },
      { id: 'commitment', type: NodeType.EVENT, kind: 'appointment' },
      { id: 'note', type: NodeType.NOTE },
    ],
  },
];
