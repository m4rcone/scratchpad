/**
 * Scratchpad page: wiring only.
 *
 * Nothing waits on IndexedDB: the editor is up and focused before the disk is
 * asked, and whatever gets typed while it answers survives (see `store.load`).
 * The preview, with the parser behind it, is loaded only once it is shown.
 */
import {
  backupName,
  draftsFromArchive,
  exportName,
  markdownEntries,
  readBackup,
  writeBackup,
} from '../app/backup.ts';
import { createBar } from '../app/bar.ts';
import type { Action } from '../app/bar.ts';
import { createEditor } from '../app/editor.ts';
import { createFind } from '../app/find.ts';
import { withKey } from '../app/html.ts';
import { closeMenu, menuOpen } from '../app/menu.ts';
import { createNews } from '../app/news.ts';
import { createRail } from '../app/rail.ts';
import { createReader } from '../app/reader.ts';
import { createSearch, searchResults } from '../app/search.ts';
import { createSettings } from '../app/settings.ts';
import type { PendingRestore } from '../app/settings.ts';
import { createStatus } from '../app/status.ts';
import { createStore } from '../app/store.ts';
import type { Mode, State } from '../app/store.ts';
import { toggleTask } from '../app/tasks.ts';
import { outlineOf } from '../app/toc.ts';
import { createTrash } from '../app/trash.ts';
import { draftTitle, isArchive, isBackupFile, isTextFile, slugOf } from '../app/model.ts';
import { isMod, isTouch, shortcutKey } from '../app/platform.ts';
import { strings } from '../app/strings.ts';
import { applyTheme, bootTheme, effectiveTheme, systemTheme } from '../app/theme.ts';
import { readZip, writeZip } from '../app/zip.ts';
import { broadcastSync } from '../storage/broadcast.ts';
import { indexedDbStore } from '../storage/indexeddb.ts';
import { MIN_FOCUS_WIDTH, prefsStore } from '../storage/prefs.ts';
import type { Draft, ThemeChoice } from '../storage/types.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const shellEl = $('shell');
const railEl = $('rail');
const sheetEl = $('sheet');
const panesEl = $('panes');
const previewEl = $('preview');
const findEl = $('find');
const hintsEl = $('hints');
const noticeEl = $('notice');
const searchEl = $('search');
const settingsEl = $('settings');
const trashEl = $('trash');
/** The list opens over the text, and the two panes do not fit side by side. */
const narrow = window.matchMedia('(max-width: 720px)');

// A pinned theme is known synchronously: `boot.js` has the first frame right
// already, and so is the palette mermaid bakes into the diagrams it draws.
const theme = bootTheme();
applyTheme(theme);

const store = createStore(indexedDbStore(), prefsStore(), theme, broadcastSync());
const editor = createEditor($('source'));
editor.focus();
const find = createFind(findEl, editor, closeFind, (message) => store.flash(message));

/** The view on screen: split needs two columns, and a narrow window has one. */
const viewOf = (state: State): Mode =>
  state.mode === 'split' && narrow.matches ? 'write' : state.mode;

/** The keyboard goes to what is on screen: the text, or the page being read. */
function focusText(): void {
  if (viewOf(store.state) === 'read') previewEl.focus({ preventScroll: true });
  else editor.focus();
}

const reader = createReader(
  previewEl,
  editor,
  tickTask,
  () => viewOf(store.state) === 'split',
);

// Outside the extension (vite dev) there is no manifest to read a version from.
const inExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id;
const version = inExtension ? chrome.runtime.getManifest().version : '';
const place = !inExtension ? 'page' : location.search === '?panel' ? 'panel' : 'tab';

const bar = createBar($('bar'), $('dock'), place, {
  view(mode) {
    // Where split shows as write, write is the way back from reading: choosing
    // it must not cost the split a wide window goes back to.
    if (mode !== 'write' || !narrow.matches) store.setMode(mode);
    else if (store.state.mode === 'read') store.toggleMode('read');
    focusText();
  },
  action: act,
  format: (format) => editor.format(format),
  heading: goToHeading,
});
const paintRail = createRail(railEl);
const status = createStatus($('status'), noticeEl);
const search = createSearch(searchEl);
const paintSettings = createSettings(settingsEl, version);
const paintTrash = createTrash(trashEl, {
  restore(id) {
    store.restoreDraft(id);
    focusText();
  },
  erase: (id) => void store.purge(id),
  close: closeTrash,
});
const paintNews = createNews($('news'), () => {
  store.dismissNews();
  focusText();
});

