/**
 * In-memory state plus the autosave policy. Everything the UI needs to draw is
 * here; nothing here touches IndexedDB directly — it goes through DraftStore.
 */
import type {
  Draft,
  DraftEvent,
  DraftStore,
  DraftSync,
  PrefsStore,
  ReadingFont,
  SharedPrefs,
  ThemeChoice,
} from '../storage/types.ts';
import { hasNewerMarks, hasNewerText, marksLater, mergeDraft } from '../storage/merge.ts';
import { cleanName, daysLeft, isDraft, newDraft, titleOf } from './model.ts';

/**
 * What the editor pane shows: the source alone, the source with the preview
 * beside it, or the preview alone for reading.
 */
export type Mode = 'write' | 'split' | 'read';

export interface State {
  drafts: Draft[];
  /** Deleted drafts that can still be brought back, the latest first. */
  trash: Draft[];
  activeId: string | null;
  mode: Mode;
  /**
   * Nothing but the text: the rail and the bars step away, in whichever view
   * is on, and the view can still change inside it. Kept for the session
   * only; a new tab opens with everything in place.
   */
  focus: boolean;
  /** The width focus holds the text at, in pixels; `null` for the measure. */
  focusWidth: number | null;
  theme: ThemeChoice;
  readingFont: ReadingFont;
  lineNumbers: boolean;
  searchOpen: boolean;
  /** The find-and-replace bar over the source. */
  findOpen: boolean;
  /** The settings panel: backup, export, theme, about. */
  settingsOpen: boolean;
  /** The drafts list, when it is an overlay (narrow screens) rather than a rail. */
  railOpen: boolean;
  /** The list folded away on a wide window, where it stands beside the text. */
  railHidden: boolean;
  /** The "recently deleted" panel. */
  trashOpen: boolean;
  spellcheck: boolean;
  /** The draft whose name is being typed in the rail, in place of its title. */
  renaming: string | null;
  query: string;
  cursor: number;
  status: string;
  /**
   * Whether typed text is still waiting for the disk. The status says "saved"
   * only once it is false, so the word means what it says.
   */
  saving: boolean;
  /**
   * The last write was refused. It stays true — the status keeps saying so —
   * until a write lands, which the store keeps retrying on its own.
   */
  saveFailed: boolean;
  /** A draft was just deleted and can still be brought back. */
  deleted: boolean;
  /** When that delete happened, so the undo countdown restarts on each one. */
  deletedAt: number;
  /**
   * A version updated to whose news has not been looked at yet. Settings is
   * flagged until it is opened; the About section points at it while open.
   */
  whatsNew: string | null;
  /** The major version introducing itself over the page, once. */
  announce: string | null;
  /** When every draft was last backed up; the rail says how long ago. */
  lastBackup: number | null;
  /**
   * Bumped whenever the open draft's text is replaced from outside the editor
   * — another tab, a restored backup — so the page knows to load it again.
   * Typing never bumps it: the editor already holds what was typed.
   */
  replaced: number;
  loaded: boolean;
  /**
   * The disk could not be read at boot. The page still opens, on a draft of
   * its own, so whatever is typed is kept and saved if the disk lets it; the
   * status says so until the tab is reloaded.
   */
  loadFailed: boolean;
}

const SAVE_DEBOUNCE = 250;
/** How soon a refused write is tried again, with nothing typed to prompt it. */
const SAVE_RETRY = 3000;
/** How long the notice after a delete offers to undo it. */
export const UNDO_WINDOW = 6000;
/** How long a deleted draft waits in "recently deleted". */
export const TRASH_DAYS = 30;
/** A notice stays long enough to be read: a little longer for each character. */
const noticeTime = (message: string) => Math.max(1800, message.length * 60);
/**
 * Synchronous mirror of the drafts being written. IndexedDB writes are async and
 * a tab that closes right after a keystroke may cut one short; localStorage is
 * synchronous, so the last character always survives and boot reconciles it.
 *
 * Each page keeps one of its own, under this name and something of its own
 * after it: a tab and the side panel closing together would otherwise clear
 * each other's. The next page to open takes over whatever it finds — including
 * the one mirror, by this very name, that versions before 2.0 kept.
 */
const PENDING_KEY = 'scratchpad.pending.v1';

