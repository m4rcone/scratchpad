import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairAround, pairsOf } from './emphasis.ts';

const marked = (line: string, mark: string) =>
  pairsOf(line, mark)!.map(({ from, to }) => line.slice(from, to));

test('bold and italic are told apart', () => {
  assert.deepEqual(marked('**bold** and *italic*', '**'), ['**bold**']);
  assert.deepEqual(marked('**bold** and *italic*', '*'), ['*italic*']);
  assert.deepEqual(marked('***both***', '**'), ['**both**']);
  assert.deepEqual(marked('***both***', '*'), ['***both***']);
  assert.deepEqual(marked('**a *b* c**', '**'), ['**a *b* c**']);
  assert.deepEqual(marked('**a *b* c**', '*'), ['*b*']);
});

test('what only looks like a mark is not one', () => {
  assert.deepEqual(marked('* item * 2', '*'), []);
  assert.deepEqual(marked('2 * 3 * 4', '*'), []);
  assert.deepEqual(marked('\\*not\\*', '*'), []);
  assert.deepEqual(marked('`a * b` and *c*', '*'), ['*c*']);
  assert.deepEqual(marked('**one **two', '**'), []);
  assert.deepEqual(marked('~~~~', '~~'), []);
});

test('code spans pair runs of the same length', () => {
  assert.deepEqual(marked('`a` and ``b ` c``', '`'), ['`a`']);
});

test('a mark not read here says so', () => {
  assert.equal(pairsOf('[a](b)', '['), null);
});

test('the innermost pair around a span; a caret at its edge is outside', () => {
  const pairs = pairsOf('**bold**', '**')!;
  assert.deepEqual(pairAround(pairs, 3, 3), { from: 0, to: 8 });
  assert.deepEqual(pairAround(pairs, 0, 8), { from: 0, to: 8 });
  assert.equal(pairAround(pairs, 8, 8), null);
  assert.equal(pairAround(pairs, 0, 0), null);
});
