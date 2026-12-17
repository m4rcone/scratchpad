/** Pure helpers over a draft: title, name, slug, snippet, counters and grouping. */
import type { Draft } from '../storage/types.ts';
import { SCHEMA_VERSION } from '../storage/types.ts';
import { strings } from './strings.ts';
import { parseLine, readFence, readFrontMatter } from './syntax.ts';
import type { FrontMatter } from './syntax.ts';

export function newDraft(text = ''): Draft {
  const now = Date.now();
  return {
    id: `d${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    text,
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
    caret: text.length,
  };
}

/**
 * The shape `newDraft` gives an id. A backup is a file anyone can write, and
 * the id is put into the rail's and search's markup as an attribute, so
 * anything else — a quote, a bracket — is turned away here.
 */
const DRAFT_ID = /^[\w-]{1,64}$/;

/** Whether what was read — from a backup, or the store's mirror — is a draft. */
export function isDraft(value: unknown): value is Draft {
  const draft = value as Partial<Draft> | null;
  return (
    !!draft &&
    typeof draft.id === 'string' &&
    DRAFT_ID.test(draft.id) &&
    typeof draft.text === 'string' &&
    Number.isFinite(draft.createdAt) &&
    Number.isFinite(draft.updatedAt)
  );
}

/**
 * The front matter of the last draft read. The rail and search ask for a
 * draft's title and then its snippet, and both start from it.
 */
let lastRead: { text: string; front: FrontMatter } | null = null;

function frontMatterOf(text: string): FrontMatter {
  if (lastRead?.text !== text) lastRead = { text, front: readFrontMatter(text) };
  return lastRead.front;
}

/**
 * The lines from `start` on that say something, and where each ends: not the
 * blank ones, nor the fence of a code block, whose code says it instead. Read
 * one at a time, since the rail wants the first of every draft on each
 * keystroke, however long they are.
 */
function* linesFrom(text: string, start: number) {
  while (start < text.length) {
    const at = text.indexOf('\n', start);
    const end = at < 0 ? text.length : at;
    const line = text.slice(start, end);
    if (line.trim() && !readFence(line)) yield { line, end };
    start = end + 1;
  }
}

/**
 * The title is the first non-empty line — never a dialog asking for a name —
 * read the way the preview would show it: without the block marker in front
 * (heading, quote, list, task box) and with inline markup reduced to its text.
 * A draft that opens with `- [ ] ship [the fix](https://…)` is titled
 * "ship the fix", not with the URL, and one that opens with a code block by its
 * first line of code. Underscores are left alone, since they are as likely to be
 * `snake_case` as emphasis.
 *
 * Front matter is not shown in the preview, so it is not the first line
 * either: its `title:` or `name:` is the title, and without one the title is
 * the first line after it.
 */
export function titleOf(text: string): string {
  const front = frontMatterOf(text);
  if (front.name) return front.name.slice(0, 46);
  const [first] = linesFrom(text, front.end);
  if (!first) return '';
  return parseLine(first.line.trim())
    .body.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/(\*\*|~~|`)/g, '')
    .replace(/(^|\s)\*(\S(?:.*?\S)?)\*(?=\s|$|[.,;:!?])/g, '$1$2')
    .trim()
    .slice(0, 46);
}

/** The longest name a draft can be given by hand. */
export const NAME_LENGTH = 80;

/**
 * A name as typed, tidied: one line, single spaces, not past the limit.
 * Nothing left means no name — the draft goes back to its own title.
 */
export function cleanName(raw: string): string | undefined {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH).trim();
  return name || undefined;
}

/**
 * What a draft is called: the name given by hand, or the title its text
 * gives it. Everywhere the draft is listed or named goes through here.
 */
export function draftTitle(draft: { text: string; name?: string }): string {
  return draft.name || titleOf(draft.text);
}

/** The file name a draft exports under: its name if it has one, else its title. */
export function slugOf(text: string, name?: string): string {
  const slug = (name || titleOf(text))
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'draft';
}

/** One character as search compares it: lowercase, without its accents. */
const plain = (char: string) =>
  char < '\u0080'
    ? char.toLowerCase()
    : char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Text as search compares it — lowercase and without accents, so "titulo"
 * finds "título" — with, for each folded character, where it came from in the
 * original: a match found in the folded text is marked in the original one,
 * whose lengths differ (`é` is one character, `İ` lowers to two).
 */
export function fold(text: string): { text: string; at: number[] } {
  let folded = '';
  const at: number[] = [];
  let index = 0;
  for (const char of text) {
    const part = plain(char);
    for (let k = 0; k < part.length; k++) at.push(index);
    folded += part;
    index += char.length;
  }
  // One past the end, so a match running to the last character maps too.
  at.push(index);
  return { text: folded, at };
}

/**
 * The folded text alone, for a yes-or-no match: no offsets to keep. What is
 * not ASCII is folded a character at a time like `fold`, so the filter, the
 * snippet and the marks all agree — lowering a whole string turns a final `Σ`
 * into `ς`, and one character at a time into `σ`.
 */
const folded = (text: string) => text.replace(/[^\0-\x7f]/gu, plain).toLowerCase();

/** A query as search compares it: folded, and without the spaces around it. */
const needleOf = (query: string) => folded(query.trim());

/** How much of a draft a snippet shows: about a line of the search panel. */
const SNIPPET = 100;

/** Text on one line, as a snippet shows it. */
const flatten = (text: string) => text.replace(/\s+/g, ' ').trim().replace(/^#+ /, '');

/** The text around the first match, from a whole word, or nothing without one. */
function around(text: string, needle: string): string {
  const flat = flatten(text);
  const { text: haystack, at: from } = fold(flat);
  const found = haystack.indexOf(needle);
  if (found < 0) return '';
  const at = from[found]!;
  let start = Math.max(0, at - 28);
  const word = flat.indexOf(' ', start - 1) + 1;
  if (start && word && word <= at) start = word;
  const end = start + SNIPPET;
  return (start ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}

/**
 * The line under a draft's title, in search and in the trash: where the query
 * is found, or the start of the body. The title is printed right above, so its
 * own line is left out unless the query is only there and the title does not
 * show it: in a link's address, say, or in the front matter.
 */
export function snippetOf(text: string, query: string, named = false): string {
  // A draft named by hand, or by its front matter, has none of its lines above.
  const front = frontMatterOf(text);
  const lines = linesFrom(text, front.end);
  const title = front.name || named ? null : lines.next().value;
  const needle = needleOf(query);
  if (needle) {
    const body = text.slice(title?.end ?? front.end);
    const shown = folded(titleOf(text)).includes(needle);
    const found = around(body, needle) || (shown ? '' : around(text, needle));
    if (found) return found;
  }
  let body = '';
  for (const { line } of lines) {
    body += ` ${line}`;
    const flat = flatten(body);
    if (flat.length > SNIPPET) return `${flat.slice(0, SNIPPET)}…`;
  }
  return flatten(body);
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * A rough token count, for text headed to a model: about four characters a
 * token, which is close for English prose and code and within reach for most
 * other text. The status shows it with a `~`, never as exact.
 */
export function tokenEstimate(text: string): number {
  return Math.ceil(text.trim().length / 4);
}

/** Small counts as they are, then `1.9k`, then `12k`: the status is one line. */
export function compactCount(count: number): string {
  if (count < 1000) return String(count);
  if (count < 10000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(count / 1000)}k`;
}

// Kept: making one takes longer than everything else a row of the rail does,
// and there is one for every draft on every keystroke.
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayAndMonth = new Intl.DateTimeFormat(undefined, {
  day: '2-digit',
  month: '2-digit',
});

/** Clock for today, weekday for this week, date beyond that. */
export function timeLabel(at: number, now = Date.now()): string {
  const date = new Date(at);
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return strings.now;
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  if (at >= startOfToday) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  if (now - at < 7 * 86400000) {
    const day = weekday.format(date);
    return day.charAt(0).toUpperCase() + day.slice(1);
  }
  return dayAndMonth.format(date);
}

/**
 * Whole days left, out of `days`, to a deleted draft: its last one counts, and
 * at 0 its time is up. They run from its last edit when that came later, since
 * a version from before 2.0 lists the draft again, and it can be edited there.
 */
export function daysLeft(
  { trashAt, updatedAt }: Pick<Draft, 'trashAt' | 'updatedAt'>,
  days: number,
  now = Date.now(),
): number {
  if (trashAt === undefined) return days;
  return Math.ceil(days - (now - Math.max(trashAt, updatedAt)) / 86400000);
}

export interface DraftGroup {
  label: string;
  drafts: Draft[];
}

/**
 * Groups for the rail: the pinned ones, in the order they were pinned, then
 * today, yesterday, older. Empty groups are dropped.
 */
export function groupByDay(drafts: Draft[], now = Date.now()): DraftGroup[] {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  // By the calendar: a day the clocks change on is not 24 hours long.
  const startOfYesterday = new Date(startOfToday - 1).setHours(0, 0, 0, 0);
  const pinned = drafts
    .filter((draft) => draft.pinned)
    .sort((a, b) => (a.pinAt ?? 0) - (b.pinAt ?? 0));
  const buckets: DraftGroup[] = [
    { label: 'today', drafts: [] },
    { label: 'yesterday', drafts: [] },
    { label: 'earlier', drafts: [] },
  ];
  for (const draft of drafts) {
    if (draft.pinned) continue;
    if (draft.updatedAt >= startOfToday) buckets[0]!.drafts.push(draft);
    else if (draft.updatedAt >= startOfYesterday) buckets[1]!.drafts.push(draft);
    else buckets[2]!.drafts.push(draft);
  }
  return [{ label: 'pinned', drafts: pinned }, ...buckets].filter(
    (group) => group.drafts.length > 0,
  );
}

/**
 * Whether a file dropped on the page becomes a draft. The extension decides,
 * not the type: Chrome reports `.md` as `text/markdown` on some systems and as
 * nothing at all on others, so a known name is enough and a text type without
 * one (a `.log`, say) is not let in on the strength of its type alone.
 */
export function isTextFile(name: string): boolean {
  return /\.(md|markdown|txt)$/i.test(name);
}

/** A zip of notes: each text file in it opens as a draft. */
export function isArchive(name: string): boolean {
  return /\.zip$/i.test(name);
}

/** A backup from the settings: read, previewed, then restored. */
export function isBackupFile(name: string): boolean {
  return /\.json$/i.test(name);
}

/**
 * Whether a draft holds the query, in its text or its name, in any case and
 * with or without accents.
 */
export function matches(draft: Draft, query: string): boolean {
  const needle = needleOf(query);
  return folded(draft.text).includes(needle) || folded(draft.name ?? '').includes(needle);
}
