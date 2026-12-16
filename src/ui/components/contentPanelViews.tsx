import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { GraphNode } from '../../domain/model/GraphNode';
import { decodeInk, withInk, type InkStroke } from '../../domain/model/Ink';
import { defaultKind, fieldsFor, kindOf, toFormValues } from '../../domain/model/NodeFields';
import type { ContentPanelId } from '../panel/contentPanels';
import { TYPE_COLORS } from '../nodeIcons';
import { useGraphStore } from '../store/graphStore';
import { HandwritingPad, InkView } from './HandwritingPad';

/**
 * What each content panel (ui/panel/contentPanels.ts) looks like: `Full` is the panel in the
 * sheet (interactive), `Preview` its side card in the carousel (a glance, never interactive).
 * The details panel's `Full` is the sheet's own form (NodeDetailPanel), so it has none here.
 */
interface PanelView {
  readonly Full?: (props: { node: GraphNode }) => ReactNode;
  readonly Preview: (props: { node: GraphNode }) => ReactNode;
}

/** How long the pad waits after the last stroke before saving (ms): one save per burst. */
const INK_SAVE_DELAY = 450;

/** Handwritten notes on any node: drawn on the pad, saved by themselves (no Save button). */
const HandwritingFull = memo(function HandwritingFull({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const updateNode = useGraphStore((s) => s.updateNode);
  const [initial] = useState(() => decodeInk(node.metadata.ink));
  const [state, setState] = useState<'idle' | 'pending' | 'saved'>('idle');
  const pending = useRef<readonly InkStroke[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /**
   * Saves run one after the other, each on the node as the store has it THEN: two saves in
   * flight together (Clear, then Undo) could finish in the wrong order and the older one win.
   */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const inFlight = useRef(0);

  const flush = useRef(() => {});
  flush.current = () => {
    clearTimeout(timer.current);
    const strokes = pending.current;
    if (!strokes) return;
    pending.current = null;
    const id = node.id;
    inFlight.current++;
    queue.current = queue.current
      .then(async () => {
        const n = useGraphStore.getState().nodes.find((x) => x.id === id);
        if (!n) return;
        await updateNode(id, {
          type: n.type,
          title: n.title,
          contentMarkdown: n.contentMarkdown,
          metadata: withInk(n.metadata, strokes),
        });
      })
      .catch(() => {})
      .then(() => {
        // "Saved" only once every queued save is done and nothing new waits
        if (--inFlight.current === 0 && !pending.current) setState('saved');
      });
  };
  // leaving the panel (or the node) never loses the last strokes
  useEffect(() => () => flush.current(), []);

  return (
    <section aria-label={t('panel.handwriting.title')} className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-slate-500">{t('panel.handwriting.hint')}</p>
        <span className="text-[11px] text-slate-500" aria-live="polite">
          {state === 'pending' ? t('panel.saving') : state === 'saved' ? t('detail.saved') : ''}
        </span>
      </div>
      <HandwritingPad
        value={initial}
        onChange={(strokes) => {
          pending.current = strokes;
          setState('pending');
          clearTimeout(timer.current);
          timer.current = setTimeout(() => flush.current(), INK_SAVE_DELAY);
        }}
      />
    </section>
  );
});

const HandwritingPreview = memo(function HandwritingPreview({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const ink = useMemo(() => decodeInk(node.metadata.ink), [node.metadata]);
  return ink.length ? (
    <InkView strokes={ink} label={t('ink.preview', { title: node.title })} />
  ) : (
    <span className="block text-sm text-slate-400">{t('panel.handwriting.empty')}</span>
  );
});

const DetailsPreview = memo(function DetailsPreview({ node }: { node: GraphNode }) {
  const { t } = useTranslation();
  const kind = kindOf(node.type, node.metadata);
  const values = toFormValues(node.type, node.metadata);
  const filled = fieldsFor(node.type, kind)
    .filter((f) => f.kind !== 'list' && f.kind !== 'items' && (values[f.key] ?? '').trim())
    .slice(0, 5);
  return (
    <span className="flex flex-col gap-2">
      <span className="flex items-center gap-2 text-xs text-slate-400">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TYPE_COLORS[node.type] }} aria-hidden />
        {t(`nodeType.${node.type}`)}
        {kind !== defaultKind(node.type) && <span>· {t(`kind.${kind}`)}</span>}
      </span>
      <span className="line-clamp-2 text-lg font-semibold leading-snug text-slate-50">{node.title}</span>
      {filled.map((f) => (
        <span key={f.key} className="text-xs text-slate-400">
          {t(`field.${f.key}`)}: <span className="text-slate-300">{values[f.key]}</span>
        </span>
      ))}
      {node.contentMarkdown && (
        <span className="line-clamp-5 whitespace-pre-line text-sm leading-relaxed text-slate-300">{node.contentMarkdown}</span>
      )}
    </span>
  );
});

/** A planned panel: its place is ready, the feature is not (hidden in CONTENT_PANELS until then). */
function planned(id: ContentPanelId, icon: string): PanelView {
  const Soon = ({ big }: { big?: boolean }) => {
    const { t } = useTranslation();
    return (
      <span className={`flex flex-col items-start gap-2 ${big ? 'py-6' : ''}`}>
        <span className="text-3xl" aria-hidden>
          {icon}
        </span>
        <span className="text-sm text-slate-300">{t(`panel.${id}.soon`)}</span>
      </span>
    );
  };
  return { Full: () => <Soon big />, Preview: () => <Soon /> };
}

export const PANEL_VIEWS: Readonly<Record<ContentPanelId, PanelView>> = {
  details: { Preview: ({ node }) => <DetailsPreview node={node} /> },
  handwriting: { Full: ({ node }) => <HandwritingFull node={node} />, Preview: ({ node }) => <HandwritingPreview node={node} /> },
  recordings: planned('recordings', '🎙'),
  agentChat: planned('agentChat', '💬'),
};
