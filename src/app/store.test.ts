import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type {
  Draft,
  DraftEvent,
  DraftStore,
  DraftSync,
  Prefs,
  PrefsStore,
} from '../storage/types.ts';

// `createStore` schedules its saves through `window.setTimeout`. Nothing here
// waits for one, so the stub only has to exist; the localStorage mirror is
// already wrapped in try/catch and simply no-ops outside a browser.
(globalThis as { window?: unknown }).window = globalThis;

// The mirror, on the other hand, is the point of some of what is below, so it
// gets a real enough stand-in for the browser's.
const mirrored = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (key: string) => mirrored.get(key) ?? null,
  setItem: (key: string, value: string) => void mirrored.set(key, value),
  removeItem: (key: string) => void mirrored.delete(key),
  key: (index: number) => [...mirrored.keys()][index] ?? null,
  get length() {
    return mirrored.size;
  },
};
const PENDING_KEY = 'scratchpad.pending.v1';
/** What is in the mirrors, whichever page each belongs to. */
const pending = (): Draft[] =>
  [...mirrored.values()].flatMap((value) => JSON.parse(value) as Draft[]);

const { createStore } = await import('./store.ts');

// The mirror outlives the tab it was written in — that is its whole job — so
// between tests it has to be swept, or one test's unsaved draft is adopted by
// the next one's boot.
beforeEach(() => mirrored.clear());

/** A disk that answers only when the test says so. */
function slowDisk(stored: Draft[]) {
  let release!: () => void;
  const answered = new Promise<void>((resolve) => (release = resolve));
  const disk: DraftStore = {
    async all() {
      await answered;
      return stored;
    },
    async put() {},
    async remove() {},
  };
  return { disk, release };
}

const noPrefs: PrefsStore = {
  async read(): Promise<Partial<Prefs>> {
    return {};
  },
  async write() {},
};

const draft = (over: Partial<Draft>): Draft => ({
  id: 'stored',
  text: 'what was on the disk',
  createdAt: 0,
  updatedAt: 0,
  schemaVersion: 1,
  ...over,
});

test('text written while the disk is still answering becomes its own draft', async () => {
  const { disk, release } = slowDisk([draft({})]);
  const store = createStore(disk, noPrefs, 'system');

  // The editor is empty when the load starts, and the writer types into it
  // while IndexedDB is still out. `write` has no active draft to put that in,
  // so the editor is the only place it lives — which is why `load` takes a
  // getter and reads it at the end rather than a string captured at the start.
  let inTheEditor = '';
  const loading = store.load(() => inTheEditor);
  inTheEditor = 'a first sentence';

  release();
  const active = await loading;

  assert.equal(active?.text, 'a first sentence');
  assert.equal(store.state.activeId, active?.id);
  assert.equal(store.state.drafts.length, 2, 'the stored draft is kept too');
  assert.ok(
    store.state.drafts.some((d) => d.text === 'what was on the disk'),
    'the disk is not thrown away either',
  );
});

test('an untouched editor opens the draft that was on the disk', async () => {
  const { disk, release } = slowDisk([draft({})]);
  const store = createStore(disk, noPrefs, 'system');

  const loading = store.load(() => '');
  release();
  const active = await loading;

  assert.equal(active?.id, 'stored');
  assert.equal(store.state.drafts.length, 1);
});

test('an empty disk and an empty editor still open one draft', async () => {
  const { disk, release } = slowDisk([]);
  const store = createStore(disk, noPrefs, 'system');

  const loading = store.load(() => '');
  release();
  const active = await loading;

  assert.equal(active?.text, '');
  assert.equal(store.state.drafts.length, 1);
});

test('a disk that cannot be read still opens a draft, and keeps what is typed', async () => {
  let back = false;
  const broken: DraftStore = {
    async all() {
      throw new Error('disk gone');
    },
    async put() {
      if (!back) throw new Error('disk gone');
    },
    async remove() {},
  };
  const store = createStore(broken, noPrefs, 'system');

  const active = await store.load(() => 'typed while it failed');
  assert.equal(store.state.loaded, true);
  assert.equal(store.state.loadFailed, true);
  assert.equal(active?.text, 'typed while it failed');

  // With an active draft, the next keystroke has somewhere to go: the mirror.
  store.write('typed while it failed, and more', 31);
  assert.equal(pending()[0]?.text, 'typed while it failed, and more');

  // Once the disk answers again, the retry gets it there.
  back = true;
  await store.flush();
  assert.deepEqual(pending(), []);
});

/** A disk that answers at once, recording what it was asked to write. */
function disk(stored: Draft[], put: (draft: Draft) => Promise<void> = async () => {}) {
  const written: { id: string; text: string; trashed?: boolean }[] = [];
  const store: DraftStore = {
    async all() {
      return stored;
    },
    async put(draft) {
      await put(draft);
      written.push({
        id: draft.id,
        text: draft.text,
        ...(draft.trashed ? { trashed: true } : {}),
      });
    },
    async remove() {},
  };
  return { store, written };
}

