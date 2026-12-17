/**
 * The rendered page. Loaded the first time a preview is shown, with the
 * parser behind it, so a draft opened to be written costs none of it. KaTeX
 * and mermaid wait in turn for a draft that has a formula or a diagram.
 *
 * A redraw replaces only the blocks whose HTML changed (`render.ts`).
 */
import 'katex/dist/katex.min.css';
import '../pad/preview.css';
import { renderBlocks } from './render.ts';
import type { Block } from './render.ts';
import { strings } from './strings.ts';

export interface Preview {
  update(text: string): void;
  setTheme(theme: 'dark' | 'light'): void;
  /** The source offset at the top of the view, and how to go to one. */
  topOffset(): number;
  scrollToOffset(offset: number): void;
  /** Brings the heading that starts at, or nearest, `offset` to the top. */
  goToHeading(offset: number): void;
}

/** A block on the page: what it was drawn from, and the element drawn. */
interface Drawn extends Block {
  node: HTMLElement;
}

const MARKED = '[data-heading-at], [data-task-at]';

function build(html: string): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html;
  const only = template.content.firstElementChild;
  const node = document.createElement('div');
  if (only instanceof HTMLElement && template.content.childNodes.length === 1) {
    if (only.tagName !== 'PRE') return only;
    // A code block is wrapped to carry its copy button: inside the `pre`,
    // which scrolls sideways, the button would go with a long line.
    const code = only.querySelector('code');
    if (code?.classList.contains('language-mermaid')) {
      node.className = 'diagram';
      node.dataset.source = code.textContent ?? '';
      return node;
    }
    node.append(only);
    if (!code?.classList.contains('math-display')) addCopy(node);
    return node;
  }
  node.append(template.content);
  return node;
}

function addCopy(block: HTMLElement): void {
  block.className = 'code-block';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'code-copy';
  button.textContent = strings.copyCode;
  // Every block's button reads "Copy"; a screen reader needs to know what.
  button.setAttribute('aria-label', strings.copyCodeLabel);
  block.append(button);
}

/** Code blocks inside a list or a quote get what the top-level ones get. */
function dressNested(node: HTMLElement): void {
  for (const pre of node.querySelectorAll('pre')) {
    if (pre.closest('.code-block') || pre.querySelector('.math-display')) continue;
    pre.replaceWith(build(pre.outerHTML));
  }
}

function writeMarks({ node, marks }: Drawn): void {
  const carriers = [...node.querySelectorAll<HTMLElement>(MARKED)];
  if (node.matches(MARKED)) carriers.unshift(node);
  carriers.forEach((el, i) => {
    const at = String(marks[i] ?? '');
    if (el.dataset.headingAt !== undefined) el.dataset.headingAt = at;
    else el.dataset.taskAt = at;
  });
}

let diagrams = 0;

