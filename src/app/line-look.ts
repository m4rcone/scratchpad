/**
 * What a whole line looks like, which highlighting its words cannot say: a
 * heading's size, a code block's ground, its number in the margin, and how
 * far a wrapped list item hangs, so its second row starts under its text and
 * not under its marker. Only the lines on screen are drawn.
 */
import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { parseLine } from './syntax.ts';

/** Past this a narrow window would have no room left for the text. */
const MAX_HANG = 16;

/** The columns a line's lead takes: its quote, indent, marker and task box. */
export function hangOf(line: string): number {
  const { rest, marker, quote, indent } = parseLine(line);
  if (!rest || (!marker && !quote && !indent)) return 0;
  let columns = 0;
  for (const char of line.slice(0, line.length - rest.length))
    columns += char === '\t' ? 2 - (columns % 2) : 1;
  return columns <= MAX_HANG ? columns : 0;
}

function draw(view: EditorView, numbered: boolean): DecorationSet {
  const { state } = view;
  const { doc } = state;
  const caret = doc.lineAt(state.selection.main.head).number;
  const builder = new RangeSetBuilder<Decoration>();
  // A very long line is on screen in pieces, and is drawn once.
  let next = 0;
  for (const { from, to } of view.visibleRanges) {
    const kinds = new Map<number, string>();
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name);
        const code = node.name === 'FencedCode' || node.name === 'CodeBlock';
        if (!heading && !code) return;
        const first = doc.lineAt(node.from).number;
        const last = doc.lineAt(node.to).number;
        const bottom = Math.min(last, doc.lineAt(to).number);
        for (let n = Math.max(first, doc.lineAt(from).number); n <= bottom; n++) {
          const ends = `${n === first ? ' is-first' : ''}${n === last ? ' is-last' : ''}`;
          kinds.set(n, heading ? `md-h${heading[1]}` : `md-block${ends}`);
        }
        return false;
      },
    });
    for (let at = Math.max(from, next); at <= to;) {
      const line = doc.lineAt(at);
      const kind = kinds.get(line.number);
      const attributes: Record<string, string> = {};
      const classes = kind ? [kind] : [];
      if (numbered) {
        attributes['data-line'] = String(line.number);
        if (line.number === caret) classes.push('is-current');
      }
      if (kind?.startsWith('md-block')) attributes.spellcheck = 'false';
      const hang = kind ? 0 : hangOf(line.text);
      if (hang) {
        classes.push('md-hang');
        attributes.style = `--hang:${hang}ch`;
      }
      if (classes.length) attributes.class = classes.join(' ');
      if (Object.keys(attributes).length)
        builder.add(line.from, line.from, Decoration.line({ attributes }));
      next = at = line.to + 1;
    }
  }
  return builder.finish();
}

/**
 * The digits the margin makes room for. Three at least: a draft growing past
 * nine lines, or ninety-nine, must not push its own text aside.
 */
const digits = EditorView.contentAttributes.compute(['doc'], ({ doc }) => ({
  style: `--digits:${Math.max(3, String(doc.lines).length)}`,
}));

export const lineLook = (numbered: boolean) => [
  numbered ? digits : [],
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = draw(view, numbered);
      }
      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          (numbered && update.selectionSet) ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        )
          this.decorations = draw(update.view, numbered);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  ),
];
