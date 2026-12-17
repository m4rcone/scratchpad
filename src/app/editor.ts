/**
 * The source: CodeMirror 6, wrapped so the rest of the app talks to one small
 * interface. It shows markdown with its markers visible and dimmed, continues
 * lists on enter, and never rewrites what was typed.
 *
 * Each draft has an editor state of its own, which holds its undo history, so
 * undo never crosses from one draft into another. The last few are kept with
 * their scroll, and a draft reopened as it was left gets both back.
 */
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { Compartment, EditorState, Text } from '@codemirror/state';
import type { StateEffect } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { editorKeys, pasteItems } from './commands.ts';
import type { Format } from './commands.ts';
import { findMarks, NO_FIND, setFind } from './find-marks.ts';
import type { Find } from './find-marks.ts';
import { lineLook } from './line-look.ts';
import { strings } from './strings.ts';
import { frontMatterLines } from './syntax.ts';

/** How many drafts keep their undo history while another one is open. */
const KEPT_STATES = 20;

export interface Editor {
  /**
   * Puts a draft in the editor, with its caret. `id` says which one it is: a
   * draft reopened as it was left gets its undo history and scroll back.
   */
  show(id: string, text: string, caret?: number): void;
  getText(): string;
  focus(): void;
  /** Selects the whole draft, for when the clipboard refuses a copy. */
  selectAll(): void;
  /** The selection as offsets into the text; equal when it is a bare caret. */
  selection(): { from: number; to: number };
  /** Selects a range and scrolls it into view, without taking focus. */
  select(from: number, to: number): void;
  /** Tints every occurrence of `query` in the source, `null` to clear. */
  highlight(query: string | null, matchCase: boolean): void;
  /** Marks the one occurrence find is on, `null` to clear. */
  markCurrent(range: { from: number; to: number } | null): void;
  /** Replaces each range with `text`, as one step for undo. */
  replace(ranges: { from: number; to: number }[], text: string): void;
  format(format: Format): void;
  /** Re-measure after a change of layout the editor cannot see by itself. */
  refresh(): void;
  setLineNumbers(on: boolean): void;
  setSpellcheck(on: boolean): void;
  /** Where the caret is, counted from 1 the way an editor's status bar does. */
  position(): { line: number; column: number };
  /** The offset at the top of the view, and how to go back to one. */
  topOffset(): number;
  scrollToOffset(offset: number): void;
  /** The element that scrolls. */
  readonly pane: HTMLElement;
  onInput(handler: (text: string, caret: number) => void): void;
  onCaret(handler: (caret: number) => void): void;
}

/**
 * Every piece of markdown gets a class of ours rather than a colour, so the
 * stylesheet mutes the markers, leaves the words alone and follows the theme.
 */
const look = HighlightStyle.define([
  { tag: t.processingInstruction, class: 'md-mark' },
  { tag: t.contentSeparator, class: 'md-mark' },
  { tag: t.heading, class: 'md-heading' },
  { tag: t.strong, class: 'md-strong' },
  { tag: t.emphasis, class: 'md-em' },
  { tag: t.strikethrough, class: 'md-strike' },
  { tag: t.monospace, class: 'md-code' },
  { tag: [t.link, t.labelName], class: 'md-link' },
  { tag: t.url, class: 'md-url' },
  { tag: t.quote, class: 'md-quote' },
  { tag: [t.keyword, t.atom, t.bool, t.tagName], class: 'tok-keyword' },
  { tag: [t.string, t.special(t.string), t.regexp], class: 'tok-string' },
  { tag: [t.number, t.meta, t.attributeName], class: 'tok-number' },
  { tag: t.comment, class: 'tok-comment' },
  {
    tag: [
      t.function(t.variableName),
      t.definition(t.variableName),
      t.typeName,
      t.className,
    ],
    class: 'tok-name',
  },
  { tag: t.definition(t.propertyName), class: 'tok-name' },
]);

// CodeMirror's markdown closes an HTML tag as it is typed; here it does not.
const MARKDOWN = markdown({
  base: markdownLanguage,
  codeLanguages: languages,
  addKeymap: false,
  completeHTMLTags: false,
  htmlTagLanguage: html({ matchClosingTags: false, autoCloseTags: false }),
});
/**
 * The same under a front matter coloured as YAML. Its grammar takes a first
 * `---` as the start of one whatever follows, so it is on only while the
 * draft has a front matter by the rule the preview hides it by (`syntax.ts`).
 */
const FRONT_MATTER = yamlFrontmatter({ content: MARKDOWN });

const language = new Compartment();
const numbers = new Compartment();
const spelling = new Compartment();

const hasFrontMatter = (doc: Text) =>
  doc.line(1).text.startsWith('---') && frontMatterLines(doc.toString()) > 0;

/** Swaps the language in the very transaction that opens or closes one. */
const matchFrontMatter = EditorState.transactionExtender.of((tr) => {
  if (!tr.docChanged) return null;
  const next = hasFrontMatter(tr.newDoc) ? FRONT_MATTER : MARKDOWN;
  return language.get(tr.startState) === next
    ? null
    : { effects: language.reconfigure(next) };
});

/** Chords the app answers itself; CodeMirror would comment the line out. */
const TAKEN = ['Mod-/', 'Alt-A', 'Mod-i', 'Shift-Mod-k'];
const keys = defaultKeymap.filter((binding) => !TAKEN.includes(binding.key ?? ''));

const spell = (on: boolean) =>
  EditorView.contentAttributes.of({ spellcheck: String(on), autocorrect: 'off' });

const textOf = (text: string) => Text.of(text.split(/\r\n?|\n/));

