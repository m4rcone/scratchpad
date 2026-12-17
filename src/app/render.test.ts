import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBlocks } from './render.ts';

const html = (text: string) =>
  renderBlocks(text)
    .map((block) => block.html)
    .join('');

test('a script, a handler and a javascript link do not survive', () => {
  const out = html(
    '<script>alert(1)</script>\n\n<b onclick="x()">hi</b> [a](javascript:alert(1)) <img src=x onerror=y>',
  );
  assert.doesNotMatch(out, /script|onclick|onerror|<img/);
  assert.match(out, /<b>hi<\/b>/);
});

test('maths, code languages and task lists keep the classes they are found by', () => {
  assert.match(html('$x^2$'), /math-inline/);
  assert.match(html('$$\nx\n$$'), /math-display/);
  assert.match(html('```mermaid\ngraph LR\n```'), /language-mermaid/);
  assert.match(html('```js\nconst a = 1\n```'), /hljs-keyword/);
  assert.match(html('- [ ] a'), /task-list-item/);
});

test("pasted HTML keeps its words and loses the classes, which are the app's", () => {
  const out = html(
    '<div class="panel"><p class="notice is-on">Hi</p></div>\n\n<code class="menu language-js">x</code>',
  );
  assert.doesNotMatch(out, /panel|notice|is-on|menu/);
  assert.match(out, /<p>Hi<\/p>/);
  assert.match(out, /language-js/);
});

test('an unknown language is a plain block, not an error', () => {
  assert.match(html('```klingon\nnuqneH\n```'), /nuqneH/);
});

test('a price is not a formula, and front matter is not drawn', () => {
  assert.doesNotMatch(html('R$ 600 a R$ 900'), /math/);
  assert.equal(html('---\ntitle: x\n---\n\nhello'), '<p>hello</p>');
});

test('typing above a block moves its offsets and leaves its HTML as it was', () => {
  const tail = '\n\n## Plan\n\n- [ ] one\n- [x] two';
  const [, heading, list] = renderBlocks(`a${tail}`);
  const [, heading2, list2] = renderBlocks(`abc${tail}`);
  assert.equal(heading2!.html, heading!.html);
  assert.equal(list2!.html, list!.html);
  assert.deepEqual(heading!.marks, [3]);
  assert.deepEqual(heading2!.marks, [5]);
  assert.deepEqual(
    list!.marks.map((at) => at + 2),
    list2!.marks,
  );
  assert.equal(heading2!.at, 5);
});

test('a callout takes its title from its mark, and only from the first line', () => {
  const out = html('> [!WARNING]\n> Mind the gap');
  assert.match(out, /class="callout callout--warning"/);
  assert.match(out, /<p class="callout__title">Warning<\/p>/);
  assert.match(out, /<p>Mind the gap<\/p>/);
  assert.doesNotMatch(out, /\[!/);
  assert.doesNotMatch(html('> say [!NOTE] here'), /callout/);
});

test('footnotes link to ids that exist', () => {
  const out = html('a[^1]\n\n[^1]: note');
  const target = /href="#([^"]+)"/.exec(out)![1]!;
  assert.ok(out.includes(`id="user-content-${target}"`), out);
});
