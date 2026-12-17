import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outdentEmptyItem } from './lists.ts';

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