export function createEditor(host: HTMLElement): Editor {
  const inputHandlers: ((text: string, caret: number) => void)[] = [];
  const caretHandlers: ((caret: number) => void)[] = [];
  let lineNumbers = false;
  let spellcheck = false;
  /** What find looks for, in whichever draft is shown. */
  let find = NO_FIND;

  const extensions = [
    history(),
    drawSelection(),
    EditorState.allowMultipleSelections.of(true),
    EditorState.tabSize.of(2),
    // Two spaces, never a tab: the same indent the exported `.md` carries.
    indentUnit.of('  '),
    EditorView.lineWrapping,
    // The caret's line keeps a little clear of the edges it scrolls to.
    EditorView.scrollMargins.of(() => ({ top: 24, bottom: 24 })),
    placeholder(strings.emptyHint),
    keymap.of([...editorKeys, ...keys, ...historyKeymap]),
    syntaxHighlighting(look),
    matchFrontMatter,
    findMarks,
    pasteItems,
    EditorView.contentAttributes.of({ 'aria-label': strings.sourceLabel }),
    EditorView.updateListener.of((update) => {
      const caret = update.state.selection.main.head;
      if (update.docChanged)
        for (const handler of inputHandlers) handler(update.state.doc.toString(), caret);
      else if (update.selectionSet) for (const handler of caretHandlers) handler(caret);
    }),
  ];

  function stateOf(doc: Text, caret: number): EditorState {
    return EditorState.create({
      doc,
      selection: { anchor: Math.min(Math.max(caret, 0), doc.length) },
      extensions: [
        extensions,
        language.of(hasFrontMatter(doc) ? FRONT_MATTER : MARKDOWN),
        numbers.of(lineLook(lineNumbers)),
        spelling.of(spell(spellcheck)),
      ],
    });
  }

  const view = new EditorView({ parent: host, state: stateOf(Text.empty, 0) });

  function seek(change: Partial<Find>) {
    find = { ...find, ...change };
    view.dispatch({ effects: setFind.of(change) });
  }

  /** The draft on screen, and the states of the ones shown before it. */
  let shown: string | null = null;
  const states = new Map<string, { state: EditorState; scroll: StateEffect<unknown> }>();

  return {
    show(id, text, caret) {
      const doc = textOf(text);
      // Typed before the first read of the disk, it became this very draft:
      // the state it was typed in stays, with its undo.
      const same = id === shown || (shown === null && view.state.doc.eq(doc));
      const scroll = view.scrollSnapshot();
      if (!same && shown !== null) {
        states.set(shown, { state: view.state, scroll });
        if (states.size > KEPT_STATES) states.delete(states.keys().next().value!);
      }
      shown = id;
      if (same && view.state.doc.eq(doc)) return;
      // One whose text has changed since, from another tab or a backup, is
      // not reused: its history would undo to a text that is gone.
      const was = states.get(id);
      const kept = was?.state.doc.eq(doc) ? was : null;
      states.delete(id);
      const top = view.scrollDOM.scrollTop;
      view.setState(kept?.state ?? stateOf(doc, caret ?? doc.length));
      const { head } = view.state.selection.main;
      view.dispatch({
        effects: [
          // What was set while it was away.
          numbers.reconfigure(lineLook(lineNumbers)),
          spelling.reconfigure(spell(spellcheck)),
          setFind.of({ ...find, current: null }),
          ...(same
            ? []
            : [kept?.scroll ?? EditorView.scrollIntoView(head, { y: 'center' })]),
        ],
      });
      // Rewritten under the reader, it stays where it was.
      if (same) view.scrollDOM.scrollTop = top;
    },
    getText: () => view.state.doc.toString(),
    focus: () => view.focus(),
    selectAll() {
      view.focus();
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
    },
    selection() {
      const { from, to } = view.state.selection.main;
      return { from, to };
    },
    select(from, to) {
      view.dispatch({
        selection: { anchor: from, head: to },
        // Room enough that a match near the top is not under the find panel.
        effects: EditorView.scrollIntoView(from, { y: 'nearest', yMargin: 120 }),
      });
    },
    highlight: (query, matchCase) => seek({ query, matchCase }),
    markCurrent: (current) => seek({ current }),
    replace(ranges, insert) {
      if (!ranges.length) return;
      view.dispatch({
        changes: ranges.map(({ from, to }) => ({ from, to, insert })),
        userEvent: 'input.replace',
      });
    },
    format(format) {
      view.focus();
      format.run(view);
    },
    refresh: () => view.requestMeasure(),
    setLineNumbers(on) {
      if (on === lineNumbers) return;
      lineNumbers = on;
      view.dispatch({ effects: numbers.reconfigure(lineLook(on)) });
    },
    setSpellcheck(on) {
      if (on === spellcheck) return;
      spellcheck = on;
      view.dispatch({ effects: spelling.reconfigure(spell(on)) });
    },
    position() {
      const { head } = view.state.selection.main;
      const line = view.state.doc.lineAt(head);
      return { line: line.number, column: head - line.from + 1 };
    },
    // Both in the document's own height, under the padding above its text.
    topOffset() {
      const top = view.scrollDOM.scrollTop - view.documentPadding.top;
      if (top <= 0) return 0;
      const block = view.lineBlockAtHeight(top);
      return (
        block.from + ((top - block.top) / Math.max(block.height, 1)) * (block.length + 1)
      );
    },
    scrollToOffset(offset) {
      const at = Math.min(Math.max(offset, 0), view.state.doc.length);
      const block = view.lineBlockAt(Math.floor(at));
      const part = ((at - block.from) / (block.length + 1)) * block.height;
      view.scrollDOM.scrollTop =
        at === 0 ? 0 : block.top + part + view.documentPadding.top;
    },
    pane: view.scrollDOM,
    onInput: (handler) => inputHandlers.push(handler),
    onCaret: (handler) => caretHandlers.push(handler),
  };
}
