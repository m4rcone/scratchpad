/**
 * When the preview is drawn, and how it keeps step with the source. It is
 * loaded and drawn only while it is on screen: hidden, a long draft would pay
 * for a page nobody sees after every pause in the typing.
 */
import type { Editor } from './editor.ts';
import type { Preview } from './preview.ts';

export interface Reader {
  /** The text changed: drawn again after a moment, sooner for a short one. */
  touch(): void;
  /** Another draft, or the view opening: drawn at once. */
  show(visible: boolean, theme: 'dark' | 'light'): Promise<void>;
  goToHeading(offset: number): void;
  setFraction(fraction: number): void;
  onFraction(handler: (fraction: number) => void): void;
}

export function createReader(
  pane: HTMLElement,
  editor: Editor,
  onTask: (at: number) => void,
  /** Whether both panes are on screen, and so scroll together. */
  isSplit: () => boolean,
): Reader {
  let preview: Preview | null = null;
  let loading: Promise<Preview> | null = null;
  let visible = false;
  let drawn: string | null = null;
  let timer: number | undefined;
  /** What the last drawing took: the pause before the next grows with it. */
  let cost = 0;
  /** The pane the writer is in; the other one follows it. */
  let leader: 'source' | 'preview' = 'source';
  const handlers: ((fraction: number) => void)[] = [];
  /** A position being put back is not the reader scrolling. */
  let restoring = false;

  function draw(): void {
    clearTimeout(timer);
    timer = undefined;
    if (!preview || !visible) return;
    const text = editor.getText();
    if (text === drawn) return;
    const start = performance.now();
    preview.update(text);
    // The first one also compiles the parser, and says nothing about the next.
    if (drawn !== null) cost = performance.now() - start;
    drawn = text;
    if (isSplit() && leader === 'source') follow();
  }

  function follow(): void {
    if (!preview || !isSplit()) return;
    const [from, to] = leader === 'source' ? [editor.pane, pane] : [pane, editor.pane];
    // At its end, the other goes to its own: the two are never as tall.
    if (from.scrollTop > 0 && from.scrollTop + from.clientHeight >= from.scrollHeight - 2)
      to.scrollTop = to.scrollHeight;
    else if (leader === 'source') preview.scrollToOffset(editor.topOffset());
    else editor.scrollToOffset(preview.topOffset());
  }

  for (const [el, side] of [
    [editor.pane, 'source'],
    [pane, 'preview'],
  ] as const) {
    for (const type of ['pointerenter', 'wheel', 'touchstart', 'focusin', 'keydown'])
      el.addEventListener(type, () => (leader = side), { passive: true });
    el.addEventListener(
      'scroll',
      () => {
        if (leader === side) follow();
      },
      { passive: true },
    );
  }

  pane.addEventListener(
    'scroll',
    () => {
      if (restoring || !visible || isSplit()) return;
      const range = pane.scrollHeight - pane.clientHeight;
      const part = range > 0 ? Math.round((pane.scrollTop / range) * 1e4) / 1e4 : 0;
      for (const handler of handlers) handler(part);
    },
    { passive: true },
  );

  return {
    touch() {
      if (!visible || !preview) return;
      clearTimeout(timer);
      timer = window.setTimeout(draw, Math.min(Math.max(cost * 2, 30), 800));
    },
    async show(on, theme) {
      visible = on;
      if (!on) return;
      loading ??= import('./preview.ts').then(({ createPreview }) =>
        createPreview(pane, theme, onTask),
      );
      preview = await loading;
      if (!visible) return;
      preview.setTheme(theme);
      draw();
    },
    goToHeading: (offset) => preview?.goToHeading(offset),
    setFraction(fraction) {
      restoring = true;
      pane.scrollTop = fraction * (pane.scrollHeight - pane.clientHeight);
      requestAnimationFrame(() => requestAnimationFrame(() => (restoring = false)));
    },
    onFraction: (handler) => handlers.push(handler),
  };
}
