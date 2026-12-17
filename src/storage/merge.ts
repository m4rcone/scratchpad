/**
 * Two copies of one draft, put together. The text and what is said about it
 * change apart — a rename, a pin or a delete leaves the text alone, and
 * typing leaves them — so each one keeps its own clock: `updatedAt` for the
 * text, which also orders the rail, and one more for each of `SIDES`.
 * Whichever copy changed a field last gives it.
 *
 * Without this, a rename would be lost on its way anywhere: another tab sees
 * the same text and keeps its own copy, the disk lets an older caret save
 * through over it, and a restore counts the draft as already here.
 */
import type { Draft } from './types.ts';

/** The fields that change without the text, each with the clock that dates it. */
const SIDES = [
  ['name', 'nameAt'],
  ['pinned', 'pinAt'],
  ['trashed', 'trashAt'],
] as const;

const later = (a: Draft, b: Draft, clock: (typeof SIDES)[number][1]) =>
  (a[clock] ?? 0) > (b[clock] ?? 0);

/** Whether `a` was renamed, pinned or deleted — or had it undone — after `b`. */
export function marksLater(a: Draft, b: Draft): boolean {
  return SIDES.some(([, clock]) => later(a, b, clock));
}

/** Whether `incoming` brings text newer than `local`'s, and not the same. */
export function hasNewerText(local: Draft, incoming: Draft): boolean {
  return incoming.updatedAt > local.updatedAt && incoming.text !== local.text;
}

/** Whether `incoming` brings a different name, pin or delete, changed later. */
export function hasNewerMarks(local: Draft, incoming: Draft): boolean {
  return SIDES.some(
    ([field, clock]) => later(incoming, local, clock) && incoming[field] !== local[field],
  );
}

/**
 * `incoming` laid over `base`: the text and everything with it from
 * `incoming` when `textFromIncoming`, otherwise from `base`, and each of the
 * other fields from whichever changed it last. A new object; neither copy is
 * touched.
 */
export function mergeDraft(
  base: Draft,
  incoming: Draft,
  textFromIncoming: boolean,
): Draft {
  const merged: Draft = textFromIncoming ? { ...incoming } : { ...base };
  for (const [field, clock] of SIDES) {
    const from = later(incoming, base, clock) ? incoming : base;
    delete merged[field];
    delete merged[clock];
    if (from[field]) Object.assign(merged, { [field]: from[field] });
    if (from[clock] !== undefined) merged[clock] = from[clock];
  }
  return merged;
}
