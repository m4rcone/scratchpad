/**
 * The formats and the list keys, as commands over the editor. What each one
 * does to the text is in `format.ts` and `lists.ts`, which are pure; here
 * positions are translated and one transaction is made of it, so one undo
 * takes it back.
 */
import { EditorSelection } from '@codemirror/state';
import type { ChangeSpec, EditorState, Text } from '@codemirror/state';
import { insertNewlineKeepIndent, isolateHistory, redo } from '@codemirror/commands';
import { insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { Command, KeyBinding } from '@codemirror/view';
import {
  applyLineAction,
  blockAt,
  fenceSpan,
  ordered,
  trimLineBreak,
  wrapSpan,
} from './format.ts';
import type { Edit, LineAction, Pos } from './format.ts';
import { nestingIndent, outdentEmptyItem, pastedOver, unnestingIndent } from './lists.ts';
import { strings } from './strings.ts';
import { parseLine } from './syntax.ts';

const posOf = (doc: Text, offset: number): Pos => {
  const line = doc.lineAt(offset);
  return { line: line.number - 1, ch: offset - line.from };
};
const offsetOf = (doc: Text, { line, ch }: Pos) => doc.line(line + 1).from + ch;
const linesOf = (state: EditorState) => state.doc.toString().split('\n');

/**
 * Edits as one step, then each one's selection, moved by the edits before it.
 * Overlapping edits — two carets in one word — keep the first.
 */
function apply(view: EditorView, edits: Edit[]): void {
  const { doc } = view.state;
  const sorted = edits
    .map((edit) => ({
      from: offsetOf(doc, edit.from),
      to: offsetOf(doc, edit.to),
      insert: edit.text,
      edit,
    }))
    .sort((a, b) => a.from - b.from);
  const kept: typeof sorted = [];
  for (const item of sorted) {
    const last = kept[kept.length - 1];
    if (!last || item.from >= last.to) kept.push(item);
  }
  if (!kept.length) return;
  let shift = 0;
  const ranges = kept.map(({ from, to, insert, edit }) => {
    const start = from + shift;
    shift += insert.length - (to - from);
    return EditorSelection.range(start + edit.anchor, start + edit.head);
  });
  view.dispatch({
    changes: kept.map(({ from, to, insert }) => ({ from, to, insert })),
    selection: EditorSelection.create(ranges, ranges.length - 1),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
    scrollIntoView: true,
  });
}

/** Bold, italic, code: markers around the word, the selection or each line. */
const wrap =
  (open: string, close = open): Command =>
  (view) => {
    const { state } = view;
    const lines = linesOf(state);
    const placeholder = strings.formatPlaceholders[open] ?? strings.formatPlaceholder;
    const edits = state.selection.ranges.map((range) => {
      const span = ordered(posOf(state.doc, range.anchor), posOf(state.doc, range.head));
      if (!range.empty) return wrapSpan(lines, span, open, close, placeholder);
      const word = state.wordAt(range.head);
      const found = word
        ? { from: posOf(state.doc, word.from), to: posOf(state.doc, word.to) }
        : span;
      return wrapSpan(lines, found, open, close, placeholder, span.from);
    });
    apply(
      view,
      edits.filter((edit): edit is Edit => edit !== null),
    );
    return true;
  };

/** A link around text leaves its address selected: it is what is missing. */
const link: Command = (view) => {
  wrap('[', '](url)')(view);
  const { main } = view.state.selection;
  const tail = view.state.sliceDoc(main.to, main.to + 6);
  const placeholder = strings.formatPlaceholders['['];
  if (tail === '](url)' && view.state.sliceDoc(main.from, main.to) !== placeholder) {
    view.dispatch({ selection: { anchor: main.to + 2, head: main.to + 5 } });
  }
  return true;
};

/**
 * Text with a backtick in it needs a longer run around it to be code:
 * ``a`b``. Run again on the same text, it comes off.
 */
const inlineCode: Command = (view) => {
  const { state } = view;
  const { from, to } = state.selection.main;
  const text = state.sliceDoc(from, to);
  const runs = /^`.*`$|\n/.test(text) ? null : text.match(/`+/g);
  if (!runs || state.selection.ranges.length > 1) return wrap('`')(view);
  const run = '`'.repeat(Math.max(...runs.map((each) => each.length)) + 1);
  const open = /^`|`$/.test(text) ? `${run} ` : run;
  const close = [...open].reverse().join('');
  const start = from - open.length;
  const on =
    start >= 0 &&
    state.sliceDoc(start, from) === open &&
    state.sliceDoc(to, to + close.length) === close;
  const edit = on
    ? { from: start, to: to + close.length, text, anchor: 0, head: text.length }
    : {
        from,
        to,
        text: open + text + close,
        anchor: open.length,
        head: open.length + text.length,
      };
  apply(view, [
    { ...edit, from: posOf(state.doc, edit.from), to: posOf(state.doc, edit.to) },
  ]);
  return true;
};

const lineFormat =
  (action: LineAction): Command =>
  (view) => {
    const { state } = view;
    const lines = linesOf(state);
    // The lines each selection covers, merged where two selections share one.
    const blocks: [number, number][] = [];
    for (const range of state.selection.ranges) {
      const { from, to } = trimLineBreak(
        lines,
        ordered(posOf(state.doc, range.from), posOf(state.doc, range.to)),
      );
      const last = blocks[blocks.length - 1];
      if (last && from.line <= last[1]) last[1] = Math.max(last[1], to.line);
      else blocks.push([from.line, to.line]);
    }
    // A bare caret stays where it is in the text, instead of selecting a line.
    const caret = state.selection.main.empty ? state.selection.main.head : null;
    apply(
      view,
      blocks.map(([first, last]) => {
        const block = lines.slice(first, last + 1);
        const text = applyLineAction(action, block).join('\n');
        const end = { line: last, ch: lines[last]!.length };
        const fromEnd = caret === null ? 0 : offsetOf(state.doc, end) - caret;
        const head = Math.max(0, text.length - fromEnd);
        return {
          from: { line: first, ch: 0 },
          to: end,
          text,
          anchor: caret === null ? 0 : head,
          head: caret === null ? text.length : head,
        };
      }),
    );
    return true;
  };

/** A block of its own at the caret; `select` is the part of it to type over. */
function insertBlock(view: EditorView, content: string, select: string | number): void {
  const { state } = view;
  const at = blockAt(
    linesOf(state),
    posOf(state.doc, state.selection.main.head).line,
    content,
  );
  const start = at.text.indexOf(content);
  const from = start + (typeof select === 'number' ? select : content.indexOf(select));
  const to = from + (typeof select === 'number' ? 0 : select.length);
  apply(view, [{ from: at.at, to: at.at, text: at.text, anchor: from, head: to }]);
}

const codeBlock: Command = (view) => {
  const { state } = view;
  const { main } = state.selection;
  if (!main.empty) {
    const span = ordered(posOf(state.doc, main.from), posOf(state.doc, main.to));
    const fenced = fenceSpan(linesOf(state), span, '```\n```');
    if (fenced) {
      // After the opening fence, where the language goes.
      const at = fenced.edit.text.indexOf('\n');
      apply(view, [{ ...fenced.edit, anchor: at, head: at }]);
      return true;
    }
  }
  insertBlock(view, '```\n\n```', 4);
  return true;
};

const table: Command = (view) => {
  const name = strings.tableColumn;
  insertBlock(view, `| ${name} | ${name} |\n| --- | --- |\n|  |  |`, name);
  return true;
};

const formula: Command = (view) => {
  const { state } = view;
  const { main } = state.selection;
  const inline = !main.empty && !state.sliceDoc(main.from, main.to).includes('\n');
  if (inline) return wrap('$')(view);
  insertBlock(view, '$$\n\n$$', 3);
  return true;
};

const diagram: Command = (view) => {
  insertBlock(
    view,
    '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```',
    'A[Start] --> B[End]',
  );
  return true;
};

export interface Format {
  id: string;
  label: string;
  /** As CodeMirror writes it, `Mod-b`; `''` for none. */
  chord: string;
  run: Command;
}

/** The formatting menu, in its order; those with a chord are keys as well. */
export const FORMATS: Format[] = [
  {
    id: 'h1',
    label: strings.heading(1),
    chord: '',
    run: lineFormat({ kind: 'heading', level: 1 }),
  },
  {
    id: 'h2',
    label: strings.heading(2),
    chord: '',
    run: lineFormat({ kind: 'heading', level: 2 }),
  },
  {
    id: 'h3',
    label: strings.heading(3),
    chord: '',
    run: lineFormat({ kind: 'heading', level: 3 }),
  },
  { id: 'bold', label: strings.formats.bold, chord: 'Mod-b', run: wrap('**') },
  { id: 'italic', label: strings.formats.italic, chord: 'Mod-i', run: wrap('*') },
  { id: 'strike', label: strings.formats.strike, chord: 'Shift-Mod-x', run: wrap('~~') },
  { id: 'code', label: strings.formats.code, chord: 'Shift-Mod-k', run: inlineCode },
  { id: 'link', label: strings.formats.link, chord: 'Mod-k', run: link },
  {
    id: 'bullet',
    label: strings.formats.bullet,
    chord: 'Shift-Mod-u',
    run: lineFormat({ kind: 'bullet' }),
  },
  {
    id: 'ordered',
    label: strings.formats.ordered,
    chord: 'Shift-Mod-o',
    run: lineFormat({ kind: 'ordered' }),
  },
  {
    id: 'task',
    label: strings.formats.task,
    chord: '',
    run: lineFormat({ kind: 'task' }),
  },
  {
    id: 'quote',
    label: strings.formats.quote,
    chord: '',
    run: lineFormat({ kind: 'quote' }),
  },
  { id: 'fence', label: strings.formats.fence, chord: 'Shift-Mod-c', run: codeBlock },
  { id: 'table', label: strings.formats.table, chord: '', run: table },
  { id: 'formula', label: strings.formats.formula, chord: '', run: formula },
  { id: 'diagram', label: strings.formats.diagram, chord: '', run: diagram },
];

// ---------- lists ----------

/** Whether the editor read this offset as inside `name`, or a node of that kind. */
function inside(state: EditorState, at: number, name: RegExp): boolean {
  for (
    let node = syntaxTree(state).resolveInner(at, 1) as ReturnType<
      ReturnType<typeof syntaxTree>['resolveInner']
    > | null;
    node;
    node = node.parent
  ) {
    if (name.test(node.name)) return true;
  }
  return false;
}

const CODE = /^(FencedCode|CodeBlock|Frontmatter)$/i;

/** Whether the line is a list item, and not one inside a code block. */
function isItem(state: EditorState, line: number): boolean {
  const { from, text } = state.doc.line(line + 1);
  const parts = parseLine(text);
  if (parts.marker === null) return false;
  const marker = from + parts.quote.length + parts.indent.length;
  return !inside(state, marker, CODE) && inside(state, marker, /^ListItem$/);
}

const continueMarkup = insertNewlineContinueMarkupCommand({ nonTightLists: false });

/**
 * Enter continues the list or the quote. On an empty item it steps out: one
 * level when the item is nested, and out of the list when it is not, with an
 * empty line after it, or what is typed next would still be the last item's.
 */
const enter: Command = (view) => {
  const { state } = view;
  const { main } = state.selection;
  if (main.empty && state.selection.ranges.length === 1) {
    const line = state.doc.lineAt(main.head);
    const parts = parseLine(line.text);
    const atEnd = main.head === line.to;
    const empty = !parts.rest.trim();
    if (atEnd && empty && isItem(state, line.number - 1)) {
      const first = Math.max(1, line.number - 200);
      const lines = state.sliceDoc(state.doc.line(first).from, line.to).split('\n');
      const next = outdentEmptyItem(lines, lines.length - 1) ?? `${parts.quote}\n`;
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: next },
        selection: { anchor: line.from + next.length },
        userEvent: 'input',
        scrollIntoView: true,
      });
      return true;
    }
    if (
      atEnd &&
      empty &&
      parts.quote &&
      !parts.marker &&
      !inside(state, line.from, CODE)
    ) {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: '\n' },
        selection: { anchor: line.from + 1 },
        userEvent: 'input',
        scrollIntoView: true,
      });
      return true;
    }
  }
  return continueMarkup(view) || insertNewlineKeepIndent(view);
};