/** A backup that was read and is waiting for the writer to say "restore". */
let pendingRestore: PendingRestore | null = null;
/**
 * One file picker for the settings' two buttons, kept outside the panel's
 * markup, which is rebuilt; what it accepts is set by the button that opens it.
 */
const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.hidden = true;
document.body.append(fileInput);

let results: Draft[] = [];
let shownId: string | null = null;
let lastView: Mode | null = null;
let lastTheme = effectiveTheme(theme);
let lastReplaced = store.state.replaced;
let lastColumn = '';
let searchWasOpen = false;
let findWasOpen = false;
let settingsWasOpen = false;
let trashWasOpen = false;
/** True while an edge of the focus column is held: the drag owns the width. */
let dragging = false;

function paint(state: State): void {
  const active = store.active();
  const switched = !!active && active.id !== shownId;
  const rewritten = state.replaced !== lastReplaced;
  lastReplaced = state.replaced;

  // Only when the draft itself changed — another one, or this one rewritten by
  // another tab or a restore: setting it on every keystroke would fight the
  // caret and wipe the undo history.
  if (active && (switched || rewritten)) {
    editor.show(active.id, active.text, active.caret);
    shownId = active.id;
    refreshOutline();
  }

  searchEl.hidden = !state.searchOpen;
  settingsEl.hidden = !state.settingsOpen;
  trashEl.hidden = !state.trashOpen;
  if (!state.settingsOpen) pendingRestore = null;
  paintSettings(state, pendingRestore);
  paintTrash(state);
  // Into the panel with the keyboard, so tab and escape work from the start.
  if (state.settingsOpen && !settingsWasOpen)
    settingsEl.querySelector<HTMLElement>('[data-action="backup"]')?.focus();
  if (state.trashOpen && !trashWasOpen)
    trashEl.querySelector<HTMLElement>('[data-action]')?.focus();
  settingsWasOpen = state.settingsOpen;
  trashWasOpen = state.trashOpen;
  // What is under a panel is out of reach — no click, no tab stop — until it
  // closes.
  const covered = state.searchOpen || state.settingsOpen || state.trashOpen;
  shellEl.inert = covered;
  sheetEl.inert = state.railOpen && narrow.matches;

  if (state.searchOpen) {
    results = searchResults(state);
    search.render(state, results);
    if (!searchWasOpen) search.focus();
  }
  searchWasOpen = state.searchOpen;

  findEl.hidden = !state.findOpen || covered;
  if (state.findOpen && !covered) find.refresh();
  if (findWasOpen && !state.findOpen) find.close();
  findWasOpen = state.findOpen;

  applyTheme(state.theme);
  const nowTheme = effectiveTheme(state.theme);
  const view = viewOf(state);
  const moved = view !== lastView;
  panesEl.dataset.mode = view;
  if (active && (moved || switched || rewritten || nowTheme !== lastTheme)) {
    const arriving = moved || switched;
    void reader.show(view !== 'write', nowTheme).then(() => {
      // Arriving at the reading view, or at another draft while in it, picks
      // the reading up where it was left.
      if (arriving && view === 'read' && store.active() === active)
        reader.setFraction(active.scroll ?? 0);
    });
  }
  lastView = view;
  lastTheme = nowTheme;

  shellEl.toggleAttribute('data-focus', state.focus);
  document.documentElement.toggleAttribute('data-rail-hidden', state.railHidden);
  if (!state.focus) shellEl.removeAttribute('data-peek');
  if (dragging) {
    // The drag sets the width as it goes and stores it when let go.
  } else if (state.focusWidth)
    shellEl.style.setProperty('--focus-width', `${state.focusWidth}px`);
  else shellEl.style.removeProperty('--focus-width');
  // The column is the lines' padding, which changes without the editor's own
  // box changing: it has to be told to measure.
  const column = `${state.focus}:${state.focusWidth}`;
  if (column !== lastColumn) {
    lastColumn = column;
    requestAnimationFrame(() => editor.refresh());
  }
  editor.setLineNumbers(state.lineNumbers && !state.focus);
  editor.setSpellcheck(state.spellcheck);
  if (state.readingFont === 'serif') document.documentElement.dataset.reading = 'serif';
  else delete document.documentElement.dataset.reading;

  // The tab strip and the history show which draft this is.
  const title = active ? draftTitle(active) : '';
  document.title = title ? `${title} – ${strings.appName}` : strings.appName;
  bar.paint(state, view, state.railHidden || narrow.matches);
  paintRail(state);
  paintNews(state);
  // An empty draft says what can be done with it; the first keystroke, or
  // anything else on screen, sends the hints away.
  hintsEl.hidden =
    isTouch ||
    !state.loaded ||
    !active ||
    !!active.text ||
    view === 'read' ||
    state.focus ||
    state.findOpen ||
    !!state.announce;
  paintStatus();
}

