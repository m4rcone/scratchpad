import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commandChord, formatChord, shortcutKey } from './platform.ts';

test("CodeMirror's chords read like the app's own on a Mac", () => {
  assert.equal(formatChord('Cmd-B', true), '⌘B');
  assert.equal(formatChord('Cmd-Shift-C', true), '⌘⇧C');
  assert.equal(formatChord('Cmd-Alt-K', true), '⌘⌥K');
});

test('modifiers come in one order, whatever order they were written in', () => {
  assert.equal(formatChord('Shift-Cmd-K', true), '⌘⇧K');
  assert.equal(formatChord('Shift-Ctrl-K', false), 'Ctrl+Shift+K');
});

test('and elsewhere, with plus signs', () => {
  assert.equal(formatChord('Ctrl-Shift-C', false), 'Ctrl+Shift+C');
  assert.equal(formatChord('Mod-b', false), 'Ctrl+B');
  assert.equal(formatChord('Shift-Mod-k', true), '⌘⇧K');
});

test('a chord ending in a dash keeps it as the key', () => {
  assert.equal(formatChord('Cmd--', true), '⌘-');
});

test('a shortcut is the letter the layout prints, where it prints a Latin one', () => {
  assert.equal(shortcutKey({ key: 'F', code: 'KeyF' }), 'f');
  // AZERTY: the key in QWERTY's A place prints Q, and Q is what it means.
  assert.equal(shortcutKey({ key: 'q', code: 'KeyA' }), 'q');
});

test('on a layout with no Latin letters, the place on the board decides', () => {
  assert.equal(shortcutKey({ key: 'а', code: 'KeyF' }), 'f');
  assert.equal(shortcutKey({ key: 'ש', code: 'KeyA' }), 'a');
});

test('keys that are not letters pass through as they are', () => {
  assert.equal(shortcutKey({ key: '/', code: 'Slash' }), '/');
  assert.equal(shortcutKey({ key: 'Escape', code: 'Escape' }), 'escape');
});

test('the command keys shown are the ones the manifest asks Chrome for', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../../public/manifest.json', import.meta.url), 'utf8'),
  ) as { commands: Record<string, { suggested_key: Record<string, string> }> };
  const suggested = (command: string, mac: boolean) => {
    const keys = manifest.commands[command]!.suggested_key;
    return (mac && keys.mac) || keys.default;
  };
  for (const mac of [true, false]) {
    // Written as the manifest writes them: Alt+Shift+P.
    assert.equal(
      formatChord(commandChord('tab', mac), false),
      suggested('_execute_action', mac),
    );
    assert.equal(
      formatChord(commandChord('panel', mac), false),
      suggested('open-side-panel', mac),
    );
  }
});

test('outside macOS the side panel does not ask for a key Chrome keeps', () => {
  assert.equal(formatChord(commandChord('panel', true), true), '⌥⇧P');
  assert.equal(formatChord(commandChord('panel', false), false), 'Alt+Shift+L');
});