interface Pending {
  draft: Draft;
  /** Ordering marker, so a finished write can tell whether it is stale. */
  revision: number;
  /** Whether this draft's text is in the synchronous mirror. */
  mirrored: boolean;
}

/** What a restore does, or would do: drafts added, updated, already here. */
export interface ImportPreview {
  added: number;
  updated: number;
  same: number;
}

const noSync: DraftSync = { publish() {}, subscribe() {} };

/** `theme` is the synchronous best guess, so the first paint does not flash. */
export function createStore(
  drafts: DraftStore,
  prefs: PrefsStore,
  theme: ThemeChoice,
  sync: DraftSync = noSync,
) {
  const last = prefs.peek?.() ?? {};
  const state: State = {
    drafts: [],
    trash: [],
    activeId: null,
    mode: last.mode ?? 'write',
    focus: false,
    focusWidth: null,
    theme,
    readingFont: 'sans',
    lineNumbers: false,
    searchOpen: false,
    findOpen: false,
    settingsOpen: false,
    railOpen: false,
    railHidden: last.railHidden ?? false,
    trashOpen: false,
    spellcheck: false,
    renaming: null,
    query: '',
    cursor: 0,
    status: '',
    saving: false,
    saveFailed: false,
    deleted: false,
    deletedAt: 0,
    whatsNew: null,
    announce: null,
    lastBackup: null,
    replaced: 0,
    loaded: false,
    loadFailed: false,
  };

  const listeners = new Set<(state: State) => void>();
  let saveTimer: number | undefined;
  /**
   * The drafts waiting to be written, keyed by id. One slot used to be enough
   * until it wasn't: creating, deleting or merely switching drafts schedules a
   * save for a *different* draft, and inside the debounce that dropped the
   * pending write of the draft being left behind — along with its mirror.
   */
  const dirty = new Map<string, Pending>();
  const ownMirror = `${PENDING_KEY}.${Math.random().toString(36).slice(2)}`;
  /** What the editor holds before there is a draft to put it in; see `load`. */
  let typedEarly = () => '';
  let revision = 0;
  /** A view was picked in this tab, so the remembered one is out of date. */
  let modeChosen = false;
  /** The view reading was entered from, and goes back to. */
  let beforeRead: Exclude<Mode, 'read'> = 'write';
  let statusTimer: number | undefined;
  /**
   * The draft the last delete took, and the empty one created in its place
   * when it was the only draft — which undoing makes pointless again.
   */
  let undo: { draft: Draft; replacement: string | null } | null = null;
  let undoTimer: number | undefined;
  /** What other tabs said before this one had read the disk. */
  const early: DraftEvent[] = [];
  /**
   * The blank draft put up here when another tab deleted the last one. That
   * tab writes a blank of its own in its place, and when it arrives this one
   * gives way to it, rather than leaving two "untitled" behind.
   */
  let standIn: string | null = null;

  const notify = () => listeners.forEach((listener) => listener(state));

  function active(): Draft | null {
    return state.drafts.find((draft) => draft.id === state.activeId) ?? null;
  }

  function sort() {
    state.drafts.sort((a, b) => b.updatedAt - a.updatedAt);
    state.trash.sort((a, b) => (b.trashAt ?? 0) - (a.trashAt ?? 0));
  }

  /** A draft by id, deleted or not. */
  const known = (id: string) =>
    state.drafts.find((draft) => draft.id === id) ??
    state.trash.find((draft) => draft.id === id);

  /** Puts a draft in the list its own `trashed` says, and only there. */
  function place(draft: Draft) {
    state.drafts = state.drafts.filter((other) => other.id !== draft.id);
    state.trash = state.trash.filter((other) => other.id !== draft.id);
    (draft.trashed ? state.trash : state.drafts).push(draft);
  }

  function setTrashed(draft: Draft, on: boolean) {
    if (on) draft.trashed = true;
    else delete draft.trashed;
    // Never before its last edit, even by a clock gone wrong: the days it has
    // left are counted from here.
    draft.trashAt = Math.max(Date.now(), draft.updatedAt, (draft.trashAt ?? 0) + 1);
    place(draft);
    sort();
  }

  /**
   * Off the disk for good, here and in the other tabs. With the disk away it
   * stays there, and is back on the next open; no caller can do more.
   */
  async function erase(id: string, ifEmpty = false) {
    if (dirty.delete(id)) mirror();
    syncSaving();
    try {
      await drafts.remove(id);
    } catch {
      return;
    }
    sync.publish(ifEmpty ? { type: 'remove', id, ifEmpty } : { type: 'remove', id });
  }

  /**
   * Text waiting for the disk, not a caret or a scroll position: those save
   * too, but an arrow key that flipped the status to "saving" would be noise.
   * Returns whether it changed, so the async path knows to repaint.
   */
  function syncSaving(): boolean {
    const saving = [...dirty.values()].some((entry) => entry.mirrored);
    if (saving === state.saving) return false;
    state.saving = saving;
    return true;
  }

  function forgetUndo() {
    if (undoTimer) clearTimeout(undoTimer);
    undoTimer = undefined;
    undo = null;
    state.deleted = false;
  }

  /**
   * Rewrites this page's mirror from what is still pending, which is the only
   * way it can never be cleared out from under an unsaved keystroke. Caret-only
   * moves stay out of it — a whole draft written on every arrow key is not
   * worth it — except under `all`, which is the tab going away for good.
   * Returns whether it holds them all.
   */
  function mirror(all = false): boolean {
    const pending = [...dirty.values()]
      .filter((entry) => all || entry.mirrored)
      .map((entry) => entry.draft);
    try {
      if (pending.length) localStorage.setItem(ownMirror, JSON.stringify(pending));
      else localStorage.removeItem(ownMirror);
      return true;
    } catch {
      // Private mode or a full profile: the debounced save still runs.
      return false;
    }
  }

  /**
   * The mirrors other pages left, and the drafts in them: a list, or in the
   * first versions a lone draft. One that cannot be read holds nothing back.
   */
  function leftBehind(): { keys: string[]; drafts: Draft[] } {
    const keys: string[] = [];
    const found: Draft[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)!;
        if (key.startsWith(PENDING_KEY) && key !== ownMirror) keys.push(key);
      }
    } catch {
      /* no storage to look in */
    }
    for (const key of keys) {
      try {
        const left = JSON.parse(localStorage.getItem(key)!) as unknown;
        found.push(...(Array.isArray(left) ? left : [left]).filter(isDraft));
      } catch {
        /* not a list of drafts: it goes with the others */
      }
    }
    return { keys, drafts: found };
  }

  /**
   * Writes everything that is waiting. A draft stops being pending only once
   * its write has landed: a rejected put keeps both the draft and its mirror,
   * and the status says "not saved" until a later flush — the next keystroke,
   * or the retry scheduled here — gets it through.
   */
  async function flush() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = undefined;
    let failed = false;
    for (const [id, entry] of [...dirty]) {
      // Deleted while the writes before it were in flight: writing it now
      // would put it back on the disk.
      if (!dirty.has(id)) continue;
      try {
        await drafts.put(entry.draft);
      } catch {
        failed = true;
        continue;
      }
      sync.publish({ type: 'put', draft: entry.draft });
      // Only the revision just written is cleared. A draft is one mutable
      // object and the put copied it as it was at the call, so an edit that
      // landed while it was in flight is not covered by it and stays pending.
      if (dirty.get(id)?.revision === entry.revision) dirty.delete(id);
    }
    mirror();
    const changed = syncSaving();
    if (failed !== state.saveFailed) {
      state.saveFailed = failed;
      notify();
    } else if (changed) notify();
    if (failed && !saveTimer)
      saveTimer = window.setTimeout(() => void flush(), SAVE_RETRY);
  }

  function scheduleSave(draft: Draft, textChanged = true) {
    dirty.set(draft.id, {
      draft,
      revision: ++revision,
      mirrored: textChanged || (dirty.get(draft.id)?.mirrored ?? false),
    });
    if (textChanged) mirror();
    syncSaving();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void flush(), SAVE_DEBOUNCE);
  }

  /**
   * Takes in a draft written elsewhere — by another tab, or out of a backup —
   * if it is newer than the copy here. The copy is updated in place: a save
   * already queued for it holds the same object, so it writes the newer text
   * instead of putting the stale one back. The open draft keeps this tab's
   * caret and reading position; only its text moves.
   */
  function adopt(incoming: Draft): 'added' | 'updated' | 'kept' {
    const local = known(incoming.id);
    if (!local) {
      place({ ...incoming });
      return 'added';
    }
    // The text and its marks are weighed apart (`merge.ts`): a rename or a pin
    // comes with the same text, and must still get here.
    const newerText = hasNewerText(local, incoming);
    if (!newerText && !hasNewerMarks(local, incoming)) return 'kept';
    const { caret, scroll } = local;
    const merged = mergeDraft(local, incoming, newerText);
    for (const key of Object.keys(local) as (keyof Draft)[])
      if (!(key in merged)) delete local[key];
    Object.assign(local, merged);
    if (local.id === state.activeId) {
      if (caret === undefined) delete local.caret;
      else local.caret = caret;
      if (scroll === undefined) delete local.scroll;
      else local.scroll = scroll;
      if (newerText) state.replaced += 1;
    }
    place(local);
    stepAway();
    return 'updated';
  }

  /**
   * How a draft from a backup relates to what is here: new, newer than the
   * copy here, or nothing to do — the same text, or an older one. `coming` is
   * the text a preview has already counted in, so it adds up to what the
   * restore itself would do when the backup holds the same text twice.
   */
  function classify(incoming: Draft, coming?: Set<string>): keyof ImportPreview {
    const local = state.drafts.find((draft) => draft.id === incoming.id);
    // Deleted here: restoring a backup that holds it brings it back.
    if (!local && known(incoming.id)) return 'added';
    if (!local) {
      const here =
        coming?.has(incoming.text) ||
        state.drafts.some((draft) => draft.text === incoming.text);
      return here ? 'same' : 'added';
    }
    return hasNewerText(local, incoming) || hasNewerMarks(local, incoming)
      ? 'updated'
      : 'same';
  }

  /**
   * Whether a draft holds anything to keep: text, or a name given to it on
   * purpose, or a pin. Only a draft with none is cleared away, or deleted
   * without a stay in "recently deleted".
   */
  function worthKeeping(draft: Draft): boolean {
    return !!draft.text.trim() || !!draft.name || !!draft.pinned;
  }

  /**
   * Takes away a blank draft the app put up itself. One the writer made stays,
   * blank or not, until they delete it: leaving it is not deleting it.
   */
  function dropIfEmpty(id: string | null) {
    const draft = state.drafts.find((other) => other.id === id);
    if (!draft || worthKeeping(draft)) return;
    state.drafts = state.drafts.filter((other) => other !== draft);
    void erase(draft.id, true);
  }

  /**
   * Settings closing, by whatever closes them: the news they showed leaves
   * the status with them. Every path out comes through here.
   */
  function closeSettings() {
    if (!state.settingsOpen) return;
    state.settingsOpen = false;
    state.whatsNew = null;
  }

  /**
   * A draft taken up — opened or created: every panel closes onto its text,
   * in the view that was on.
   */
  function toText() {
    state.searchOpen = false;
    closeSettings();
    state.railOpen = false;
    state.renaming = null;
    state.query = '';
    state.trashOpen = false;
  }

  /**
   * The open draft went — deleted in another tab — so the page moves to the
   * newest one left. With none left, a blank holds the page up until the one
   * the other tab wrote in its place arrives here.
   */
  function stepAway() {
    if (state.activeId === null || active()) return;
    if (!state.drafts.length) {
      const fresh = newDraft();
      state.drafts.push(fresh);
      standIn = fresh.id;
    }
    sort();
    state.activeId = state.drafts[0]!.id;
  }

  /**
   * A draft another tab deleted, or cleared away as empty. One it cleared
   * away stays here if it is not empty here — typed into before that tab saw
   * it — and is written back, since the disk just lost it; and it stays if it
   * is the page open here, which is where the next keystroke goes.
   */
  function forget(id: string, ifEmpty = false) {
    const local = known(id);
    if (!local) return;
    if (ifEmpty && (worthKeeping(local) || id === state.activeId)) {
      if (worthKeeping(local)) scheduleSave(local);
      return;
    }
    state.drafts = state.drafts.filter((draft) => draft !== local);
    state.trash = state.trash.filter((draft) => draft !== local);
    if (dirty.delete(id)) mirror();
    syncSaving();
    stepAway();
  }

  /** The blank another tab wrote arrived: the stand-in here gives way to it. */
  function giveWay(incoming: Draft) {
    const stand = state.drafts.find((draft) => draft.id === standIn);
    if (!stand || worthKeeping(stand)) {
      standIn = null;
      return;
    }
    if (worthKeeping(incoming)) return;
    standIn = null;
    if (state.activeId === stand.id) state.activeId = incoming.id;
    dropIfEmpty(stand.id);
  }

  function receive(event: DraftEvent) {
    if (!state.loaded) {
      early.push(event);
      return;
    }
    if (event.type === 'prefs') Object.assign(state, event.prefs);
    else if (event.type === 'remove') forget(event.id, event.ifEmpty);
    else if (adopt(event.draft) === 'added' && standIn) giveWay(event.draft);
    sort();
    notify();
  }

  sync.subscribe(receive);

  /** A choice made here: kept, and followed by every page that is open. */
  function choose(prefsChange: Partial<SharedPrefs>) {
    Object.assign(state, prefsChange);
    void prefs.write(prefsChange);
    sync.publish({ type: 'prefs', prefs: prefsChange });
    notify();
  }

  const api = {
    get state() {
      return state;
    },
    active,
    subscribe(listener: (state: State) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /**
     * Loads what is on disk. Anything typed before this lands is kept.
     *
     * `typedBeforeLoad` is a getter, not a string, and that matters: it is read
     * when the disk answers, not when the load starts. `write` has nowhere to
     * put a keystroke until there is an active draft, so everything typed
     * during the gap lives only in the editor — reading it eagerly would
     * capture the empty document the editor was born with and then overwrite
     * the writer's first sentence with what came off the disk.
     */
    async load(typedBeforeLoad: () => string) {
      typedEarly = typedBeforeLoad;
      // A disk that cannot be read must not leave the page without a draft:
      // `write` would have nowhere to put a keystroke, not even the mirror.
      const [stored, saved] = await Promise.all([
        drafts.all().catch(() => {
          state.loadFailed = true;
          return [];
        }),
        prefs.read(),
      ]);
      state.drafts = stored;

      // A mirror wins unless the disk is strictly newer. Each survivor is
      // scheduled rather than written here: a put that fails during boot must
      // not take the mirror — or the load — down with it, and `flush` already
      // knows how to hold on and try again.
      const left = leftBehind();
      for (const pending of left.drafts) {
        const disk = state.drafts.find((draft) => draft.id === pending.id);
        const textWins = !disk || disk.updatedAt <= pending.updatedAt;
        // A rename waiting in the mirror is kept even under newer text.
        if (!textWins && !marksLater(pending, disk)) continue;
        const kept = disk ? mergeDraft(disk, pending, textWins) : pending;
        state.drafts = [kept, ...state.drafts.filter((draft) => draft.id !== pending.id)];
        scheduleSave(kept);
      }
      // What was worth keeping is in this page's own mirror now.
      if (mirror()) for (const key of left.keys) localStorage.removeItem(key);
      state.trash = state.drafts.filter((draft) => draft.trashed);
      state.drafts = state.drafts.filter((draft) => !draft.trashed);
      for (const draft of state.trash.filter((old) => daysLeft(old, TRASH_DAYS) <= 0)) {
        state.trash = state.trash.filter((other) => other !== draft);
        void erase(draft.id);
      }

      if (saved.theme) state.theme = saved.theme;
      // Unless a view was already picked while the disk was answering.
      if (saved.mode && !modeChosen) state.mode = saved.mode;
      if (saved.readingFont) state.readingFont = saved.readingFont;
      if (saved.lineNumbers !== undefined) state.lineNumbers = saved.lineNumbers;
      if (saved.focusWidth !== undefined) state.focusWidth = saved.focusWidth;
      if (saved.lastBackup !== undefined) state.lastBackup = saved.lastBackup;
      // Kept on the disk until settings is opened: a flag nobody saw in the
      // session it arrived in is still there in the next one.
      if (saved.whatsNew) state.whatsNew = saved.whatsNew;
      // Forgotten on the disk as it goes on screen: it is shown once.
      if (saved.announce) {
        state.announce = saved.announce;
        void prefs.write({ announce: null });
      }
      if (saved.railHidden !== undefined) state.railHidden = saved.railHidden;
      if (saved.spellcheck !== undefined) state.spellcheck = saved.spellcheck;
      state.activeId =
        (saved.activeId && state.drafts.some((draft) => draft.id === saved.activeId)
          ? saved.activeId
          : state.drafts[0]?.id) ?? null;

      // Characters typed while the disk was still answering become their own
      // draft: nothing the writer typed is ever thrown away.
      const typed = typedBeforeLoad();
      if (typed.trim()) {
        const draft = newDraft(typed);
        state.drafts.unshift(draft);
        state.activeId = draft.id;
        scheduleSave(draft);
      } else if (!state.drafts.length) {
        const draft = newDraft();
        state.drafts.push(draft);
        state.activeId = draft.id;
      }

      sort();
      state.loaded = true;
      for (const event of early.splice(0)) receive(event);
      notify();
      return active();
    },

    write(text: string, caret: number) {
      const draft = active();
      if (!draft) return;
      draft.text = text;
      draft.caret = caret;
      // Never backwards, even against a clock that has been wrong: the disk
      // and the other tabs keep whichever copy is newer, and this one is.
      draft.updatedAt = Math.max(Date.now(), draft.updatedAt + 1);
      // The rail is ordered by the last change, and this is one: the draft
      // being written moves to the top now, not at the next reload.
      sort();
      scheduleSave(draft);
      notify();
    },

    moveCaret(caret: number) {
      const draft = active();
      if (!draft || draft.caret === caret) return;
      draft.caret = caret;
      scheduleSave(draft, false);
    },

    /** Where the reading view stands, as a fraction; see `Draft.scroll`. */
    moveScroll(scroll: number) {
      const draft = active();
      if (!draft || draft.scroll === scroll) return;
      draft.scroll = scroll;
      scheduleSave(draft, false);
    },

    /** The rail's title for this draft turns into a field to type a name in. */
    startRename(id: string) {
      if (!state.drafts.some((draft) => draft.id === id)) return;
      state.renaming = id;
      notify();
    },

    cancelRename() {
      if (state.renaming === null) return;
      state.renaming = null;
      notify();
    },

    /**
     * Gives the draft a name, or takes it away when nothing is left of what
     * was typed. A rename is not an edit: the text, its date and the rail's
     * order stay as they were, and only the name's own clock moves. It goes
     * to the mirror like typed text does, since it is as much the writer's.
     */
    rename(id: string, typed: string) {
      state.renaming = null;
      const draft = state.drafts.find((other) => other.id === id);
      if (draft) {
        const name = cleanName(typed);
        // Typing back the title the text already gives is not naming it.
        const unchanged =
          name === draft.name || (!draft.name && name === titleOf(draft.text));
        if (!unchanged) {
          if (name && name !== titleOf(draft.text)) draft.name = name;
          else delete draft.name;
          draft.nameAt = Math.max(Date.now(), (draft.nameAt ?? 0) + 1);
          scheduleSave(draft);
        }
      }
      notify();
    },

    open(id: string) {
      // Opening the draft that is already active still means "take me to it":
      // it closes search and leaves preview. Returning early skipped that.
      const same = state.activeId === id;
      state.activeId = id;
      toText();
      if (!same) void prefs.write({ activeId: id });
      notify();
    },

    /**
     * A new draft, empty or holding a dropped file. A file opens at its top:
     * the caret is where the reading starts, not past the last line. `at`
     * dates the draft, for a dropped file: it comes in as old as the file is,
     * never later than now. Blank drafts are as many as the writer asks for.
     */
    create(text = '', at?: number) {
      const draft = newDraft(text);
      draft.caret = 0;
      if (at !== undefined && Number.isFinite(at)) {
        draft.createdAt = draft.updatedAt = Math.min(at, draft.updatedAt);
      }
      state.drafts.unshift(draft);
      state.activeId = draft.id;
      toText();
      // A blank page has nothing to read.
      if (state.mode === 'read' && !text) state.mode = beforeRead;
      void prefs.write({ activeId: draft.id });
      scheduleSave(draft);
      notify();
    },

    /** Pinning is not an edit: the text, its date and its place in time stay. */
    setPinned(id: string, on: boolean) {
      const draft = state.drafts.find((other) => other.id === id);
      if (!draft || !!draft.pinned === on) return;
      if (on) draft.pinned = true;
      else delete draft.pinned;
      draft.pinAt = Math.max(Date.now(), (draft.pinAt ?? 0) + 1);
      scheduleSave(draft);
      notify();
    },

    /**
     * Deletes the open draft. It goes at once, with no question: it waits in
     * "recently deleted", and the notice offers it straight back. An empty
     * draft has nothing to bring back, so it is simply gone.
     */
    async remove() {
      const draft = active();
      if (!draft) return;
      forgetUndo();
      const keep = worthKeeping(draft);
      if (keep) setTrashed(draft, true);
      else state.drafts = state.drafts.filter((other) => other !== draft);
      let replacement: string | null = null;
      if (!state.drafts.length) {
        const fresh = newDraft();
        state.drafts.push(fresh);
        replacement = fresh.id;
        scheduleSave(fresh);
      }
      if (keep) {
        scheduleSave(draft);
        undo = { draft, replacement };
        state.deleted = true;
        state.deletedAt = Date.now();
        undoTimer = window.setTimeout(() => {
          forgetUndo();
          notify();
        }, UNDO_WINDOW);
      }
      // The next draft is on screen before the disk is asked to forget this one.
      state.activeId = state.drafts[0]?.id ?? null;
      void prefs.write({ activeId: state.activeId });
      notify();
      // Written now rather than after the pause: the other tabs follow at once.
      if (keep) await flush();
      else await erase(draft.id);
    },

    /**
     * Brings the last deleted draft back where it was in the rail. The empty
     * draft that stood in for it goes, unless something was typed there in
     * the meantime.
     */
    undoRemove(): boolean {
      if (!undo) return false;
      const { draft, replacement } = undo;
      forgetUndo();
      api.restoreDraft(draft.id);
      dropIfEmpty(replacement);
      notify();
      return true;
    },

    /** Out of "recently deleted", back in the rail, and on screen. */
    restoreDraft(id: string) {
      const draft = state.trash.find((other) => other.id === id);
      if (!draft) return;
      if (undo?.draft === draft) forgetUndo();
      setTrashed(draft, false);
      scheduleSave(draft);
      state.activeId = id;
      toText();
      void prefs.write({ activeId: id });
      notify();
    },

    /** Deleted for good: one draft of the trash, or all of it. */
    async purge(id?: string) {
      const gone = state.trash.filter((draft) => id === undefined || draft.id === id);
      if (undo && gone.includes(undo.draft)) forgetUndo();
      state.trash = state.trash.filter((draft) => !gone.includes(draft));
      notify();
      await Promise.all(gone.map((draft) => erase(draft.id)));
    },

    /** What restoring these drafts would do, without doing it. */
    previewImport(incoming: Draft[]): ImportPreview {
      const preview = { added: 0, updated: 0, same: 0 };
      const coming = new Set<string>();
      for (const draft of incoming) {
        const kind = classify(draft, coming);
        preview[kind] += 1;
        if (kind !== 'same') coming.add(draft.text);
      }
      return preview;
    },

    /**
     * Drafts out of a backup or a zip of notes. Each one is written to the
     * disk only if it is new here or newer than the copy here; a draft whose
     * text is already here word for word — the same notes restored twice — is
     * not added again. A draft open here stays open, blank or not.
     */
    importDrafts(incoming: Draft[]): ImportPreview {
      const outcome = { added: 0, updated: 0, same: 0 };
      for (const draft of incoming) {
        const kind = classify(draft);
        outcome[kind] += 1;
        if (kind === 'same') continue;
        adopt(draft);
        const local = known(draft.id)!;
        if (local.trashed) setTrashed(local, false);
        scheduleSave(local);
      }
      sort();
      if (!state.drafts.some((draft) => draft.id === state.activeId)) {
        state.activeId = state.drafts[0]?.id ?? null;
        void prefs.write({ activeId: state.activeId });
      }
      notify();
      return outcome;
    },

    markBackedUp: (at = Date.now()) => choose({ lastBackup: at }),

    setMode(mode: Mode) {
      if (state.mode === mode) return;
      if (mode === 'read' && state.mode !== 'read') beforeRead = state.mode;
      state.mode = mode;
      modeChosen = true;
      // Reading is for now: the next tab opens ready to type.
      if (mode !== 'read') void prefs.write({ mode });
      // Reading has no source to search; Chrome's own find covers the page.
      if (mode === 'read') state.findOpen = false;
      notify();
    },

    /** In and out of focus, the view stays what it was. */
    setFocus(on: boolean) {
      if (state.focus === on) return;
      state.focus = on;
      if (on) {
        closeSettings();
        state.searchOpen = false;
        state.railOpen = false;
        state.trashOpen = false;
      }
      notify();
    },

    /**
     * Each view's chord is a switch: pressed again, split goes back to `write`,
     * and read to whichever view it came from.
     */
    toggleMode(mode: Exclude<Mode, 'write'>) {
      const back = mode === 'read' ? beforeRead : 'write';
      api.setMode(state.mode === mode ? back : mode);
    },

    setTheme: (theme: ThemeChoice) => choose({ theme }),
    setReadingFont: (readingFont: ReadingFont) => choose({ readingFont }),
    setLineNumbers: (lineNumbers: boolean) => choose({ lineNumbers }),
    setSpellcheck: (spellcheck: boolean) => choose({ spellcheck }),

    setFocusWidth(focusWidth: number | null) {
      if (state.focusWidth === focusWidth) return;
      state.focusWidth = focusWidth;
      void prefs.write({ focusWidth });
      notify();
    },

    setRailHidden(railHidden: boolean) {
      if (state.railHidden === railHidden) return;
      state.railHidden = railHidden;
      void prefs.write({ railHidden });
      notify();
    },

    setTrash(open: boolean) {
      if (state.trashOpen === open) return;
      state.trashOpen = open;
      if (open) {
        state.railOpen = false;
        state.searchOpen = false;
        closeSettings();
      }
      notify();
    },

    dismissNews() {
      if (!state.announce) return;
      state.announce = null;
      notify();
    },

    setFind(open: boolean) {
      if (state.findOpen === open) return;
      state.findOpen = open;
      notify();
    },

    /**
     * Opening settings is seeing the news: it is cleared on the disk at once,
     * but stays marked in the About section until the panel closes.
     */
    setSettings(open: boolean) {
      if (state.settingsOpen === open) return;
      if (!open) {
        closeSettings();
        notify();
        return;
      }
      state.settingsOpen = true;
      // Opening settings is seeing the news; the dot goes on close.
      if (state.whatsNew) void prefs.write({ whatsNew: null });
      state.searchOpen = false;
      state.railOpen = false;
      state.trashOpen = false;
      notify();
    },

    setSearch(open: boolean) {
      state.searchOpen = open;
      if (open) {
        state.railOpen = false;
        state.trashOpen = false;
        closeSettings();
      }
      state.query = '';
      state.cursor = 0;
      notify();
    },

    setRail(open: boolean) {
      if (state.railOpen === open) return;
      state.railOpen = open;
      notify();
    },

    setQuery(query: string) {
      state.query = query;
      state.cursor = 0;
      notify();
    },

    moveCursor(delta: number, total: number) {
      state.cursor = Math.max(0, Math.min(state.cursor + delta, Math.max(total - 1, 0)));
      notify();
    },

    flash(message: string) {
      state.status = message;
      notify();
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = window.setTimeout(() => {
        state.status = '';
        notify();
      }, noticeTime(message));
    },

    flush,
    /** Last-resort save when the tab is going away: synchronous by design. */
    flushSync() {
      // Nothing is coming after this, so the caret rides along too.
      if (state.loaded) {
        mirror(true);
        // The other pages hear of it now. After the write there may be nobody
        // here to tell them, and one with the same draft open would go on from
        // its own copy, over these last words.
        for (const { draft } of dirty.values()) sync.publish({ type: 'put', draft });
        return;
      }
      // Closed before the disk answered: what was typed is in no draft yet, and
      // becomes one when a page next opens. If this one is only out of sight,
      // `load` makes the draft, and writes over this.
      const typed = typedEarly();
      if (!typed.trim()) return;
      try {
        localStorage.setItem(ownMirror, JSON.stringify([newDraft(typed)]));
      } catch {
        /* nowhere left to put it */
      }
    },
  };

  return api;
}
