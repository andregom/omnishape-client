import { useEffect } from 'react';
import { useGraphStore } from './store/graphStore';

/**
 * The app's one route so far: a node's own page, `#/node/<id>` (ROADMAP U.15). A hash route
 * works the same in the Tauri webview, the dev server and the static GitHub Pages demo (no
 * server rewrite needed), the browser's Back closes the page, and a reload or a shared link
 * opens it again. The store keeps `pageNodeId`; this module keeps the address in step with it.
 */
const PREFIX = '#/node/';

/** The page's history entry was pushed by the app in this visit (not a reload or a link). */
let pushed = false;

/** The node id a hash points at, or null (any other hash is the space). */
export function nodeIdFromHash(hash: string): string | null {
  if (!hash.startsWith(PREFIX)) return null;
  const id = decodeURIComponent(hash.slice(PREFIX.length)).trim();
  return id ? id : null;
}

export const hashForNode = (id: string): string => `${PREFIX}${encodeURIComponent(id)}`;

/** Two-way sync between the address and the store. Mounted once, by App. */
export function useNodeRoute(): void {
  const pageNodeId = useGraphStore((s) => s.pageNodeId);

  // address → store: on start (a reload, a shared link) and on Back / Forward
  useEffect(() => {
    const read = () => {
      const id = nodeIdFromHash(window.location.hash);
      const st = useGraphStore.getState();
      if (id) st.openNodePage(id);
      else {
        pushed = false; // Back already left the page's entry
        st.closeNodePage();
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  // store → address: opening pushes a history entry (Back closes the page); closing an entry the
  // app pushed steps back over it, so Forward and Back stay meaningful; a page that came from the
  // address itself (reload, shared link) is closed by clearing the hash in place
  useEffect(() => {
    const shown = nodeIdFromHash(window.location.hash);
    if (pageNodeId === shown) return;
    if (pageNodeId) {
      pushed = true;
      window.location.hash = hashForNode(pageNodeId);
    } else if (pushed) {
      pushed = false;
      history.back();
    } else {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [pageNodeId]);
}
