import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hangOf } from './line-look.ts';

test('a wrapped line hangs under its text, past marker and box', () => {
  assert.equal(hangOf('- item'), 2);
  assert.equal(hangOf('10. item'), 4);
  assert.equal(hangOf('  - [ ] task'), 8);
  assert.equal(hangOf('> quote'), 2);
  assert.equal(hangOf('plain text'), 0);
  assert.equal(hangOf('# heading'), 0);
  assert.equal(hangOf('- '), 0);
});