test('a draft left inside the debounce is still written', async () => {
  const { store: d, written } = disk([draft({})]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  store.open('stored');

  store.write('a sentence worth keeping', 24);
  // Before the debounce is up, the writer presses the new-draft chord. That
  // schedules a save for a *different* draft; one pending slot meant this was
  // where the sentence above stopped existing.
  store.create();
  await store.flush();

  assert.ok(
    written.some((entry) => entry.text === 'a sentence worth keeping'),
    'the draft being left is written',
  );
  assert.equal(written.length, 2, 'and so is the one that replaced it');
  assert.deepEqual(pending(), [], 'nothing is left in the mirror');
});

test('a write that fails stays pending and is tried again', async () => {
  let failing = true;
  const { store: d, written } = disk([draft({})], async () => {
    if (failing) throw new Error('quota exceeded');
  });
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  store.write('what the disk refused', 21);
  await store.flush();
  assert.equal(written.length, 0, 'nothing landed');
  assert.equal(pending()[0]?.text, 'what the disk refused', 'so the mirror holds on');
  assert.equal(store.state.saveFailed, true, 'and the status says so until it lands');

  failing = false;
  await store.flush();
  assert.equal(written[0]?.text, 'what the disk refused', 'the retry lands');
  assert.equal(store.state.saveFailed, false);
  assert.deepEqual(pending(), [], 'and only then is the mirror let go');
});

test('a keystroke during the write is not erased from the mirror', async () => {
  let release!: () => void;
  const inFlight = new Promise<void>((resolve) => (release = resolve));
  const { store: d } = disk([draft({})], () => inFlight);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  store.write('first', 5);
  const flushing = store.flush();
  // The put copied the draft as it was; this lands after that copy.
  store.write('first and second', 16);
  release();
  await flushing;

  assert.equal(
    pending()[0]?.text,
    'first and second',
    'the newer text survives the older write finishing',
  );
});

test('a mirror written in the older single-draft shape is still recovered', async () => {
  mirrored.set(
    PENDING_KEY,
    JSON.stringify(
      draft({ id: 'stored', text: 'typed just before the upgrade', updatedAt: 9 }),
    ),
  );
  const { store: d } = disk([draft({ updatedAt: 1 })]);
  const store = createStore(d, noPrefs, 'system');

  const active = await store.load(() => '');

  assert.equal(active?.text, 'typed just before the upgrade');
  assert.equal(store.state.drafts.length, 1, 'it replaces the older copy, not joins it');
  await store.flush();
  assert.equal(mirrored.size, 0, 'and the mirror goes once the disk has it');
});

test('two pages closing together each keep what they had not saved', async () => {
  // The writes are still in flight when the window goes, and never land.
  const never = () => new Promise<void>(() => {});
  const stored = () => [draft({ id: 'a', text: 'a' }), draft({ id: 'b', text: 'b' })];
  const tab = createStore(disk(stored(), never).store, noPrefs, 'system');
  const panel = createStore(disk(stored(), never).store, noPrefs, 'system');
  await tab.load(() => '');
  await panel.load(() => '');
  tab.open('a');
  tab.write('a, the last words', 17);
  panel.open('b');
  panel.moveCaret(1);
  tab.flushSync();
  panel.flushSync();

  const next = createStore(disk(stored()).store, noPrefs, 'system');
  await next.load(() => '');
  assert.equal(
    next.state.drafts.find((d) => d.id === 'a')?.text,
    'a, the last words',
    'the idle page did not clear it on its way out',
  );
  await next.flush();
  assert.equal(mirrored.size, 0, 'and nothing is left behind');
});

test('a mirror that cannot be read does not stop the page from opening', async () => {
  mirrored.set(PENDING_KEY, 'null');
  mirrored.set(`${PENDING_KEY}.one`, '{ cut sho');
  mirrored.set(`${PENDING_KEY}.two`, JSON.stringify([{ id: 'x' }, draft({ id: 'ok' })]));
  const store = createStore(disk([draft({})]).store, noPrefs, 'system');
  await store.load(() => '');
  assert.equal(store.state.loaded, true);
  assert.deepEqual(store.state.drafts.map((d) => d.id).sort(), ['ok', 'stored']);
});

test('what was typed is kept when the page closes before the disk answers', async () => {
  const { disk: slow, release } = slowDisk([draft({})]);
  const store = createStore(slow, noPrefs, 'system');
  const loading = store.load(() => 'typed in a hurry');
  store.flushSync();

  const next = createStore(disk([draft({})]).store, noPrefs, 'system');
  await next.load(() => '');
  assert.ok(next.state.drafts.some((d) => d.text === 'typed in a hurry'));
  await next.flush();

  // The first page was only out of sight: its own draft is one, not two.
  release();
  await loading;
  assert.equal(store.state.drafts.filter((d) => d.text === 'typed in a hurry').length, 1);
});

test('a view pressed again goes back, and reading to the view it came from', async () => {
  const { disk, release } = slowDisk([draft({})]);
  const store = createStore(disk, noPrefs, 'system');
  release();
  await store.load(() => '');

  store.toggleMode('read');
  assert.equal(store.state.mode, 'read');
  store.toggleMode('split');
  assert.equal(store.state.mode, 'split');
  store.toggleMode('split');
  assert.equal(store.state.mode, 'write');
  store.setMode('write');
  store.toggleMode('read');
  store.toggleMode('read');
  assert.equal(store.state.mode, 'write');
  store.setMode('split');
  store.toggleMode('read');
  store.toggleMode('read');
  assert.equal(store.state.mode, 'split');
});

test('the status can say "saved" only once the text has landed', async () => {
  const { store: d } = disk([draft({})]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  store.moveCaret(3);
  assert.equal(store.state.saving, false, 'a caret move is not unsaved text');

  store.write('something new', 13);
  assert.equal(store.state.saving, true);
  await store.flush();
  assert.equal(store.state.saving, false);
});

test('a deleted draft waits in the trash, on the disk, and comes back where it was', async () => {
  const removed: string[] = [];
  const { store: d, written } = disk([
    draft({ id: 'newer', text: 'newer', updatedAt: 2 }),
    draft({ id: 'older', text: 'older', updatedAt: 1 }),
  ]);
  d.remove = async (id) => void removed.push(id);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  await store.remove();
  assert.deepEqual(removed, [], 'nothing leaves the disk');
  assert.deepEqual(
    store.state.trash.map((d) => d.id),
    ['newer'],
  );
  assert.equal(written.at(-1)?.trashed, true);
  assert.equal(store.state.activeId, 'older');
  assert.equal(store.state.deleted, true);

  assert.equal(store.undoRemove(), true);
  assert.equal(store.state.activeId, 'newer');
  assert.deepEqual(
    store.state.drafts.map((d) => d.id),
    ['newer', 'older'],
  );
  assert.equal(store.state.deleted, false);
  await store.flush();
  assert.equal(written.at(-1)?.id, 'newer');
  assert.ok(!written.at(-1)?.trashed);
  assert.equal(store.state.trash.length, 0);
  assert.equal(store.undoRemove(), false, 'and only once');
});

test('undoing the only draft drops the empty one that replaced it', async () => {
  const { store: d } = disk([draft({ text: 'the only one' })]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  await store.remove();
  assert.equal(store.state.drafts.length, 1);
  assert.notEqual(store.state.activeId, 'stored');

  store.undoRemove();
  assert.deepEqual(
    store.state.drafts.map((d) => d.id),
    ['stored'],
  );
});

test('an empty draft is deleted without an offer to bring it back', async () => {
  const { store: d } = disk([draft({ text: '  \n' })]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  await store.remove();
  assert.equal(store.state.deleted, false);
  assert.equal(store.undoRemove(), false);
});

test('the trash gives drafts back, or lets go of them for good', async () => {
  const removed: string[] = [];
  const { store: d } = disk([
    draft({ id: 'a', text: 'a', updatedAt: 3 }),
    draft({ id: 'b', text: 'b', updatedAt: 2 }),
    draft({ id: 'c', text: 'c', updatedAt: 1 }),
  ]);
  d.remove = async (id) => void removed.push(id);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  await store.remove();
  await store.remove();
  assert.equal(store.state.trash.length, 2);

  store.restoreDraft('a');
  assert.equal(store.state.activeId, 'a');
  assert.ok(store.state.drafts.some((x) => x.id === 'a'));

  await store.purge();
  assert.deepEqual(removed, ['b']);
  assert.equal(store.state.trash.length, 0);
});

test('the trash is kept out of the rail, and let go after thirty days', async () => {
  const removed: string[] = [];
  const day = 86400000;
  const { store: d } = disk([
    draft({ id: 'live', text: 'live' }),
    draft({ id: 'recent', trashed: true, trashAt: Date.now() - 29 * day }),
    draft({ id: 'old', trashed: true, trashAt: Date.now() - 31 * day }),
    // Written in since, in a version from before the trash.
    draft({
      id: 'edited',
      trashed: true,
      trashAt: Date.now() - 31 * day,
      updatedAt: Date.now() - day,
    }),
  ]);
  d.remove = async (id) => void removed.push(id);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  assert.deepEqual(
    store.state.drafts.map((x) => x.id),
    ['live'],
  );
  assert.deepEqual(
    store.state.trash.map((x) => x.id),
    ['recent', 'edited'],
  );
  assert.deepEqual(removed, ['old']);
});

test('a draft never loses its days in the trash to a wrong clock', async () => {
  const now = Date.now();
  const undated = draft({ id: 'undated', trashed: true, updatedAt: 1 });
  const store = createStore(disk([draft({}), undated]).store, noPrefs, 'system');
  await store.load(() => '');
  assert.deepEqual(
    store.state.trash.map((d) => d.id),
    ['undated'],
  );
  // Written by a clock ahead of this one, then deleted.
  store.open('stored');
  store.active()!.updatedAt = now + 5000;
  await store.remove();
  assert.equal(store.state.trash[0]?.trashAt, now + 5000);
});

test('erasing goes on past a draft the disk refuses to let go of', async () => {
  const asked: string[] = [];
  const stored = ['a', 'b', 'c'].map((id) =>
    draft({ id, trashed: true, trashAt: Date.now() }),
  );
  const store = createStore(
    {
      ...disk(stored).store,
      async remove(id) {
        asked.push(id);
        if (id === 'a') throw new Error('disk gone');
      },
    },
    noPrefs,
    'system',
  );
  await store.load(() => '');
  await store.purge();
  assert.deepEqual(asked.sort(), ['a', 'b', 'c']);
  assert.equal(store.state.trash.length, 0);
});

test('a backup brings back a draft deleted here', async () => {
  const { store: d } = disk([
    draft({ id: 'gone', text: 'gone', updatedAt: 5, trashed: true, trashAt: Date.now() }),
    draft({ id: 'live', text: 'live' }),
  ]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  const backup = [draft({ id: 'gone', text: 'gone', updatedAt: 5 })];
  assert.deepEqual(store.previewImport(backup), { added: 1, updated: 0, same: 0 });
  store.importDrafts(backup);
  assert.ok(store.state.drafts.some((x) => x.id === 'gone' && !x.trashed));
  assert.equal(store.state.trash.length, 0);
});

test('pinning leaves the text and its date alone, and reaches the other tab', async () => {
  const tab = channel();
  const stored = () => [draft({ id: 'one', text: 'one', updatedAt: 2 })];
  const a = createStore(disk(stored()).store, noPrefs, 'system', tab());
  const b = createStore(disk(stored()).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');
  a.setPinned('one', true);
  await a.flush();
  assert.equal(a.active()?.updatedAt, 2);
  assert.equal(b.active()?.pinned, true);
  a.setPinned('one', false);
  await a.flush();
  assert.ok(!b.active()?.pinned);
});

test('a major update introduces itself once', async () => {
  let saved: Partial<Prefs> = { announce: '2.0.0', whatsNew: '2.0.0' };
  const prefs: PrefsStore = {
    async read() {
      return saved;
    },
    async write(next) {
      saved = { ...saved, ...next };
    },
  };
  const store = createStore(disk([draft({})]).store, prefs, 'system');
  await store.load(() => '');
  assert.equal(store.state.announce, '2.0.0');
  assert.equal(saved.announce, null, 'forgotten as it is shown');
  assert.equal(saved.whatsNew, '2.0.0', 'settings keeps its own flag');

  const next = createStore(disk([draft({})]).store, prefs, 'system');
  await next.load(() => '');
  assert.equal(next.state.announce, null);
});

test("an update's news waits until settings is opened, then goes when it closes", async () => {
  const written: Partial<Prefs>[] = [];
  const prefs: PrefsStore = {
    async read() {
      return { whatsNew: '1.1.0' };
    },
    async write(change) {
      written.push(change);
    },
  };
  const { store: d } = disk([draft({})]);
  const store = createStore(d, prefs, 'system');
  await store.load(() => '');

  assert.equal(store.state.whatsNew, '1.1.0');
  assert.deepEqual(written, [], 'kept on the disk until it is seen');

  store.setSettings(true);
  assert.deepEqual(written, [{ whatsNew: null }], 'cleared on the disk once seen');
  assert.equal(store.state.whatsNew, '1.1.0', 'still marked while the panel is open');

  store.setSettings(false);
  assert.equal(store.state.whatsNew, null);
});

test('settings closed by focus, search or a draft take the news with them', async () => {
  const prefs: PrefsStore = {
    async read() {
      return { whatsNew: '1.1.0' };
    },
    async write() {},
  };
  for (const close of [
    (s: ReturnType<typeof createStore>) => s.setFocus(true),
    (s: ReturnType<typeof createStore>) => s.setSearch(true),
    (s: ReturnType<typeof createStore>) => s.create(),
  ]) {
    const { store: d } = disk([draft({})]);
    const store = createStore(d, prefs, 'system');
    await store.load(() => '');
    store.setSettings(true);
    close(store);
    assert.equal(store.state.settingsOpen, false);
    assert.equal(store.state.whatsNew, null);
  }
});

/** A channel between two stores in the same test, as two tabs would share. */
function channel() {
  const handlers: ((event: DraftEvent) => void)[] = [];
  return (): DraftSync => {
    let mine: ((event: DraftEvent) => void) | null = null;
    return {
      publish(event) {
        // Cloned, as `postMessage` does, and never echoed to the sender.
        const copy = structuredClone(event);
        for (const handler of handlers) if (handler !== mine) handler(copy);
      },
      subscribe(handler) {
        mine = handler;
        handlers.push(handler);
      },
    };
  };
}

test("another tab's newer text replaces the open draft, keeping this caret", async () => {
  const tab = channel();
  const a = createStore(disk([draft({ text: 'old' })]).store, noPrefs, 'system', tab());
  const b = createStore(disk([draft({ text: 'old' })]).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');
  b.moveCaret(2);
  const before = b.state.replaced;

  a.write('new text', 8);
  await a.flush();

  assert.equal(b.active()?.text, 'new text');
  assert.equal(b.active()?.caret, 2);
  assert.equal(b.state.replaced, before + 1, 'the editor is told to reload');
});

test('a page going away tells the others at once, without waiting for the disk', async () => {
  const page = channel();
  // The write is still on its way when the page is gone.
  const slow = disk([draft({})], () => new Promise(() => {})).store;
  const panel = createStore(slow, noPrefs, 'system', page());
  const tab = createStore(disk([draft({})]).store, noPrefs, 'system', page());
  await panel.load(() => '');
  await tab.load(() => '');

  panel.write('what was on the disk, last words', 10);
  panel.flushSync();
  assert.equal(tab.active()?.text, 'what was on the disk, last words');

  // Going on in the tab starts from them, rather than writing over them.
  tab.write(`${tab.active()!.text} and more`, 10);
  assert.equal(tab.active()?.text, 'what was on the disk, last words and more');
});

test('a stale copy from another tab does not overwrite newer text here', async () => {
  const tab = channel();
  const a = createStore(disk([draft({})]).store, noPrefs, 'system', tab());
  const b = createStore(disk([draft({})]).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');

  a.write('from a', 6);
  b.write('from b, later', 13);
  b.active()!.updatedAt = a.active()!.updatedAt + 1;
  await a.flush();

  assert.equal(b.active()?.text, 'from b, later');
});

test('a draft deleted or created in another tab follows here', async () => {
  const tab = channel();
  const stored = () => [
    draft({ id: 'one', text: 'one', updatedAt: 2 }),
    draft({ id: 'two', text: 'two', updatedAt: 1 }),
  ];
  const a = createStore(disk(stored()).store, noPrefs, 'system', tab());
  const b = createStore(disk(stored()).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');

  await a.remove();
  assert.deepEqual(
    b.state.drafts.map((d) => d.id),
    ['two'],
  );
  assert.equal(b.state.activeId, 'two');

  a.create('three');
  await a.flush();
  assert.ok(b.state.drafts.some((d) => d.text === 'three'));
});

test('what another tab says before this one has loaded is applied after', async () => {
  const tab = channel();
  const a = createStore(disk([draft({ text: 'old' })]).store, noPrefs, 'system', tab());
  await a.load(() => '');
  const { disk: slow, release } = slowDisk([draft({ text: 'old' })]);
  const b = createStore(slow, noPrefs, 'system', tab());
  const loading = b.load(() => '');

  a.write('new', 3);
  await a.flush();
  release();
  await loading;

  assert.equal(b.active()?.text, 'new');
});

test('restoring adds what is new, updates what is newer, and skips the rest', async () => {
  const { store: d, written } = disk([
    draft({ id: 'a', text: 'alpha', updatedAt: 10 }),
    draft({ id: 'b', text: 'beta', updatedAt: 10 }),
  ]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  const outcome = store.importDrafts([
    draft({ id: 'a', text: 'alpha, older', updatedAt: 5 }),
    draft({ id: 'b', text: 'beta, newer', updatedAt: 20 }),
    draft({ id: 'c', text: 'gamma', updatedAt: 1 }),
    draft({ id: 'd', text: 'alpha', updatedAt: 1 }),
  ]);

  assert.deepEqual(outcome, { added: 1, updated: 1, same: 2 });
  assert.equal(store.state.drafts.find((x) => x.id === 'a')?.text, 'alpha');
  assert.equal(store.state.drafts.find((x) => x.id === 'b')?.text, 'beta, newer');
  assert.ok(!store.state.drafts.some((x) => x.id === 'd'), 'same text, not again');
  await store.flush();
  assert.deepEqual(written.map((x) => x.id).sort(), ['b', 'c']);
});

test('focus keeps whichever view is on, and the view can change inside it', async () => {
  const store = createStore(disk([draft({})]).store, noPrefs, 'system');
  await store.load(() => '');
  store.setMode('split');
  store.setSearch(true);
  store.setFocus(true);
  assert.equal(store.state.focus, true);
  assert.equal(store.state.mode, 'split');
  assert.equal(store.state.searchOpen, false);

  store.toggleMode('read');
  store.toggleMode('split');
  store.toggleMode('split');
  assert.equal(store.state.focus, true);
  assert.equal(store.state.mode, 'write');

  // Leaving focus keeps the view it was in.
  store.setMode('read');
  store.setFocus(false);
  assert.equal(store.state.mode, 'read');
});

test('the width focus holds the text at is kept, and can go back to the measure', async () => {
  const written: Partial<Prefs>[] = [];
  const prefs: PrefsStore = {
    async read() {
      return { focusWidth: 820 };
    },
    async write(change) {
      written.push(change);
    },
  };
  const store = createStore(disk([draft({})]).store, prefs, 'system');
  assert.equal(store.state.focusWidth, null);
  await store.load(() => '');
  assert.equal(store.state.focusWidth, 820);
  store.setFocusWidth(null);
  assert.deepEqual(written.at(-1), { focusWidth: null });
});

test('the reading typeface comes back from the preferences and is saved', async () => {
  const written: Partial<Prefs>[] = [];
  const prefs: PrefsStore = {
    async read() {
      return { readingFont: 'serif' };
    },
    async write(change) {
      written.push(change);
    },
  };
  const store = createStore(disk([draft({})]).store, prefs, 'system');
  assert.equal(store.state.readingFont, 'sans');
  await store.load(() => '');
  assert.equal(store.state.readingFont, 'serif');
  store.setReadingFont('sans');
  assert.deepEqual(written.at(-1), { readingFont: 'sans' });
});

test('line numbers start off, come back from the preferences and are saved', async () => {
  const written: Partial<Prefs>[] = [];
  const prefs: PrefsStore = {
    async read() {
      return { lineNumbers: true };
    },
    async write(change) {
      written.push(change);
    },
  };
  const store = createStore(disk([draft({})]).store, prefs, 'system');
  assert.equal(store.state.lineNumbers, false);
  await store.load(() => '');
  assert.equal(store.state.lineNumbers, true);
  store.setLineNumbers(false);
  assert.deepEqual(written.at(-1), { lineNumbers: false });
});

test('spell check starts off, and stays on once it is asked for', async () => {
  const fresh = createStore(disk([draft({})]).store, noPrefs, 'system');
  await fresh.load(() => '');
  assert.equal(fresh.state.spellcheck, false);

  const saved: Partial<Prefs>[] = [];
  const asked: PrefsStore = {
    async read() {
      return { spellcheck: true };
    },
    async write(change) {
      saved.push(change);
    },
  };
  const store = createStore(disk([draft({})]).store, asked, 'system');
  await store.load(() => '');
  assert.equal(store.state.spellcheck, true);
  store.setSpellcheck(false);
  assert.deepEqual(saved.at(-1), { spellcheck: false });
});

test('the find bar closes on the way into the reading view', async () => {
  const store = createStore(disk([draft({})]).store, noPrefs, 'system');
  await store.load(() => '');
  store.setFind(true);
  store.setMode('split');
  assert.equal(store.state.findOpen, true);
  store.setMode('read');
  assert.equal(store.state.findOpen, false);
});

test('a restore is previewed first, then applied, and keeps the blank draft', async () => {
  // Newest first, as the disk answers: the blank draft is the open one, the
  // way a fresh install opens.
  const { store: d, written } = disk([
    draft({ id: 'blank', text: '', updatedAt: 20 }),
    draft({ id: 'a', text: 'alpha', updatedAt: 10 }),
  ]);
  const removed: string[] = [];
  d.remove = async (id) => void removed.push(id);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  const backup = [
    draft({ id: 'a', text: 'alpha, newer', updatedAt: 30 }),
    draft({ id: 'b', text: 'beta', createdAt: 5, updatedAt: 6 }),
    draft({ id: 'c', text: 'alpha, newer' }),
  ];

  // The backup holds the same text twice: the preview counts it once, as the
  // restore will.
  assert.deepEqual(store.previewImport(backup), { added: 1, updated: 1, same: 1 });
  assert.equal(store.state.drafts.length, 2, 'a preview changes nothing');

  assert.deepEqual(store.importDrafts(backup), { added: 1, updated: 1, same: 1 });
  assert.deepEqual(
    store.state.drafts.map((x) => [x.id, x.updatedAt]),
    [
      ['a', 30],
      ['blank', 20],
      ['b', 6],
    ],
    'dates come back as they were, and the blank draft stays',
  );
  assert.deepEqual(removed, []);
  assert.equal(store.state.activeId, 'blank');
  await store.flush();
  assert.deepEqual(written.map((x) => x.id).sort(), ['a', 'b']);
});

test('a dropped file comes in dated by the file, never in the future', async () => {
  const store = createStore(disk([draft({})]).store, noPrefs, 'system');
  await store.load(() => '');
  store.create('from last week', 1000);
  assert.equal(store.active()?.updatedAt, 1000);
  store.create('from the future', Date.now() + 1e9);
  assert.ok(store.active()!.updatedAt <= Date.now());
});

test('settings and search take turns over the editor', async () => {
  const store = createStore(disk([draft({})]).store, noPrefs, 'system');
  await store.load(() => '');
  store.setSettings(true);
  store.setSearch(true);
  assert.equal(store.state.settingsOpen, false);
  store.setSettings(true);
  assert.equal(store.state.searchOpen, false);
});

test('a new draft is made each time, blank page or not', async () => {
  const store = createStore(disk([draft({})]).store, noPrefs, 'system');
  await store.load(() => '');
  store.create();
  store.create();
  store.create();
  assert.equal(store.state.drafts.length, 4, 'three blank pages');
  assert.equal(store.state.activeId, store.state.drafts[0]!.id);
});

test('leaving an empty draft keeps it', async () => {
  const removed: string[] = [];
  const { store: d } = disk([draft({})]);
  d.remove = async (id) => void removed.push(id);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  store.create();
  const blank = store.state.activeId!;
  store.open('stored');
  assert.deepEqual(store.state.drafts.map((x) => x.id).sort(), [blank, 'stored'].sort());
  await Promise.resolve();
  assert.deepEqual(removed, []);

  // A file dropped while a blank draft is open leaves that one where it is.
  store.open(blank);
  store.create('# from a file');
  assert.equal(store.state.drafts.length, 3);
});

test('the draft being written moves to the top of the rail', async () => {
  const store = createStore(
    disk([draft({ id: 'new', updatedAt: 20 }), draft({ id: 'old', updatedAt: 10 })])
      .store,
    noPrefs,
    'system',
  );
  await store.load(() => '');
  store.open('old');
  store.write('edited just now', 15);
  assert.deepEqual(
    store.state.drafts.map((x) => x.id),
    ['old', 'new'],
  );
});

test('empty drafts on the disk are all still there after a reload', async () => {
  const removed: string[] = [];
  const { store: d } = disk([
    draft({ id: 'blank-open', text: '', updatedAt: 30 }),
    draft({ id: 'blank-old', text: '  \n', updatedAt: 20 }),
    draft({ id: 'kept', text: 'words', updatedAt: 10 }),
  ]);
  d.remove = async (id) => void removed.push(id);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');
  assert.deepEqual(
    store.state.drafts.map((x) => x.id),
    ['blank-open', 'blank-old', 'kept'],
  );
  assert.deepEqual(removed, []);
});

test('when another tab deletes the last draft, its blank replaces the one here', async () => {
  const tab = channel();
  const stored = () => [draft({ id: 'only', text: 'only', updatedAt: 1 })];
  const a = createStore(disk(stored()).store, noPrefs, 'system', tab());
  const b = createStore(disk(stored()).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');

  await a.remove();
  await a.flush();

  assert.deepEqual(
    b.state.drafts.map((d) => d.id),
    [a.state.activeId],
  );
  assert.equal(b.state.activeId, a.state.activeId);
});

test('a blank draft can be asked for on a blank page', async () => {
  const store = createStore(disk([]).store, noPrefs, 'system');
  await store.load(() => '');
  store.create();
  store.create('text');
  assert.deepEqual(
    store.state.drafts.map((d) => d.text),
    ['text', '', ''],
  );
});

test('an edit is newer than its draft even when the draft is dated ahead', async () => {
  const ahead = Date.now() + 86400000;
  const store = createStore(disk([draft({ updatedAt: ahead })]).store, noPrefs, 'system');
  await store.load(() => '');
  store.write('edited', 6);
  assert.ok(store.active()!.updatedAt > ahead);
});

test('a rename names the draft without dating its text or moving it', async () => {
  const { store: d, written } = disk([
    draft({ id: 'new', text: 'newer', updatedAt: 20 }),
    draft({ id: 'old', text: 'You are a helpful assistant', updatedAt: 10 }),
  ]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  store.startRename('old');
  assert.equal(store.state.renaming, 'old');
  store.rename('old', '  Revisor   de PR ');

  const old = store.state.drafts.find((x) => x.id === 'old')!;
  assert.equal(store.state.renaming, null);
  assert.equal(old.name, 'Revisor de PR');
  assert.equal(old.updatedAt, 10, 'the text keeps its date');
  assert.ok(old.nameAt! > 0);
  assert.deepEqual(
    store.state.drafts.map((x) => x.id),
    ['new', 'old'],
    'the rail keeps its order',
  );
  assert.equal(pending()[0]?.name, 'Revisor de PR', 'it waits in the mirror like text');
  await store.flush();
  assert.ok(written.some((x) => x.id === 'old'));
});

test('an empty name, or the title the text already gives, means no name', async () => {
  const { store: d, written } = disk([draft({ text: '# Plan' })]);
  const store = createStore(d, noPrefs, 'system');
  await store.load(() => '');

  store.rename('stored', 'Plan');
  assert.equal(store.active()?.name, undefined);
  assert.equal(store.active()?.nameAt, undefined, 'nothing changed, nothing saved');
  await store.flush();
  assert.equal(written.length, 0);

  store.rename('stored', 'Roadmap');
  assert.equal(store.active()?.name, 'Roadmap');
  store.rename('stored', '   ');
  assert.equal(store.active()?.name, undefined, 'cleared: the title comes back');
  assert.ok(store.active()?.nameAt, 'and the clearing is dated, so it travels');
});

test('cancelling a rename leaves the name as it was', async () => {
  const store = createStore(
    disk([draft({ name: 'Kept', nameAt: 1 })]).store,
    noPrefs,
    'system',
  );
  await store.load(() => '');
  store.startRename('stored');
  store.cancelRename();
  assert.equal(store.state.renaming, null);
  assert.equal(store.active()?.name, 'Kept');
});

test("another tab's rename reaches this one, though the text is the same", async () => {
  const tab = channel();
  const a = createStore(disk([draft({ text: 'same' })]).store, noPrefs, 'system', tab());
  const b = createStore(disk([draft({ text: 'same' })]).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');
  const before = b.state.replaced;

  a.rename('stored', 'Named in A');
  await a.flush();

  assert.equal(b.active()?.name, 'Named in A');
  assert.equal(b.state.replaced, before, 'the editor is not reloaded for a name');
});

test('a rename in one tab and typing in the other both survive', async () => {
  const tab = channel();
  const a = createStore(disk([draft({ text: 'start' })]).store, noPrefs, 'system', tab());
  const b = createStore(disk([draft({ text: 'start' })]).store, noPrefs, 'system', tab());
  await a.load(() => '');
  await b.load(() => '');

  a.rename('stored', 'Plan');
  b.write('start, and more', 15);
  await a.flush();
  await b.flush();

  for (const store of [a, b]) {
    assert.equal(store.active()?.text, 'start, and more');
    assert.equal(store.active()?.name, 'Plan');
  }
});

test('a backup brings back a name, even onto the same text', async () => {
  const store = createStore(disk([draft({ text: 'same' })]).store, noPrefs, 'system');
  await store.load(() => '');

  const outcome = store.importDrafts([
    draft({ text: 'same', name: 'Restored', nameAt: 5 }),
  ]);

  assert.deepEqual(outcome, { added: 0, updated: 1, same: 0 });
  assert.equal(store.active()?.name, 'Restored');
});

test('a rename left in the mirror is kept, even under newer text on the disk', async () => {
  mirrored.set(
    PENDING_KEY,
    JSON.stringify([draft({ text: 'older', updatedAt: 1, name: 'Mine', nameAt: 3 })]),
  );
  const store = createStore(
    disk([draft({ text: 'newer on the disk', updatedAt: 9 })]).store,
    noPrefs,
    'system',
  );

  const active = await store.load(() => '');

  assert.equal(active?.text, 'newer on the disk');
  assert.equal(active?.name, 'Mine');
});

test('a named draft is not cleared away for being empty', async () => {
  const store = createStore(
    disk([
      draft({ id: 'named', text: '', name: 'For later', nameAt: 1, updatedAt: 2 }),
      draft({ id: 'other', text: 'text', updatedAt: 1 }),
    ]).store,
    noPrefs,
    'system',
  );
  await store.load(() => '');
  store.open('named');
  store.open('other');
  assert.ok(store.state.drafts.some((x) => x.id === 'named'));
});

test('a named empty draft survives another tab clearing it away as empty', async () => {
  const tab = channel();
  const a = createStore(
    disk([draft({ text: 'the only one' })]).store,
    noPrefs,
    'system',
    tab(),
  );
  const b = createStore(
    disk([draft({ text: 'the only one' })]).store,
    noPrefs,
    'system',
    tab(),
  );
  await a.load(() => '');
  await b.load(() => '');

  // A deletes its only draft, and the blank it puts in its place reaches B.
  await a.remove();
  await a.flush();
  const blank = a.active()!.id;
  assert.ok(b.state.drafts.some((x) => x.id === blank));

  // B moves on to a draft of its own and names the blank; before A hears of
  // it, A undoes, clearing its blank away.
  b.create('elsewhere');
  b.rename(blank, 'For later');
  a.undoRemove();
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(
    b.state.drafts.find((x) => x.id === blank)?.name,
    'For later',
    'kept here, where it has a name',
  );
});

test('a named empty draft is worth an undo', async () => {
  const store = createStore(
    disk([draft({ text: '', name: 'For later', nameAt: 1 })]).store,
    noPrefs,
    'system',
  );
  await store.load(() => '');

  await store.remove();
  assert.equal(store.state.deleted, true, 'the undo is offered');
  assert.ok(store.undoRemove());
  assert.equal(store.active()?.name, 'For later');
});

test('the view stays on when another draft is opened or created', async () => {
  const stored = [draft({ id: 'a', updatedAt: 2 }), draft({ id: 'b', updatedAt: 1 })];
  const store = createStore(disk(stored).store, noPrefs, 'system');
  await store.load(() => '');
  store.setMode('split');
  store.open('b');
  assert.equal(store.state.mode, 'split');
  store.create();
  assert.equal(store.state.mode, 'split');

  store.setMode('read');
  store.open('a');
  assert.equal(store.state.mode, 'read');
  // A blank page has nothing to read: back to the view reading was entered from.
  store.create();
  assert.equal(store.state.mode, 'split');
});

test('the first frame is drawn as the page was left, before anything is read', async () => {
  const prefs: PrefsStore = {
    ...noPrefs,
    peek: () => ({ mode: 'split', railHidden: true }),
  };
  const store = createStore(disk([draft({})]).store, prefs, 'system');
  assert.equal(store.state.mode, 'split');
  assert.equal(store.state.railHidden, true);
});

test('a choice in the settings is followed by the other page', async () => {
  const page = channel();
  const tab = createStore(disk([draft({})]).store, noPrefs, 'system', page());
  const panel = createStore(disk([draft({})]).store, noPrefs, 'system', page());
  await tab.load(() => '');
  await panel.load(() => '');
  panel.setTheme('light');
  panel.setLineNumbers(true);
  panel.setMode('split');
  assert.equal(tab.state.theme, 'light');
  assert.equal(tab.state.lineNumbers, true);
  assert.equal(tab.state.mode, 'write', 'the view is each page its own');
});

test('write and split are remembered, reading is not', async () => {
  let saved: Partial<Prefs> = {};
  const prefs: PrefsStore = {
    async read() {
      return saved;
    },
    async write(next) {
      saved = { ...saved, ...next };
    },
  };
  const store = createStore(disk([draft({})]).store, prefs, 'system');
  await store.load(() => '');
  store.setMode('split');
  store.setMode('read');
  assert.equal(saved.mode, 'split');

  const next = createStore(disk([draft({})]).store, prefs, 'system');
  await next.load(() => '');
  assert.equal(next.state.mode, 'split');

  // A view picked while the disk is answering wins over the remembered one.
  const early = createStore(disk([draft({})]).store, prefs, 'system');
  const loading = early.load(() => '');
  early.setMode('read');
  await loading;
  assert.equal(early.state.mode, 'read');
});

test('a draft deleted while another is being written does not come back', async () => {
  const onDisk = new Map<string, Draft>();
  let release!: () => void;
  const writing = new Promise<void>((resolve) => (release = resolve));
  const slow: DraftStore = {
    async all() {
      return [draft({ id: 'a', updatedAt: 2 }), draft({ id: 'b', updatedAt: 1 })];
    },
    async put(one) {
      await writing;
      onDisk.set(one.id, { ...one });
    },
    async remove(id) {
      onDisk.delete(id);
    },
  };
  const store = createStore(slow, noPrefs, 'system');
  await store.load(() => '');
  store.write('a, edited', 0);
  store.open('b');
  store.write('b, edited', 0);

  const flushed = store.flush();
  const removed = store.remove();
  const purged = store.purge();
  release();
  await Promise.all([flushed, removed, purged]);
  assert.deepEqual([...onDisk.keys()], ['a']);
});
