import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useGraphStore } from '../store/graphStore';

/**
 * Screen-reader mirror of the WebGL canvas: node labels are drawn by three.js and do not
 * exist in the DOM. Visually hidden; also what E2E tests assert against.
 */
export const NodeA11yList = memo(function NodeA11yList() {
  const { t } = useTranslation();
  // what the canvas shows: the content of the current space
  const nodes = useGraphStore((s) => s.visibleNodes);

  return (
    <ul aria-label={t('a11y.nodeList')} className="sr-only">
      {nodes.map((n) => (
        <li key={n.id}>{n.title}</li>
      ))}
    </ul>
  );
});