function paintStatus(): void {
  const reading = viewOf(store.state) === 'read';
  status.paint(store.state, editor.getText(), reading ? null : editor.position());
}

/** The contents are read a moment after the typing stops, not on every key. */
let outlineTimer: number | undefined;
function refreshOutline(): void {
  clearTimeout(outlineTimer);
  outlineTimer = window.setTimeout(
    () => bar.setOutline(outlineOf(editor.getText())),
    250,
  );
}

hintsEl.innerHTML = `
  <div class="hints__keys">
    ${strings.emptyKeys.map(([keys, label]) => `<kbd>${keys}</kbd><span>${label}</span>`).join('')}
  </div>`;

// What a file dragged over the page will become, said while it is still in
// the air. It is painted over everything but takes no pointer events, so the
// drop still lands on the window listeners below.
const dropHint = document.createElement('div');
dropHint.className = 'drop-hint';
dropHint.setAttribute('aria-hidden', 'true');
dropHint.innerHTML = `<div><strong>${strings.dropTitle}</strong>${strings.dropDetail.map((line) => `<span>${line}</span>`).join('')}</div>`;
shellEl.append(dropHint);

// The one thing focus leaves on screen besides the text: the way out, dimmed
// in a corner until the pointer comes to it.
const focusExit = document.createElement('button');
focusExit.type = 'button';
focusExit.className = 'focus-exit';
focusExit.innerHTML = withKey(strings.escKey, strings.focusExit);
focusExit.addEventListener('click', toggleFocus);
sheetEl.append(focusExit);

/**
 * In focus the bar waits past the window's edge and comes back over the text
 * while the pointer is at the top, or on the bar itself.
 */
const PEEK_EDGE = 40;
/** How close the pointer comes before an edge of the column shows. */
const HANDLE_NEAR = 48;
const handles: HTMLElement[] = [];

sheetEl.addEventListener('mousemove', (event) => {
  if (!store.state.focus) return;
  const y = event.clientY - sheetEl.getBoundingClientRect().top;
  const peek = y < PEEK_EDGE || $('bar').matches(':hover') || menuOpen();
  shellEl.toggleAttribute('data-peek', peek);
  for (const handle of handles) {
    const at = handle.getBoundingClientRect();
    const near = Math.abs(event.clientX - (at.left + at.width / 2)) < HANDLE_NEAR;
    handle.classList.toggle('is-near', near);
  }
});
sheetEl.addEventListener('mouseleave', () => {
  if (!menuOpen()) shellEl.removeAttribute('data-peek');
  for (const handle of handles) handle.classList.remove('is-near');
});

/**
 * The column's edges in focus (see `.focus-measure`). Dragging sets the width
 * on the page as it goes and keeps it once let go; a drag that never moved
 * keeps nothing. The gap is the one the stylesheet stands them off the text by
 * (`--handle-gap`).
 */