export function createPreview(
  pane: HTMLElement,
  initialTheme: 'dark' | 'light',
  onTask: (at: number) => void,
): Preview {
  const body = document.createElement('article');
  body.className = 'markdown-body';
  pane.append(body);

  let theme = initialTheme;
  let drawn: Drawn[] = [];
  let length = 0;

  async function drawMaths(nodes: HTMLElement[]): Promise<void> {
    const found = nodes.flatMap((node) => [
      ...node.querySelectorAll<HTMLElement>('code.math-inline, code.math-display'),
    ]);
    if (!found.length) return;
    const { default: katex } = await import('katex');
    for (const code of found) {
      const displayMode = code.classList.contains('math-display');
      const out = document.createElement(displayMode ? 'div' : 'span');
      katex.render(code.textContent ?? '', out, { displayMode, throwOnError: false });
      (displayMode ? code.parentElement! : code).replaceWith(out);
    }
  }

  /**
   * A diagram half typed is not one yet: the last good drawing stays, dimmed,
   * with one line on what is wrong, instead of mermaid's own error picture.
   */
  async function drawDiagrams(nodes: HTMLElement[]): Promise<void> {
    const found = nodes.flatMap((node) => [
      ...(node.matches('.diagram') ? [node] : []),
      ...node.querySelectorAll<HTMLElement>('.diagram'),
    ]);
    if (!found.length) return;
    const { default: mermaid } = await import('mermaid');
    const palette = theme;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      // Greys and flat shapes, like the page around them: mermaid's own default
      // is lilac and yellow, under a pale shadow that the dark ground shows up.
      theme: palette === 'dark' ? 'dark' : 'neutral',
      look: 'classic',
      fontFamily: getComputedStyle(body).fontFamily,
    });
    for (const node of found) {
      // Replaced, or the theme changed, while the ones before it were drawn.
      if (!node.isConnected || palette !== theme) continue;
      const id = `diagram-${++diagrams}`;
      try {
        const { svg } = await mermaid.render(id, node.dataset.source ?? '');
        node.innerHTML = svg;
        node.classList.remove('is-broken');
      } catch (error) {
        const [line = ''] = String((error as Error).message ?? error).split('\n');
        const first = line.replace(/:\s*$/, '.');
        node.classList.add('is-broken');
        node.querySelector('.diagram__error')?.remove();
        const note = document.createElement('p');
        note.className = 'diagram__error';
        note.textContent = strings.diagramError(first);
        node.append(note);
        // What mermaid measures in is left behind when it fails.
        document.getElementById(`d${id}`)?.remove();
      }
    }
  }

  pane.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const copy = target.closest<HTMLElement>('.code-copy');
    if (copy) {
      const code = copy.parentElement?.querySelector('pre')?.textContent ?? '';
      void navigator.clipboard.writeText(code).then(
        () => {
          copy.textContent = strings.codeCopied;
          setTimeout(() => (copy.textContent = strings.copyCode), 1500);
        },
        () => {
          /* clipboard denied: the code is still there to select by hand */
        },
      );
      return;
    }
    // A box ticked here is ticked in the text, and drawn again from there.
    const box = target.closest<HTMLElement>('input[data-task-at]');
    if (box) {
      event.preventDefault();
      onTask(Number(box.dataset.taskAt));
      return;
    }
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return;
    const href = anchor.getAttribute('href') ?? '';
    // Links outside get a tab of their own — set on the anchor rather than
    // opened by hand, so ⌘-click keeps meaning what it always does.
    if (!href.startsWith('#')) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      return;
    }
    // Links within the draft scroll it, and leave the page's URL alone.
    event.preventDefault();
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      /* a stray `%` in a hand-written link: look the fragment up as typed */
    }
    const to =
      body.querySelector<HTMLElement>(`[id="user-content-${CSS.escape(id)}"]`) ??
      body.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
    if (to) toTop(to);
  });

  /** By hand: `scrollIntoView` would scroll every clipped box around it too. */
  function toTop(target: HTMLElement): void {
    pane.scrollTop +=
      target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 20;
  }

  /** Where each block with a source stands: the two ways between the panes. */
  function stops(): { at: number; y: number }[] {
    const points = [{ at: 0, y: 0 }];
    for (const { at, node } of drawn) {
      if (at !== null && at > points[points.length - 1]!.at)
        points.push({ at, y: node.offsetTop });
    }
    points.push({ at: length + 1, y: pane.scrollHeight });
    return points;
  }
  function between(from: 'at' | 'y', to: 'at' | 'y', value: number): number {
    const points = stops();
    let i = points.findIndex((point) => point[from] > value);
    if (i < 1) i = i === 0 ? 1 : points.length - 1;
    const a = points[i - 1]!;
    const b = points[i]!;
    const part = (value - a[from]) / Math.max(b[from] - a[from], 1);
    return a[to] + Math.min(Math.max(part, 0), 1) * (b[to] - a[to]);
  }

  return {
    update(text) {
      length = text.length;
      // A box ticked from the keyboard is about to be drawn again, ticked.
      const focused = document.activeElement as HTMLElement | null;
      const ticked = focused?.dataset.taskAt;
      const next = renderBlocks(text);
      let head = 0;
      while (head < drawn.length && head < next.length) {
        if (drawn[head]!.html !== next[head]!.html) break;
        head++;
      }
      let tail = 0;
      while (tail < drawn.length - head && tail < next.length - head) {
        if (drawn[drawn.length - 1 - tail]!.html !== next[next.length - 1 - tail]!.html)
          break;
        tail++;
      }
      const old = drawn.slice(head, drawn.length - tail);
      const before = drawn[drawn.length - tail]?.node ?? null;
      const fresh = next.slice(head, next.length - tail).map((block, i) => {
        const node = build(block.html);
        dressNested(node);
        // The diagram being edited keeps its last drawing until the new one.
        const was = old[i]?.node;
        if (node.matches('.diagram') && was?.matches('.diagram'))
          node.append(...was.childNodes);
        return { ...block, node };
      });
      for (const { node } of old) node.remove();
      for (const { node } of fresh) body.insertBefore(node, before);
      drawn = next.map((block, i) => {
        if (i < head) return { ...block, node: drawn[i]!.node };
        if (i < next.length - tail) return fresh[i - head]!;
        return { ...block, node: drawn[drawn.length - (next.length - i)]!.node };
      });
      for (const block of drawn) if (block.marks.length) writeMarks(block);
      if (ticked && !focused!.isConnected)
        body
          .querySelector<HTMLElement>(`[data-task-at="${ticked}"]`)
          ?.focus({ preventScroll: true });
      const nodes = fresh.map(({ node }) => node);
      void drawMaths(nodes);
      void drawDiagrams(nodes);
    },
    // Mermaid draws its colours into the SVG, so a theme is a new drawing.
    setTheme(next) {
      if (next === theme) return;
      theme = next;
      void drawDiagrams(drawn.map(({ node }) => node));
    },
    topOffset: () => between('y', 'at', pane.scrollTop),
    scrollToOffset(offset) {
      pane.scrollTop = offset <= 0 ? 0 : between('at', 'y', offset);
    },
    goToHeading(offset) {
      const headings = [...body.querySelectorAll<HTMLElement>('[data-heading-at]')];
      const away = (el: HTMLElement) => Math.abs(Number(el.dataset.headingAt) - offset);
      const nearest = headings.sort((a, b) => away(a) - away(b))[0];
      if (nearest) toTop(nearest);
    },
  };
}
