import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

/** `chrome.storage.local` and `localStorage`, as far as `prefs.ts` goes. */
const synced = new Map<string, unknown>();
const local = new Map<string, string>();
let broken = false;
Object.assign(globalThis, {
  chrome: {
    storage: {
      local: {
        async get(key: string) {
          if (broken) throw new Error('profile busy');
          return { [key]: synced.get(key) };
        },
        async set(values: Record<string, unknown>) {
          for (const [key, value] of Object.entries(values)) synced.set(key, value);
        },
      },
    },
  },
  localStorage: {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => void local.set(key, value),
  },
});

const { prefsStore } = await import('./prefs.ts');

beforeEach(() => {
  synced.clear();
  local.clear();
  broken = false;
});

test('a write keeps the other preferences, and two at once keep each other', async () => {
  const prefs = prefsStore();
  await prefs.write({ theme: 'dark', lineNumbers: true });
  await Promise.all([prefs.write({ mode: 'split' }), prefs.write({ railHidden: true })]);
  assert.deepEqual(await prefs.read(), {
    theme: 'dark',
    lineNumbers: true,
    mode: 'split',
    railHidden: true,
  });
});

test('a profile that cannot be read is not written over', async () => {
  const prefs = prefsStore();
  await prefs.write({ theme: 'dark' });
  broken = true;
  await prefs.write({ mode: 'split' });
  assert.deepEqual(await prefs.read(), {});
  broken = false;
  assert.deepEqual(await prefs.read(), { theme: 'dark' });
});

test('the first frame has the last preferences at once, and no others', async () => {
  assert.deepEqual(prefsStore().peek?.(), {});
  await prefsStore().write({ railHidden: true });
  assert.deepEqual(prefsStore().peek?.(), { railHidden: true });
  local.set([...local.keys()][0]!, '{ cut sho');
  assert.deepEqual(prefsStore().peek?.(), {});
});

test('values that are no preference are dropped on the way in', async () => {
  const prefs = prefsStore();
  await prefs.write({ theme: 'dark', focusWidth: 12, mode: 'read' } as never);
  assert.deepEqual(await prefs.read(), { theme: 'dark' });
});
