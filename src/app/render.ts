/**
 * How markdown renders, and the only place that decides it; what the app
 * reads from the text by hand is `syntax.ts`. The draft comes out as a list of
 * blocks, one for each top-level element, so the preview redraws the ones that
 * changed and leaves the rest — a diagram, a scrolled table — alone.
 */
import { toHtml } from 'hast-util-to-html';
import rehypeHighlight from 'rehype-highlight';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkBreaks from 'remark-breaks';
import remarkGemoji from 'remark-gemoji';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { callouts } from './callouts.ts';
import { strictDollars } from './dollars.ts';
import { imagePlaceholders } from './images.ts';
import type { HastNode } from './images.ts';
import { blankFrontMatter } from './syntax.ts';
import { enableTaskBoxes } from './tasks.ts';
import { markHeadings } from './toc.ts';

/**
 * GitHub's rules: of the classes, only the ones markdown itself writes — a code
 * block's language, a task list, the footnotes — and here the two that tell
 * maths apart. Any other comes from HTML in the draft, where a pasted
 * `class="panel"` would take the look and the place of the app's own.
 */
const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [['className', /^language-./, 'math-inline', 'math-display'] as never],
  },
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  // `R$ 600` stays money; `$x$` is still maths.
  .use(strictDollars as never)
  .use(remarkBreaks)
  .use(remarkGemoji)
  // The sanitizer prefixes every id; twice would break the footnotes' links.
  .use(remarkRehype, { allowDangerousHtml: true, clobberPrefix: '' })
  .use(rehypeRaw)
  .use(rehypeSanitize, schema)
  // After the sanitizer: what these write is the app's, and stays.
  .use(() => (tree: unknown) => {
    const root = tree as HastNode;
    imagePlaceholders(root);
    callouts(root);
    enableTaskBoxes(root);
    markHeadings(root);
  })
  .use(rehypeHighlight, { plainText: ['mermaid', 'math'] });

export interface Block {
  html: string;
  /** Where its markdown starts; `null` for one with no source of its own. */
  at: number | null;
  /**
   * The offsets its headings and task boxes carry, in their order. Kept out
   * of the HTML: every keystroke moves them in all the blocks below it, and
   * would make each one look changed.
   */
  marks: number[];
}

/** The attributes that carry an offset into the text, as hast names them. */
const OFFSETS = ['dataHeadingAt', 'dataTaskAt'];

function takeMarks(node: HastNode, marks: number[]): void {
  for (const name of OFFSETS) {
    const at = node.properties?.[name];
    if (typeof at !== 'number') continue;
    marks.push(at);
    node.properties![name] = '';
  }
  node.children?.forEach((child) => takeMarks(child, marks));
}

export function renderBlocks(text: string): Block[] {
  const tree = processor.runSync(processor.parse(blankFrontMatter(text))) as HastNode;
  const blocks: Block[] = [];
  for (const child of tree.children ?? []) {
    if (child.type === 'text' && !child.value?.trim()) continue;
    const marks: number[] = [];
    takeMarks(child, marks);
    blocks.push({
      html: toHtml(child as never),
      at: child.position?.start.offset ?? null,
      marks,
    });
  }
  return blocks;
}