for (const side of ['start', 'end']) {
  const handle = document.createElement('div');
  handle.className = `focus-measure focus-measure--${side}`;
  handle.title = strings.focusWidthTitle;
  handle.setAttribute('aria-hidden', 'true');
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('is-dragging');
    dragging = true;
    const gutter =
      parseFloat(getComputedStyle(sheetEl).getPropertyValue('--gutter')) || 0;
    const gap =
      parseFloat(getComputedStyle(handle).getPropertyValue('--handle-gap')) || 0;
    let width = 0;
    const move = (at: PointerEvent) => {
      const box = sheetEl.getBoundingClientRect();
      const half = Math.abs(at.clientX - (box.left + box.width / 2));
      width = Math.round(
        Math.min(box.width - 2 * gutter, Math.max(MIN_FOCUS_WIDTH, 2 * (half - gap))),
      );
      shellEl.style.setProperty('--focus-width', `${width}px`);
      editor.refresh();
    };
    const end = () => {
      handle.classList.remove('is-dragging');
      dragging = false;
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      if (width) store.setFocusWidth(width);
      focusText();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
  handle.addEventListener('dblclick', () => store.setFocusWidth(null));
  sheetEl.append(handle);
  handles.push(handle);
}

store.subscribe(paint);

editor.onInput((text, caret) => {
  store.write(text, caret);
  reader.touch();
  refreshOutline();
});
editor.onCaret((caret) => {
  store.moveCaret(caret);
  paintStatus();
});
reader.onFraction((fraction) => store.moveScroll(fraction));
narrow.addEventListener('change', () => paint(store.state));

// ---------- actions ----------

async function copyAll(): Promise<void> {
  try {
    await navigator.clipboard.writeText(editor.getText());
    bar.copied();
    store.flash(strings.copied);
  } catch {
    // Clipboard denied: select the draft instead, so ⌘C is one key away.
    editor.selectAll();
  }
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoking in the same tick can cancel the download it just started.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportDraft(): void {
  const text = editor.getText();
  const name = `${slugOf(text, store.active()?.name)}.md`;
  download(new Blob([text], { type: 'text/markdown' }), name);
  store.flash(strings.exported(name));
}

const hasText = () => store.state.drafts.some((draft) => draft.text.trim());

interface SaveFilePicker {
  (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }): Promise<{
    createWritable(): Promise<{
      write(data: Blob): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
}

/**
 * Saves a backup through Chrome's save dialog, which — unlike a download —
 * says whether the file was written: a dialog closed without saving is not a
 * backup, and must not quiet the reminder. Where there is no such dialog, the
 * download is the only way, and it says nothing back.
 */
async function saveBackup(blob: Blob, name: string): Promise<boolean> {
  const picker = (window as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  if (!picker) {
    download(blob, name);
    return true;
  }
  let handle: Awaited<ReturnType<SaveFilePicker>>;
  try {
    handle = await picker.call(window, {
      suggestedName: name,
      types: [
        {
          description: strings.backupFileType,
          accept: { 'application/json': ['.json'] },
        },
      ],
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') return false;
    // Refused for some other reason (a policy, a sandbox): download instead.
    download(blob, name);
    return true;
  }
  try {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

/** Every draft, whole, in one `.json`; see `backup.ts`. */
async function backupAll(): Promise<void> {
  if (!hasText()) {
    store.flash(strings.backupEmpty);
    return;
  }
  const name = backupName();
  const blob = new Blob([writeBackup(store.state.drafts)], { type: 'application/json' });
  if (!(await saveBackup(blob, name))) {
    store.flash(strings.backupCancelled);
    return;
  }
  store.markBackedUp();
  store.flash(strings.backedUp(name));
}

/** Every draft as a `.md`, in one `.zip`, for reading elsewhere. */
function exportAll(): void {
  if (!hasText()) {
    store.flash(strings.backupEmpty);
    return;
  }
  const name = exportName();
  const bytes = writeZip(markdownEntries(store.state.drafts));
  download(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), name);
  store.flash(strings.exportedAll(name));
}

function pickFiles(accept: string, multiple: boolean): void {
  fileInput.accept = accept;
  fileInput.multiple = multiple;
  fileInput.click();
}

function confirmRestore(): void {
  if (!pendingRestore) return;
  const { drafts } = pendingRestore.backup;
  pendingRestore = null;
  const outcome = store.importDrafts(drafts);
  store.flash(strings.restored(outcome.added, outcome.updated));
}

function cancelRestore(): void {
  pendingRestore = null;
  paint(store.state);
}

function closeSettings(): void {
  store.setSettings(false);
  focusText();
}

/** At once, with no question: it can be undone, and waits in the trash. */
function deleteDraft(): void {
  void store.remove();
  if (!store.state.deleted) store.flash(strings.deletedEmpty);
  focusText();
}

function undoDelete(): void {
  if (store.undoRemove()) focusText();
}

function closeTrash(): void {
  store.setTrash(false);
  focusText();
}

/** A task box ticked in the preview is ticked in the text. */
function tickTask(at: number): void {
  const edit = toggleTask(editor.getText(), at);
  if (edit) editor.replace([edit], edit.text);
}

function goToHeading(at: number): void {
  const view = viewOf(store.state);
  if (view !== 'read') {
    editor.select(at, at);
    editor.scrollToOffset(at);
  }
  if (view !== 'write') reader.goToHeading(at);
  focusText();
}

/** Beside the text on a wide window, over it on a narrow one. */
function toggleRail(): void {
  if (!narrow.matches) {
    store.setRailHidden(!store.state.railHidden);
    // Put away with the keyboard in it, it would take the keyboard along.
    if (store.state.railHidden && railEl.contains(document.activeElement)) focusText();
  } else if (store.state.railOpen) closeRail();
  else store.setRail(true);
}

/** The list over the text had the keyboard taken from it; now it goes back. */
function closeRail(): void {
  store.setRail(false);
  focusText();
}

/**
 * Chrome opens the panel only while a click is being answered, so the tab it
 * opens beside is looked up beforehand. A tab keeps its id in any window.
 */
let tabId: number | undefined;
if (place === 'tab') void chrome.tabs.getCurrent().then((tab) => (tabId = tab?.id));

async function openPanel(): Promise<void> {
  try {
    if (tabId === undefined) throw new Error('no tab');
    await chrome.sidePanel.open({ tabId });
  } catch {
    store.flash(strings.panelFailed);
  }
}

/** What the bar, the dock and the menu ask for. */
function act(action: Action): void {
  if (action === 'rail') toggleRail();
  else if (action === 'new') createDraft();
  else if (action === 'search') store.setSearch(true);
  else if (action === 'copy') void copyAll();
  else if (action === 'find') openFind();
  else if (action === 'focus') toggleFocus();
  else if (action === 'export') exportDraft();
  else if (action === 'delete') deleteDraft();
  else if (action === 'panel') void openPanel();
  else if (action === 'tab') void chrome.runtime.sendMessage('open-tab');
  else if (action === 'pin') {
    const draft = store.active();
    if (draft) store.setPinned(draft.id, !draft.pinned);
    focusText();
  } else if (action === 'rename') {
    // Its name is typed in the list, so the list has to be there.
    if (narrow.matches) store.setRail(true);
    else store.setRailHidden(false);
    if (store.state.activeId) store.startRename(store.state.activeId);
  } else if (action === 'shortcuts') {
    store.setSettings(true);
    document.getElementById('settings-shortcuts')?.scrollIntoView();
  }
}

/**
 * A backup `.json` is read and shown in the settings, where the writer sees
 * what it would change and says yes; it is never applied on the drop alone.
 * Only the first one counts — two backups at once have no sensible order.
 */
async function openBackup(file: File): Promise<boolean> {
  try {
    const backup = readBackup(await file.text());
    pendingRestore = { backup, preview: store.previewImport(backup.drafts) };
  } catch {
    store.flash(strings.restoreFailed);
    return false;
  }
  if (store.state.settingsOpen) paint(store.state);
  else store.setSettings(true);
  // The question on screen is "restore?", so that is where the keyboard goes.
  settingsEl
    .querySelector<HTMLElement>(
      '[data-action="restore-confirm"], [data-action="restore-cancel"]',
    )
    ?.focus();
  return true;
}

/**
 * Where files come from decides what they may be. Dropped on the page, only a
 * `.md` or `.txt` is taken, each becoming a draft of its own, dated by the
 * file. A `.zip` of notes and a backup bring in many drafts at once, so they
 * come in only through the settings' own buttons — `open` and `restore` — and
 * a drop of either is turned away with a word on where to take it. Nothing
 * is taken silently: a notice says what happened.
 */
async function openFiles(
  files: File[],
  from: 'drop' | 'open' | 'restore',
): Promise<void> {
  // A drop in the first instants must not land in drafts the load then replaces.
  await booted;
  const backup = files.find((file) => isBackupFile(file.name));
  if (backup && from === 'restore') {
    await openBackup(backup);
    return;
  }
  const accepted = files.filter(
    (file) => isTextFile(file.name) || (from === 'open' && isArchive(file.name)),
  );
  if (!accepted.length) {
    const many = files.some((file) => isBackupFile(file.name) || isArchive(file.name));
    store.flash(many ? strings.dropToSettings : strings.dropOnly);
    return;
  }
  let opened = 0;
  /** Notes in a `.zip` whose text is already here, and so not opened again. */
  let already = 0;
  let failed = false;
  for (const file of accepted) {
    if (isArchive(file.name)) {
      try {
        const entries = await readZip(new Uint8Array(await file.arrayBuffer()));
        const outcome = store.importDrafts(draftsFromArchive(entries));
        opened += outcome.added + outcome.updated;
        already += outcome.same;
      } catch {
        failed = true;
      }
    } else {
      // An empty file has nothing to open.
      const text = (await file.text()).replace(/\r\n?/g, '\n');
      if (!text.trim()) continue;
      store.create(text, file.lastModified);
      opened += 1;
    }
  }
  if (opened) focusText();
  if (failed) store.flash(strings.zipFailed);
  else if (accepted.length < files.length) store.flash(strings.dropOnly);
  else if (opened) store.flash(strings.dropped(opened));
  else store.flash(already ? strings.droppedAlready : strings.droppedNothing);
}

/**
 * Flips what is on screen. Landing on the system's own theme un-pins the
 * choice instead of pinning it, so the page follows the system again — the
 * only way back to "system" without a third state on the button.
 */
function toggleTheme(): void {
  const next = effectiveTheme(store.state.theme) === 'dark' ? 'light' : 'dark';
  changeTheme(next === systemTheme() ? 'system' : next);
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/**
 * A theme chosen by hand — the list's switch or the settings — fades from
 * one to the other: the browser photographs the page, applies the theme and
 * crossfades the two (`pad.css`), so nothing has to animate its own colours
 * and mermaid redrawing its diagrams happens out of sight. A choice that
 * leaves the screen as it was (system, when the system is already that
 * theme), a reduced-motion setting, or a browser without the API, just
 * applies it. The system turning dark on its own is followed without a fade.
 */
function changeTheme(choice: ThemeChoice): void {
  const same = effectiveTheme(choice) === effectiveTheme(store.state.theme);
  if (same || reducedMotion.matches || !document.startViewTransition) {
    store.setTheme(choice);
    return;
  }
  document.startViewTransition(() => store.setTheme(choice));
}

function toggleMode(mode: 'split' | 'read'): void {
  // One column has no room for split, and would only forget the view without
  // showing a change.
  if (mode === 'split' && narrow.matches) return;
  store.toggleMode(mode);
  focusText();
}

function toggleFocus(): void {
  store.setFocus(!store.state.focus);
  focusText();
}

function openDraft(id: string): void {
  store.open(id);
  focusText();
}

function createDraft(): void {
  store.create();
  focusText();
}

function closeSearch(): void {
  store.setSearch(false);
  focusText();
}

/** Reading has no source to search, so there `⌘F` stays Chrome's. */
function openFind(): boolean {
  if (store.state.mode === 'read' || shellEl.inert) return false;
  store.setFind(true);
  find.open();
  return true;
}

function closeFind(): void {
  store.setFind(false);
  focusText();
}

// ---------- events ----------

const actionOf = (event: Event): string | undefined =>
  (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;

$('rail-veil').addEventListener('click', closeRail);
noticeEl.addEventListener('click', (event) => {
  if (actionOf(event) === 'undo') undoDelete();
});

railEl.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>(
    '[data-id],[data-action]',
  );
  if (!target) return;
  if (target.dataset.action === 'rename') store.startRename(target.dataset.id!);
  else if (target.dataset.action === 'pin')
    store.setPinned(target.dataset.id!, target.getAttribute('aria-pressed') !== 'true');
  else if (target.dataset.id) openDraft(target.dataset.id);
  else if (target.dataset.action === 'new') createDraft();
  else if (target.dataset.action === 'search') store.setSearch(true);
  else if (target.dataset.action === 'settings') store.setSettings(true);
  else if (target.dataset.action === 'trash') store.setTrash(true);
  else if (target.dataset.action === 'theme') toggleTheme();
  else if (target.dataset.action === 'close') closeRail();
});

/*
 * Naming a draft in the rail (`rail.ts`). Enter keeps the name and goes back
 * to the text; escape keeps the old one. Leaving the field keeps what was
 * typed, as does one of the app's shortcuts pressed inside it: whatever the
 * shortcut opens, the name is not lost on the way. The field's own keys —
 * select all, paste, undo, a word back — are left to the field.
 */
const renameField = (event: Event) => {
  const target = event.target as HTMLElement;
  return target.classList?.contains('rail__input') ? (target as HTMLInputElement) : null;
};
function commitRename(field: HTMLInputElement): void {
  if (store.state.renaming === field.dataset.rename)
    store.rename(field.dataset.rename!, field.value);
}

railEl.addEventListener('dblclick', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('.rail__row');
  if (row?.dataset.id) store.startRename(row.dataset.id);
});

railEl.addEventListener('keydown', (event) => {
  const field = renameField(event);
  if (!field || event.isComposing) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    commitRename(field);
    focusText();
  } else if (event.key === 'Escape') {
    // Kept from the page's own escape, which would close the rail as well.
    event.preventDefault();
    event.stopPropagation();
    store.cancelRename();
    focusText();
  } else if (isAppChord(event)) commitRename(field);
});

railEl.addEventListener('focusout', (event) => {
  const field = renameField(event);
  if (field) commitRename(field);
});

searchEl.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement;
  if (input.classList.contains('search__input')) store.setQuery(input.value);
});

// A click beside a panel's card closes it, as escape does.
for (const [panel, close] of [
  [searchEl, closeSearch],
  [settingsEl, closeSettings],
  [trashEl, closeTrash],
] as const)
  panel.addEventListener('pointerdown', (event) => {
    if (event.target !== panel) return;
    event.preventDefault();
    close();
  });

searchEl.addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id;
  const action = actionOf(event);
  if (id) openDraft(id);
  else if (action === 'close') closeSearch();
});

settingsEl.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
  const action = target?.dataset.action;
  if (action === 'close') closeSettings();
  else if (action === 'backup') void backupAll();
  else if (action === 'restore') pickFiles('.json,application/json', false);
  else if (action === 'restore-confirm') confirmRestore();
  else if (action === 'restore-cancel') cancelRestore();
  else if (action === 'export-all') exportAll();
  else if (action === 'open-files') pickFiles('.md,.markdown,.txt,.zip', true);
  else if (action === 'spellcheck')
    store.setSpellcheck(target?.dataset.spellChoice === 'on');
  else if (action === 'line-numbers')
    store.setLineNumbers(target?.dataset.linesChoice === 'on');
  else if (action === 'reading-font') {
    const choice = target?.dataset.fontChoice;
    if (choice === 'sans' || choice === 'serif') store.setReadingFont(choice);
  } else if (action === 'theme') {
    const choice = target?.dataset.themeChoice;
    if (choice === 'system' || choice === 'light' || choice === 'dark')
      changeTheme(choice);
  }
});

