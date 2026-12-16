import type { GraphNode } from '../../domain/model/GraphNode';

/**
 * The CONTENT PANELS of a node: the cards of the carousel in its sheet at the front (spec
 * visual-language §4, "Carrossel de conteúdos"). Each panel is one kind of content added to the
 * node: the information already filled in (the form), handwritten notes, and later recordings,
 * chats with agents...
 *
 * ── For developers: this list is THE switch. ──────────────────────────────────────────────────
 *  - `show: false` hides a panel everywhere (carousel, dots, keyboard), nothing else to touch;
 *  - the order here is the order in the carousel (the first one is where every sheet opens);
 *  - a new panel: add its id here and its view in `ui/components/contentPanelViews.tsx`
 *    (a test fails if a panel has no view), plus `panel.<id>.*` texts in both locales.
 * ────────────────────────────────────────────────────────────────────────────────────────────
 */
export const CONTENT_PANELS = [
  { id: 'details', show: true },
  { id: 'handwriting', show: true },
  // planned: placeholders ready, hidden until the feature exists
  { id: 'recordings', show: false },
  { id: 'agentChat', show: false },
] as const satisfies readonly { id: string; show: boolean }[];

export type ContentPanelId = (typeof CONTENT_PANELS)[number]['id'];

/** The first panel: the form with the node's information. Always shown (the sheet needs it). */
export const HOME_PANEL: ContentPanelId = 'details';

/**
 * Panels shown for a node, in carousel order. Pure, so the list can also be overridden in tests
 * (and, later, per node type or by a user preference) without touching the components.
 */
export function panelsFor(
  _node: GraphNode,
  list: readonly { readonly id: ContentPanelId; readonly show: boolean }[] = CONTENT_PANELS,
): ContentPanelId[] {
  const ids = list.filter((p) => p.show || p.id === HOME_PANEL).map((p) => p.id);
  return ids.includes(HOME_PANEL) ? ids : [HOME_PANEL, ...ids];
}
