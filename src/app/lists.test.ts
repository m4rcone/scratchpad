import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nestingIndent, outdentEmptyItem, pastedOver, unnestingIndent } from './lists.ts';

test('enter on an empty nested item steps out one level', () => {
  const lines = ['- one', '  - nested', '  - '];
  assert.equal(outdentEmptyItem(lines, 2), '- ');
});

test('a numbered parent gives the number after its own', () => {
  const lines = ['1. one', '2. two', '   - nested', '   - '];
  assert.equal(outdentEmptyItem(lines, 3), '3. ');
});

test('a task parent gives a fresh task box', () => {
  const lines = ['- [x] done', '  - [ ] sub', '  - [ ] '];
  assert.equal(outdentEmptyItem(lines, 2), '- [ ] ');
});

test('three levels step out to the middle one, not the top', () => {
  const lines = ['- a', '  - b', '    - c', '    - '];
  assert.equal(outdentEmptyItem(lines, 3), '  - ');
});

test('inside a quote the quote stays', () => {
  const lines = ['> - a', '>   - b', '>   - '];
  assert.equal(outdentEmptyItem(lines, 2), '> - ');
});

test('a top-level empty item, or one with no parent, is left to enter', () => {
  assert.equal(outdentEmptyItem(['- a', '- '], 1), null);
  assert.equal(outdentEmptyItem(['text', '  - '], 1), null);
  assert.equal(outdentEmptyItem(['- a', '  - b', '  - c'], 2), null);
});

test('tab nests an item under the text of the one above it', () => {
  assert.equal(nestingIndent(['- a', '- b'], 1), 2);
  assert.equal(nestingIndent(['1. a', '2. b'], 1), 3);
  assert.equal(nestingIndent(['10. a', '   - x', '11. b'], 2), 4);
  assert.equal(nestingIndent(['- a'], 0), 2);
});

test('shift-tab brings an item back to its parent', () => {
  assert.equal(unnestingIndent(['1. a', '   - b'], 1), 3);
  assert.equal(unnestingIndent(['- a', '  - b', '    - c'], 2), 2);
  assert.equal(unnestingIndent(['text', '  - b'], 1), 2);
});

test('a list pasted on an empty item takes the place of its marker', () => {
  assert.equal(pastedOver('- ', '- b'), 0);
  assert.equal(pastedOver('  - [ ] ', '- b\n- c'), 2);
  assert.equal(pastedOver('> 1. ', '- b'), 2);
  assert.equal(pastedOver('- a', '- b'), null);
  assert.equal(pastedOver('- ', 'b'), null);
  assert.equal(pastedOver('', '- b'), null);
});
