/**
 * Preferences live in `chrome.storage.local`, a handful of small values. It
 * answers a few frames after the page is up, so a copy is kept in
 * `localStorage` for the first one (`peek`). Outside the extension (vite dev)
 * that copy is all there is, so the page still runs.
 */
import type { Prefs, PrefsStore, ReadingFont, ThemeChoice } from './types.ts';

const KEY = 'scratchpad.prefs.v1';

const THEMES: ThemeChoice[] = ['system', 'dark', 'light'];
const READING_FONTS: ReadingFont[] = ['sans', 'serif'];

/** The narrowest column focus can be dragged to, and kept at. */
export const MIN_FOCUS_WIDTH = 240;

function sanitize(raw: unknown): Partial<Prefs> {
  if (!raw || typeof raw !== 'object') return {};
  const value = raw as Record<string, unknown>;
  const prefs: Partial<Prefs> = {};
  if (typeof value.activeId === 'string' || value.activeId === null) {
    prefs.activeId = value.activeId as string | null;
  }
  if (THEMES.includes(value.theme as ThemeChoice))
    prefs.theme = value.theme as ThemeChoice;
  if (READING_FONTS.includes(value.readingFont as ReadingFont))
    prefs.readingFont = value.readingFont as ReadingFont;
  if (value.mode === 'write' || value.mode === 'split') prefs.mode = value.mode;
  if (typeof value.lineNumbers === 'boolean') prefs.lineNumbers = value.lineNumbers;
  if (
    value.focusWidth === null ||
    (typeof value.focusWidth === 'number' &&
      value.focusWidth >= MIN_FOCUS_WIDTH &&
      value.focusWidth <= 4000)
  ) {
    prefs.focusWidth = value.focusWidth as number | null;
  }
  if (typeof value.whatsNew === 'string' || value.whatsNew === null) {
    prefs.whatsNew = value.whatsNew as string | null;
  }
  if (typeof value.announce === 'string' || value.announce === null) {
    prefs.announce = value.announce as string | null;
  }
  if (typeof value.railHidden === 'boolean') prefs.railHidden = value.railHidden;
  if (typeof value.spellcheck === 'boolean') prefs.spellcheck = value.spellcheck;
  if (Number.isFinite(value.lastBackup) || value.lastBackup === null) {
    prefs.lastBackup = value.lastBackup as number | null;
  }
  return prefs;
}

const hasChromeStorage = () => typeof chrome !== 'undefined' && !!chrome.storage?.local;

export function prefsStore(): PrefsStore {
  /** The copy `localStorage` holds: all there is in vite dev, and `peek`'s own. */
  const local = (): Partial<Prefs> =>
    sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  /** Throws when the profile cannot be read, which `write` has to know. */
  const stored = async (): Promise<Partial<Prefs>> =>
    hasChromeStorage() ? sanitize((await chrome.storage.local.get(KEY))[KEY]) : local();

  function keep(prefs: Partial<Prefs>) {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      /* the service worker has no localStorage, and a full one only costs a frame */
    }
  }

  // Writes read-merge-write, so two in flight would drop one another's
  // change. They queue instead.
  let queue: Promise<void> = Promise.resolve();

  return {
    async read() {
      try {
        const prefs = await stored();
        keep(prefs);
        return prefs;
      } catch {
        return {};
      }
    },
    write(prefs) {
      queue = queue.then(async () => {
        try {
          const merged = { ...(await stored()), ...prefs };
          if (hasChromeStorage()) await chrome.storage.local.set({ [KEY]: merged });
          keep(merged);
        } catch {
          /* a full or unavailable profile must never break typing */
        }
      });
      return queue;
    },
    peek() {
      try {
        return local();
      } catch {
        return {};
      }
    },
  };
}