/**
 * Tab nests list items and moves selected lines in; anywhere else it writes
 * two spaces. Shift-tab takes them back out.
 */
const shiftLines =
  (out: boolean): Command =>
  (view) => {
    const { state } = view;
    const lines = linesOf(state);
    const changes: ChangeSpec[] = [];
    const seen = new Set<number>();
    for (const range of state.selection.ranges) {
      const { from, to } = trimLineBreak(
        lines,
        ordered(posOf(state.doc, range.from), posOf(state.doc, range.to)),
      );
      const item = isItem(state, from.line);
      if (range.empty && !item && !out) {
        changes.push({ from: range.head, insert: '  ' });
        continue;
      }
      // A block of lines moves together, by what its first line moves.
      const by = item ? (out ? unnestingIndent : nestingIndent)(lines, from.line) : 2;
      for (let i = from.line; i <= to.line; i++) {
        if (seen.has(i) || (!lines[i]!.trim() && !range.empty)) continue;
        seen.add(i);
        const quote = item ? parseLine(lines[i]!).quote.length : 0;
        const at = state.doc.line(i + 1).from + quote;
        if (!out) changes.push({ from: at, insert: ' '.repeat(by) });
        else {
          const lead = /^(\t| *)/.exec(lines[i]!.slice(quote))![0];
          const cut = lead === '\t' ? 1 : Math.min(by, lead.length);
          if (cut) changes.push({ from: at, to: at + cut });
        }
      }
    }
    if (changes.length) {
      const set = state.changes(changes);
      view.dispatch({
        changes: set,
        selection: state.selection.map(set, 1),
        userEvent: out ? 'delete.dedent' : 'input.indent',
        scrollIntoView: true,
      });
    }
    return true;
  };

