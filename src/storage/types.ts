/**
 * Persistence contract. The UI layer talks to this and never to IndexedDB
 * directly — that is what keeps disk, sync or per-language blocks possible
 * later without a painful migration.
 */

export const SCHEMA_VERSION = 1;

export interface Draft {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
  schemaVersion: number;
  /** Caret offset, so reopening a tab lands where the writing stopped. */
  caret?: number;
  /**
   * How far down the reading view was, as a fraction of what scrolls, so a
   * long answer reopens where the reading stopped. A fraction rather than
   * pixels, because the same draft is taller in a narrower window.
   */
  scroll?: number;
  /**
   * A name given by hand, over the title the text would give it. Absent for
   * the title the text gives, which is most drafts.
   */
  name?: string;
  /**
   * When the name was last given or cleared. Apart from `updatedAt`, which
   * dates the text and orders the rail: a rename is not an edit. See
   * `merge.ts`.
   */
  nameAt?: number;
  /** Kept at the top of the rail, whatever its date. */
  pinned?: boolean;
  /** When it was last pinned or unpinned; also the order of the pinned ones. */
  pinAt?: number;
  /**
   * Deleted, and waiting in "recently deleted" until it is brought back or
   * its time runs out. A version before 2.0 does not know the field and shows
   * the draft in the rail again.
   */
  trashed?: boolean;
  /** When it was last deleted or brought back. */
  trashAt?: number;
}

export interface DraftStore {
  /** Every draft, newest change first. */
  all(): Promise<Draft[]>;
  /**
   * Writes the draft, unless the disk already holds a newer change to it:
   * a tab saving only its caret must not put its older text back over the
   * text another tab has just written. The text and the name are weighed
   * apart (`merge.ts`), so a newer name on either side is kept too.
   */
  put(draft: Draft): Promise<void>;
  remove(id: string): Promise<void>;
}

export type ThemeChoice = 'system' | 'dark' | 'light';

/** The reading view's typeface: the system sans, or a serif for long reads. */
export type ReadingFont = 'sans' | 'serif';

export interface Prefs {
  activeId: string | null;
  theme: ThemeChoice;
  readingFont: ReadingFont;
  /** The view to open in. Reading is not kept: a tab opens ready to type. */
  mode: 'write' | 'split';
  /** Numbers in the source's margin, as a code editor has them. */
  lineNumbers: boolean;
  /**
   * How wide focus holds the text, in pixels, as the writer dragged it;
   * `null` for the reading measure.
   */
  focusWidth: number | null;
  /**
   * A version just updated to, whose news flags the settings until they are
   * opened. The service worker sets it; opening them clears it.
   */
  whatsNew: string | null;
  /**
   * A major version just updated to, which introduces itself once. The
   * service worker sets it; the page clears it as it shows the note.
   */
  announce: string | null;
  /** The drafts list folded away beside the text, on a wide window. */
  railHidden: boolean;
  /** Chrome's own spell checker, over the source. Off until it is asked for. */
  spellcheck: boolean;
  /** When every draft was last backed up; `null` for never. */
  lastBackup: number | null;
}

/** The preferences about how everything looks, and not about one page. */
export type SharedPrefs = Pick<
  Prefs,
  'theme' | 'readingFont' | 'lineNumbers' | 'spellcheck' | 'lastBackup'
>;

export interface PrefsStore {
  read(): Promise<Partial<Prefs>>;
  write(prefs: Partial<Prefs>): Promise<void>;
  /**
   * The preferences as they were last read or written here, at once: for the
   * first frame, which would otherwise be drawn one way and then another.
   */
  peek?(): Partial<Prefs>;
}

/**
 * What one scratchpad page tells the others. A tab and the side panel are often
 * open together, and each would otherwise write its own stale copy over the
 * other's newer text.
 */
export type DraftEvent =
  | { type: 'put'; draft: Draft }
  /**
   * `ifEmpty` marks a draft cleared away for being empty rather than deleted
   * by the writer. Another page may already be typing into it, so there it
   * goes only if it is still empty there too.
   */
  | { type: 'remove'; id: string; ifEmpty?: boolean }
  /** A choice made in the settings, which every open page follows. */
  | { type: 'prefs'; prefs: Partial<SharedPrefs> };

export interface DraftSync {
  /**
   * A draft's change is sent once it is on the disk, so a reload never undoes
   * it; or as its page goes away, when the mirror holds it.
   */
  publish(event: DraftEvent): void;
  subscribe(handler: (event: DraftEvent) => void): void;
}