fileInput.addEventListener('change', () => {
  const files = [...(fileInput.files ?? [])];
  // Cleared, so choosing the same file again still fires `change`.
  fileInput.value = '';
  // The restore button is the one that asks for `.json`.
  if (files.length)
    void openFiles(files, fileInput.accept.includes('.json') ? 'restore' : 'open');
});

searchEl.addEventListener('mousemove', (event) => {
  const index = (event.target as HTMLElement).closest<HTMLElement>('[data-index]')
    ?.dataset.index;
  if (index !== undefined && store.state.cursor !== Number(index)) {
    store.moveCursor(Number(index) - store.state.cursor, results.length);
  }
});

// The theme switch's label — and mermaid's palette — follow the system when
// nothing is pinned.
window
  .matchMedia('(prefers-color-scheme: light)')
  .addEventListener('change', () => paint(store.state));

/*
 * Every chord here is one the editor leaves alone. CodeMirror's keymap is on
 * the editor element, which sees a key before this listener does, so a shared
 * chord is simply lost: ⌘K writes a link, ⌘⇧C a code block. `editor.ts` takes
 * `⌘/` back from it. Adding a shortcut means checking both `commands.ts` and
 * CodeMirror's `defaultKeymap` first; its search keymap is never loaded, or it
 * would take `⌘F` and `⌘G`.
 */
