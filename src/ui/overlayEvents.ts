/**
 * Interface laid over the 3D scene (drei <Html>: the Trail menu, the options around a card) lives
 * INSIDE the element that feeds pointer events to the scene. Without isolation a tap on a menu
 * bubbled into the scene, hit nothing in 3D, counted as a "tap on empty space" and deselected the
 * card (the Trail menu vanished before it could open on touch). React's stopPropagation runs too
 * late (React listens at the root, above the scene's element), so these are native listeners on
 * the overlay itself, which run first.
 *
 * Used as a CALLBACK ref: drei renders <Html> content in a separate React root, mounted after the
 * parent's effects run, so an effect would find the ref still empty. A callback ref runs the moment
 * the element exists, and its returned cleanup runs when it goes (React 19).
 */
const SCENE_EVENTS = [
  'pointerdown',
  'pointerup',
  'pointermove',
  'pointercancel',
  'click',
  'dblclick',
  'contextmenu',
  'wheel',
] as const;

const stop = (e: Event) => e.stopPropagation();

/**
 * drei mounts the overlay in its own React root, whose listeners sit on the overlay's container:
 * the element placed inside the scene's event source, next to (not around) the canvas. Stopping
 * events BELOW it would also hide them from React (buttons dead); stopping them ABOVE it is worse:
 * the scene would still see them, and stopping at the document level starves listeners that live
 * there (the camera controls follow a drag on the document: the camera froze whenever the options
 * or the Trail were on screen). So the stop goes exactly ON that container, after React's own
 * listener: React handles the event, the scene never sees it, nothing above is touched.
 */
export function overlayContainer(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement = el;
  while (node.parentElement) {
    // the scene's event source holds the canvas somewhere inside it
    if (node.parentElement.querySelector('canvas')) return node;
    node = node.parentElement;
  }
  return null; // not mounted inside the scene (yet): never stop events at the document level
}

export function isolateFromScene(el: HTMLElement | null): (() => void) | undefined {
  if (!el) return undefined;
  let host: HTMLElement | null = null;
  let tries = 0;
  let frame = 0;
  const attach = () => {
    host = overlayContainer(el);
    if (host && !host.querySelector('canvas')) {
      for (const type of SCENE_EVENTS) host.addEventListener(type, stop);
      return;
    }
    host = null;
    // drei may append its container a moment after the content renders: try again shortly
    if (++tries < 30) frame = requestAnimationFrame(attach);
  };
  attach();
  return () => {
    cancelAnimationFrame(frame);
    if (host) for (const type of SCENE_EVENTS) host.removeEventListener(type, stop);
  };
}
