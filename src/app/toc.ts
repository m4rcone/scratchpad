/**
 * The draft's contents: its headings, read from the text, so the list is the
 * same in every view. The preview marks the headings it draws with the offset
 * their markdown starts at, which is how an entry finds its own there.
 */
import type { HastNode } from './images.ts';
import { frontMatterLines, parseLine, readFence } from './syntax.ts';

const HEADING = /^h[1-6]$/;

/** Runs after the sanitizer: the headings at the top level, told where they start. */
export function markHeadings(tree: HastNode): void {
  for (const child of tree.children ?? []) {
    if (child.type !== 'element' || !HEADING.test(child.tagName ?? '')) continue;
    if (!child.children?.length) continue;
    const at = child.position?.start.offset;
    if (at !== undefined) child.properties = { ...child.properties, dataHeadingAt: at };
  }
}

export interface Heading {
  level: number;
  title: string;
  /** Where its line starts in the text. */
  at: number;
}

/** Inline marks off, as a title reads: `**Plan** for [it](url)` is "Plan for it". */
const plain = (text: string) =>
  text
    .replace(/[ \t]+#+[ \t]*$/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|~~|`|\*)/g, '')
    .trim();

/** Every heading with text at the top level, outside code and front matter. */
export function outlineOf(text: string): Heading[] {
  const found: Heading[] = [];
  let at = 0;
  let left = frontMatterLines(text);
  let fence: string | null = null;
  for (const line of text.split('\n')) {
    const start = at;
    at += line.length + 1;
    if (left-- > 0) continue;
    const run = readFence(line);
    if (fence) {
      if (
        run &&
        !run.info.trim() &&
        run.run[0] === fence[0] &&
        run.run.length >= fence.length
      )
        fence = null;
      continue;
    }
    if (run) {
      fence = run.run;
      continue;
    }
    const { heading, quote, marker, indent, body } = parseLine(line);
    if (!heading || quote || marker || indent.length > 3) continue;
    const title = plain(body);
    if (title) found.push({ level: heading, title, at: start });
  }
  return found;
}
