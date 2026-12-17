import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markHeadings, outlineOf } from './toc.ts';
import type { HastNode } from './images.ts';

const text = (value: string): HastNode => ({ type: 'text', value });
const heading = (tagName: string, at: number, children = [text('x')]): HastNode => ({
  type: 'element',
  tagName,
  properties: {},
  position: { start: { offset: at } },
  children,
});

test('the top-level headings with text are marked with where they start', () => {
  const alpha = heading('h1', 0);
  const beta = heading('h2', 20);
  const tree: HastNode = { type: 'root', children: [alpha, text('\n'), beta] };
  markHeadings(tree);
  assert.equal(alpha.properties?.dataHeadingAt, 0);
  assert.equal(beta.properties?.dataHeadingAt, 20);
});

test('a heading in a quote or an empty one is not an entry, and is not marked', () => {
  const quoted = heading('h2', 12);
  const empty = heading('h3', 30, []);
  const quote: HastNode = {
    type: 'element',
    tagName: 'blockquote',
    properties: {},
    children: [quoted],
  };
  const tree: HastNode = { type: 'root', children: [quote, empty] };
  markHeadings(tree);
  assert.equal(quoted.properties?.dataHeadingAt, undefined);
  assert.equal(empty.properties?.dataHeadingAt, undefined);
});

test('other elements are left alone', () => {
  const paragraph = heading('p', 5);
  markHeadings({ type: 'root', children: [paragraph] });
  assert.equal(paragraph.properties?.dataHeadingAt, undefined);
});

test('the outline lists headings with where they start', () => {
  const text = '# One\n\ntext\n\n## **Two** and [three](url) ##\n';
  assert.deepEqual(outlineOf(text), [
    { level: 1, title: 'One', at: 0 },
    { level: 2, title: 'Two and three', at: text.indexOf('##') },
  ]);
});

test('what only looks like a heading is not in the outline', () => {
  const text = [
    '---',
    '# a comment: in yaml',
    'title: x',
    '---',
    '```sh',
    '# a comment in code',
    '~~~',
    '```',
    '#tag',
    '> # quoted',
    '- # listed',
    '#',
    '# Real',
  ].join('\n');
  assert.deepEqual(
    outlineOf(text).map((heading) => heading.title),
    ['Real'],
  );
});
