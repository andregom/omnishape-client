import { memo, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { decodeInk } from '../../domain/model/Ink';
import { defaultKind, fieldsFor, kindOf, toFormValues } from '../../domain/model/NodeFields';
import { TYPE_COLORS } from '../nodeIcons';
import { useGraphStore } from '../store/graphStore';
import { InkView } from './HandwritingPad';

/**
 * A node's own page (route `#/node/<id>`, ui/route.ts): the node read in full, away from the
 * scene. Simple on purpose: it is the destination the carousel and the sheet point to, ready to
 * grow (long notes, attachments, history). Back (button, Esc or the browser's Back) returns to
 * the space; "Edit in the space" goes back with the node selected and its sheet at the front.
 */
export const NodePage = memo(function NodePage() {
  const { t } = useTranslation();
  const id = useGraphStore((s) => s.pageNodeId);
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const close = useGraphStore((s) => s.closeNodePage);
  const open = useGraphStore((s) => s.openNodePage);
  const followTrail = useGraphStore((s) => s.followTrail);
  const bringPanelForward = useGraphStore((s) => s.bringPanelForward);
  const backRef = useRef<HTMLButtonElement>(null);

  const node = useMemo(() => nodes.find((n) => n.id === id && !n.deleted) ?? null, [nodes, id]);
  const kind = node ? kindOf(node.type, node.metadata) : null;
  // handwritten notes may be on any node (a content panel, ADR-006 I8)
  const ink = useMemo(() => (node ? decodeInk(node.metadata.ink) : []), [node]);
  const fields = useMemo(() => {
    if (!node) return [];
    const values = toFormValues(node.type, node.metadata);
    return fieldsFor(node.type, kind ?? undefined)
      .filter((f) => f.kind !== 'list' && f.kind !== 'items' && (values[f.key] ?? '').trim())
      .map((f) => ({ key: f.key, value: values[f.key] }));
  }, [node, kind]);
  const links = useMemo(
    () =>
      node
        ? edges
            .filter((e) => !e.deleted && (e.sourceId === node.id || e.targetId === node.id))
            .map((e) => {
              const otherId = e.sourceId === node.id ? e.targetId : e.sourceId;
              return { edge: e, other: nodes.find((n) => n.id === otherId && !n.deleted) };
            })
            .filter((l) => l.other)
        : [],
    [node, edges, nodes],
  );

  useEffect(() => {
    if (!id) return;
    backRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, close]);

  if (!id) return null;
  return (
    <section
      className="node-page absolute inset-0 z-40 overflow-y-auto"
      style={{ ['--tint' as string]: node ? TYPE_COLORS[node.type] : '#38bdf8' }}
      aria-label={t('page.label')}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5 px-5 py-6 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={backRef}
            type="button"
            onClick={close}
            className="min-h-11 rounded-lg px-3 text-sm text-slate-300 hover:bg-slate-800 hover:text-slate-100"
          >
            ← {t('page.back')}
          </button>
          {node && (
            <button
              type="button"
              onClick={() => {
                close();
                followTrail(node.id);
                bringPanelForward(true);
              }}
              className="ml-auto min-h-11 rounded-lg bg-sky-600/80 px-4 text-sm font-medium text-white hover:bg-sky-500"
            >
              {t('page.edit')}
            </button>
          )}
        </div>
        {!node ? (
          <p className="text-sm text-slate-400">{t('page.notFound')}</p>
        ) : (
          <article className="node-page-sheet flex flex-col gap-5 rounded-2xl p-6 sm:p-8">
            <header className="flex flex-col gap-2">
              <span className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-400">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: TYPE_COLORS[node.type] }} aria-hidden />
                {t(`nodeType.${node.type}`)}
                {kind && kind !== defaultKind(node.type) && <span className="normal-case">· {t(`kind.${kind}`)}</span>}
              </span>
              <h2 className="text-2xl font-semibold leading-tight text-slate-50 sm:text-3xl">{node.title}</h2>
            </header>
            {fields.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {fields.map((f) => (
                  <div key={f.key} className="contents">
                    <dt className="text-slate-500">{t(`field.${f.key}`)}</dt>
                    <dd className="text-slate-200">{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {ink.length > 0 && <InkView strokes={ink} label={t('ink.preview', { title: node.title })} />}
            {node.contentMarkdown ? (
              <p className="whitespace-pre-line text-base leading-relaxed text-slate-200">{node.contentMarkdown}</p>
            ) : (
              ink.length === 0 && <p className="text-sm text-slate-500">{t('page.empty')}</p>
            )}
            {links.length > 0 && (
              <section aria-label={t('links.title')} className="border-t border-slate-800 pt-4">
                <h3 className="mb-2 text-xs uppercase tracking-wide text-slate-500">{t('links.title')}</h3>
                <ul className="flex flex-wrap gap-2">
                  {links.map(({ edge, other }) => (
                    <li key={edge.id}>
                      <button
                        type="button"
                        onClick={() => open(other!.id)}
                        className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:border-slate-500"
                      >
                        {edge.sourceId === node.id ? '→' : '←'} {other!.title}
                        <span className="ml-2 text-xs text-slate-500">{t(`links.relation.${edge.relationType}`)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
        )}
      </div>
    </section>
  );
});