/** List items pasted on an item with nothing in it yet bring their own marker. */
export const pasteItems = EditorView.domEventHandlers({
  paste(event, view) {
    const { state } = view;
    const { main } = state.selection;
    if (!main.empty || state.selection.ranges.length > 1) return false;
    const line = state.doc.lineAt(main.head);
    const text = event.clipboardData?.getData('text/plain') ?? '';
    const at = pastedOver(line.text, text);
    if (at === null || main.head !== line.to || inside(state, line.from, CODE))
      return false;
    view.dispatch({
      changes: { from: line.from + at, to: line.to, insert: state.toText(text) },
      selection: { anchor: line.from + at + state.toText(text).length },
      userEvent: 'input.paste',
      scrollIntoView: true,
    });
    return true;
  },
});

export const editorKeys: KeyBinding[] = [
  ...FORMATS.filter((format) => format.chord).map((format) => ({
    key: format.chord,
    run: format.run,
    preventDefault: true,
  })),
  { key: 'Enter', run: enter },
  { key: 'Tab', run: shiftLines(false), shift: shiftLines(true) },
  // Both of redo's keys on every system; CodeMirror has one or the other.
  { key: 'Shift-Mod-z', run: redo, preventDefault: true },
  { key: 'Mod-y', run: redo, preventDefault: true },
];