/**
 * The chords the handler below answers, for the rename field to keep its name
 * and an open menu to close before one of them takes the page elsewhere. Kept
 * beside the handler: a chord added there belongs here too.
 */
function isAppChord(event: KeyboardEvent): boolean {
  if (!isMod(event)) return false;
  const key = shortcutKey(event);
  // `/` sits on a shifted key on some layouts, so it is matched either way.
  if (event.key === '/' || event.key === '\\' || key === 'g') return true;
  if (event.shiftKey)
    return (
      ['f', 'p', 'd', 'a'].includes(key) ||
      event.key === 'Enter' ||
      event.code === 'Comma'
    );
  return ['s', 'f'].includes(key);
}

window.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  const state = store.state;
  const key = shortcutKey(event);

  if (isMod(event)) {
    // An open menu would stay over whatever the chord brings up.
    if (isAppChord(event)) closeMenu();
    if (key === 'f' && event.shiftKey) {
      event.preventDefault();
      if (state.searchOpen) closeSearch();
      else store.setSearch(true);
    } else if (event.key === '/') {
      // `/` sits on a shifted key on some layouts, so shift is not checked here.
      event.preventDefault();
      toggleMode('split');
    } else if (event.key === '\\') {
      event.preventDefault();
      toggleRail();
    } else if (key === 'p' && event.shiftKey) {
      event.preventDefault();
      toggleMode('read');
    } else if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault();
      toggleFocus();
    } else if (key === 'd' && event.shiftKey) {
      event.preventDefault();
      createDraft();
    } else if (key === 'a' && event.shiftKey) {
      event.preventDefault();
      void copyAll();
    } else if (key === 's' && !event.shiftKey) {
      event.preventDefault();
      exportDraft();
    } else if (event.code === 'Comma' && event.shiftKey) {
      // By its key, not its character: shift turns the comma into `<` on
      // most layouts. Plain ⌘, is Chrome's own settings on a Mac.
      event.preventDefault();
      if (state.settingsOpen) closeSettings();
      else store.setSettings(true);
    } else if (key === 'f' && !event.shiftKey) {
      if (openFind()) event.preventDefault();
    } else if (key === 'g' && state.findOpen && !state.searchOpen) {
      event.preventDefault();
      find.next(event.shiftKey ? -1 : 1);
    }
    return;
  }

  // A menu closes itself on escape, and the press ends there.
  if (menuOpen()) return;

  if (state.trashOpen) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeTrash();
    }
    return;
  }

  if (state.settingsOpen) {
    if (event.key === 'Escape') {
      event.preventDefault();
      // A restore waiting for an answer is the first thing escape says no to.
      if (pendingRestore) cancelRestore();
      else closeSettings();
    }
    return;
  }

  if (state.searchOpen) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      store.moveCursor(1, results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      store.moveCursor(-1, results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = results[store.state.cursor];
      if (chosen) openDraft(chosen.id);
    }
    return;
  }

  if (state.railOpen && event.key === 'Escape') {
    event.preventDefault();
    closeRail();
    return;
  }

  if (event.key !== 'Escape') return;
  // One thing at a time, the last one opened first. Split is a way of working,
  // not something open, and stays.
  if (state.findOpen) closeFind();
  else if (state.announce) store.dismissNews();
  else if (state.focus) toggleFocus();
  else if (state.mode === 'read') toggleMode('read');
  else return;
  event.preventDefault();
});

