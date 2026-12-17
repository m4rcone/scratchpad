/**
 * What enter and tab do in a list, over the lines of text. `commands.ts` calls
 * these, and only on lines the editor has read as a list, so a code block is
 * left alone. What is typed is never rewritten.
 */
import { parseLine } from './syntax.ts';

/**
 * Enter on an empty item of a nested list: the item steps out one level, to
 * follow its parent — the parent's marker, or the number after the parent's —
 * instead of ending every level at once. `null` when the line is not an empty
 * nested item, or no parent is found above it; enter then does what it does.
 */
export function outdentEmptyItem(lines: string[], index: number): string | null {
  const empty = parseLine(lines[index] ?? '');
  if (!empty.marker || !empty.indent || empty.rest.trim()) return null;

  for (let i = index - 1; i >= 0; i--) {
    const above = lines[i]!;
    if (!above.trim()) continue;
    const item = parseLine(above);
    if (!item.marker) {
      // A line of the list's text, indented under an item, is passed over;
      // anything back at the margin is the end of the list.
      if (/^\s/.test(above)) continue;
      return null;
    }
    if (item.indent.length >= empty.indent.length) continue;
    const ordered = /^(\d+)([.)])$/.exec(item.marker);
    const next = ordered ? `${Number(ordered[1]) + 1}${ordered[2]}` : item.marker;
    return `${empty.quote}${item.indent}${next}${item.box === null ? '' : ' [ ]'} `;
  }
  return null;
}

/**
 * How far tab takes an item in: to where the text of the item above it at the
 * same level starts, which is what makes it that item's child. Two spaces
 * nest under `- `, but `1. ` takes three, and with two the preview shows one
 * flat list. Two when there is no such item.
 */
export function nestingIndent(lines: string[], index: number): number {
  const own = parseLine(lines[index] ?? '');
  for (let i = index - 1; i >= 0; i--) {
    const above = parseLine(lines[i]!);
    if (!lines[i]!.trim() || above.indent.length > own.indent.length) continue;
    if (!above.marker || above.indent.length < own.indent.length) break;
    return above.marker.length + 1;
  }
  return 2;
}

/**
 * How far shift-tab brings an item back: to its parent's own column, or the
 * whole indent when there is no parent above.
 */
export function unnestingIndent(lines: string[], index: number): number {
  const own = parseLine(lines[index] ?? '').indent.length;
  for (let i = index - 1; i >= 0; i--) {
    const above = parseLine(lines[i]!);
    if (above.marker && above.indent.length < own) return own - above.indent.length;
  }
  return own;
}

/**
 * Where on an empty item a pasted list goes: over the item's own marker, so
 * `- b` pasted on `- ` is one item and not two. `null` when the line has text
 * already, or what is pasted is no list item.
 */
export function pastedOver(line: string, pasted: string): number | null {
  const item = parseLine(line);
  const first = parseLine(pasted.split(/\r\n?|\n/, 1)[0]!);
  if (!item.marker || item.rest.trim()) return null;
  if (!first.marker || first.quote || first.indent) return null;
  return item.quote.length + item.indent.length;
}
