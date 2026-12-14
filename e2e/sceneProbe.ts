import type { Locator, Page } from '@playwright/test';

/**
 * Shared helpers for the interaction E2E (mouse AND touch, same scenarios): read the real camera
 * of the 3D scene, and press things with either input.
 */
export type Input = 'mouse' | 'touch';

export type Cam = {
  pos: [number, number, number];
  target: [number, number, number];
  /** Screen position (px) of the node named `label`, when asked for. */
  card: [number, number] | null;
};

export async function camera(page: Page, label: string | null = null): Promise<Cam> {
  return page.evaluate(async (name) => {
    const url = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .find((n) => n.includes('@react-three_fiber.js'))!;
    const fiber = await import(url);
    const canvas = document.querySelector('canvas')!;
    const st = fiber._roots.get(canvas).store.getState();
    const c = st.camera;
    const t = st.controls.target;
    let card: [number, number] | null = null;
    if (name) {
      let text:
        | { parent: { parent: { getWorldPosition(v: unknown): { clone(): { project(cam: unknown): { x: number; y: number } } } } } }
        | undefined;
      st.scene.traverse((o: { text?: string }) => {
        if (o.text === name) text = o as never;
      });
      if (text) {
        const p = text.parent.parent.getWorldPosition(c.position.clone()).clone().project(c);
        const r = canvas.getBoundingClientRect();
        card = [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
      }
    }
    return { pos: [c.position.x, c.position.y, c.position.z], target: [t.x, t.y, t.z], card };
  }, label);
}

/**
 * What the 3D scene has drawn: card faces (0 while the scene is still suspended, e.g. waiting for
 * a font) and its texts (card names, relation labels), with how many troika has laid out.
 */
export async function sceneTexts(page: Page): Promise<{ faces: number; texts: number; synced: number }> {
  return page.evaluate(async () => {
    const out = { faces: 0, texts: 0, synced: 0 };
    const url = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .find((n) => n.includes('@react-three_fiber.js'));
    const canvas = document.querySelector('canvas');
    if (!url || !canvas) return out; // the scene is not up yet
    const root = (await import(url))._roots.get(canvas);
    if (!root) return out;
    const st = root.store.getState();
    st.scene.traverse((o: { isInstancedMesh?: boolean; renderOrder?: number; count?: number; text?: unknown; textRenderInfo?: unknown }) => {
      if (o.isInstancedMesh && o.renderOrder === 3) out.faces = o.count ?? 0; // the faces mesh (CardMeshes)
      if (typeof o.text === 'string') {
        out.texts++;
        if (o.textRenderInfo) out.synced++;
      }
    });
    return out;
  });
}

export const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Click (mouse) or tap (touch) at a point. */
export async function press(page: Page, input: Input, x: number, y: number): Promise<void> {
  if (input === 'mouse') await page.mouse.click(x, y);
  else await page.touchscreen.tap(x, y);
}

/** Click or tap an element at its centre, the way a person would (no synthetic DOM click). */
export async function pressEl(page: Page, input: Input, el: Locator): Promise<void> {
  // like a person: what is scrolled away (the bottom of the panel) is scrolled to first
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  if (!b) throw new Error('element has no box (hidden?)');
  await press(page, input, b.x + b.width / 2, b.y + b.height / 2);
}

/** Real touch events (CDP): each finger needs its own id, or two fingers are read as one. */
export async function touchApi(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (type: string, points: { x: number; y: number; id?: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points } as never);
}

/**
 * Screen point (CSS px) of a card, found the way the scene itself picks: a raycast from the
 * camera through a grid of screen points against the card faces. With `name`, the card whose
 * label is that name (the one nearest its label point); otherwise the one nearest the centre.
 * Waits until the card stops moving (cards glide out of the singularity, the focus glides).
 */
export async function cardPoint(page: Page, name: string | null = null): Promise<[number, number]> {
  const read = () =>
    page.evaluate(async (wanted) => {
      const url = performance
        .getEntriesByType('resource')
        .map((e) => e.name)
        .find((n) => n.includes('@react-three_fiber.js'))!;
      const fiber = await import(url);
      const canvas = document.querySelector('canvas')!;
      const st = fiber._roots.get(canvas).store.getState();
      const faces = st.internal.interaction.filter((o: { isInstancedMesh?: boolean }) => o.isInstancedMesh);
      const r = canvas.getBoundingClientRect();
      // aim: the label of the wanted card (projected), or the centre of the canvas
      let aim: [number, number] = [r.left + r.width / 2, r.top + r.height / 2];
      if (wanted) {
        let text: { parent: { parent: { getWorldPosition(v: unknown): { project(c: unknown): { x: number; y: number } } } } } | undefined;
        st.scene.traverse((o: { text?: string }) => {
          if (o.text === wanted) text = o as never;
        });
        if (!text) return null;
        const p = text.parent.parent.getWorldPosition(st.camera.position.clone()).project(st.camera);
        aim = [r.left + ((p.x + 1) / 2) * r.width, r.top + ((1 - p.y) / 2) * r.height];
      }
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let y = r.top + 6; y < r.bottom; y += 12) {
        for (let x = r.left + 6; x < r.right; x += 12) {
          st.raycaster.setFromCamera({ x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 }, st.camera);
          // the first interactive hit must be a card face (nothing in front of it)
          const hit = st.raycaster.intersectObjects(st.internal.interaction, false)[0];
          if (!hit || !faces.includes(hit.object)) continue;
          const d = Math.hypot(x - aim[0], y - aim[1]);
          if (d < bestD) {
            bestD = d;
            best = [x, y];
          }
        }
      }
      return best;
    }, name);
  let last: [number, number] | null = null;
  for (let i = 0; i < 40; i++) {
    const now = await read();
    if (now && last && Math.hypot(now[0] - last[0], now[1] - last[1]) < 3) return now;
    last = now;
    await page.waitForTimeout(250);
  }
  if (!last) throw new Error(`no card found on screen${name ? ` for "${name}"` : ''}`);
  return last;
}