/**
 * Files dropped anywhere on the page. Listened to in the capture phase, ahead
 * of CodeMirror: left to itself it pastes any dropped file's bytes into the
 * open draft — an image included — and outside the editor Chrome would leave
 * the scratchpad to display the file. A drag that carries no files (text moved
 * inside the editor) is none of this code's business.
 */
const carriesFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes('Files') ?? false;
// `dragleave` fires on every child the drag crosses, so the cue counts depth.
let dragDepth = 0;

window.addEventListener(
  'dragenter',
  (event) => {
    if (!carriesFiles(event)) return;
    dragDepth += 1;
    shellEl.dataset.dropping = '';
  },
  true,
);
window.addEventListener(
  'dragleave',
  (event) => {
    if (!carriesFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) delete shellEl.dataset.dropping;
  },
  true,
);
window.addEventListener(
  'dragover',
  (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer!.dropEffect = 'copy';
  },
  true,
);
window.addEventListener(
  'drop',
  (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepth = 0;
    delete shellEl.dataset.dropping;
    void openFiles([...(event.dataTransfer?.files ?? [])], 'drop');
  },
  true,
);

// Closing the tab right after a keystroke must not cost that keystroke. Back
// in sight, perhaps the next day, the list's "now" and "Today" are read again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    store.flushSync();
    void store.flush();
  } else paint(store.state);
});
window.addEventListener('pagehide', () => store.flushSync());

// ---------- boot ----------

const booted = store
  .load(() => editor.getText())
  .then(() => {
    paint(store.state);
    focusText();
    // Asks Chrome not to clear the drafts when the disk runs low. It answers
    // by itself, with no prompt, and may say no.
    void navigator.storage?.persist?.().catch(() => false);
  });

paint(store.state);
