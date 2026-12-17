/**
 * Find's tints over the source: every match on screen, and the one the bar
 * stands on. They are matched the way the bar counts (`findAll`), so what is
 * tinted is what is counted.
 */
import { RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, ViewPlugin } from '@codemirror/view';
import type { DecorationSet, EditorView, ViewUpdate } from '@codemirror/view';
import { findAll } from './find.ts';

export interface Find {
  query: string | null;
  matchCase: boolean;
  current: { from: number; to: number } | null;
}

export const setFind = StateEffect.define<Partial<Find>>();
export const NO_FIND: Find = { query: null, matchCase: false, current: null };

const field = StateField.define<Find>({
  create: () => NO_FIND,
  update(value, tr) {
    let next = value;
    if (tr.docChanged && value.current) {
      const from = tr.changes.mapPos(value.current.from, 1);
      const to = tr.changes.mapPos(value.current.to, -1);
      next = { ...value, current: from < to ? { from, to } : null };
    }
    for (const effect of tr.effects)
      if (effect.is(setFind)) next = { ...next, ...effect.value };
    return next;
  },
});

const MATCH = Decoration.mark({ class: 'find-match' });
const CURRENT = Decoration.mark({ class: 'find-match find-current' });

function draw(view: EditorView): DecorationSet {
  const { query, matchCase, current } = view.state.field(field);
  if (!query) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  // Where the last match ended: a very long line is on screen in pieces, and
  // each one carries on from the one before.
  let end = 0;
  for (const { from, to } of view.visibleRanges) {
    // From the line's start, so a match is read the same wherever the view is.
    const start = Math.max(view.state.doc.lineAt(from).from, end);
    for (const match of findAll(view.state.sliceDoc(start, to), query, matchCase)) {
      const at = start + match.from;
      end = start + match.to;
      builder.add(at, end, current?.from === at ? CURRENT : MATCH);
    }
  }
  return builder.finish();
}

export const findMarks = [
  field,
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = draw(view);
      }
      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.startState.field(field) !== update.state.field(field)
        )
          this.decorations = draw(update.view);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  ),
];
