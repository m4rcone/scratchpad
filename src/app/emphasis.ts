/**
 * Where bold, italic, strikethrough and code already stand on a line, so the
 * format commands can tell taking a mark off from putting one on. Looking only
 * at the characters beside the selection was not enough: the `*` beside
 * `**bold**` is half of a bold mark, not an italic one, and a caret in the
 * middle of `**two words**` has no mark beside it at all.
 *
 * It follows CommonMark's delimiter runs, for one line at a time.
 */

/** A marked stretch: `from` is its opening mark's start, `to` its closing one's end. */
export interface Pair {
  from: number;
  to: number;
}

/** The marks read here; any other, like a link's, is not a pair of equals. */
const MARKS = ['**', '*', '~~', '`'];

const isSpace = (char: string) => char === '' || /\s/.test(char);
const isPunctuation = (char: string) => /[\p{P}\p{S}]/u.test(char);

/** Code spans: a run of backticks up to the next run as long. */
function codeSpans(line: string): (Pair & { size: number })[] {
  const runs = [...line.matchAll(/\\.|`+/g)].filter((run) => run[0][0] === '`');
  const spans: (Pair & { size: number })[] = [];
  for (let i = 0; i < runs.length; i++) {
    const size = runs[i]![0].length;
    const close = runs.findIndex((run, k) => k > i && run[0].length === size);
    if (close < 0) continue;
    spans.push({ from: runs[i]!.index, to: runs[close]!.index + size, size });
    i = close;
  }
  return spans;
}

interface Run {
  /** Where what is left of the run starts, and how much is left. */
  at: number;
  left: number;
  length: number;
  opens: boolean;
  closes: boolean;
}

/** Every stretch of `line` marked with `mark`; `null` for a mark not read here. */
export function pairsOf(line: string, mark: string): Pair[] | null {
  if (!MARKS.includes(mark)) return null;
  const code = codeSpans(line);
  if (mark === '`') return code.filter((span) => span.size === 1);

  // What is inside code, or escaped, is not a mark.
  let text = line;
  for (const { from, to } of code)
    text = text.slice(0, from) + 'x'.repeat(to - from) + text.slice(to);
  text = text.replace(/\\./g, 'xx');

  const pairs: Pair[] = [];
  const open: Run[] = [];
  const found = text.matchAll(mark[0] === '*' ? /\*+/g : /(?<!~)~~(?!~)/g);
  for (const match of found) {
    const length = match[0].length;
    const before = text.charAt(match.index - 1);
    const after = text.charAt(match.index + length);
    const run: Run = {
      at: match.index,
      left: length,
      length,
      opens:
        !isSpace(after) &&
        (!isPunctuation(after) || isSpace(before) || isPunctuation(before)),
      closes:
        !isSpace(before) &&
        (!isPunctuation(before) || isSpace(after) || isPunctuation(after)),
    };
    for (let i = open.length - 1; run.closes && run.left && i >= 0; i--) {
      const opener = open[i]!;
      // CommonMark's rule of three, for a run that could both open and close.
      if (
        mark[0] === '*' &&
        (opener.closes || run.opens) &&
        (opener.length + run.length) % 3 === 0 &&
        (opener.length % 3 || run.length % 3)
      )
        continue;
      // Anything opened since is left without a close.
      open.length = i + 1;
      while (opener.left && run.left) {
        const size = opener.left >= 2 && run.left >= 2 ? 2 : 1;
        opener.left -= size;
        if (size === mark.length)
          pairs.push({ from: opener.at + opener.left, to: run.at + size });
        run.at += size;
        run.left -= size;
      }
      if (!opener.left) open.pop();
    }
    if (run.opens && run.left) open.push(run);
  }
  return pairs;
}

/**
 * The innermost pair around `start`–`end`, with the marks themselves counted
 * as inside. A caret at a pair's outer edge is beside it, not in it.
 */
export function pairAround(pairs: Pair[], start: number, end: number): Pair | null {
  const around = pairs.filter(({ from, to }) =>
    start === end ? from < start && end < to : from <= start && end <= to,
  );
  return around.sort((a, b) => a.to - a.from - (b.to - b.from))[0] ?? null;
}
