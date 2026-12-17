import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanName,
  compactCount,
  daysLeft,
  draftTitle,
  fold,
  groupByDay,
  newDraft,
  isArchive,
  isBackupFile,
  isTextFile,
  matches,
  slugOf,
  snippetOf,
  titleOf,
  tokenEstimate,
  wordCount,
} from './model.ts';
import type { Draft } from '../storage/types.ts';

const draft = (over: Partial<Draft>): Draft => ({
  id: 'x',
  text: '',
  createdAt: 0,
  updatedAt: 0,
  schemaVersion: 1,
  ...over,
});

test('the title is the first non-empty line, without the marker', () => {
  assert.equal(titleOf('# a title\n\nbody'), 'a title');
  assert.equal(titleOf('\n\n  plain\n'), 'plain');
  assert.equal(titleOf('   \n'), '');
  assert.equal(titleOf('#'.repeat(3) + ' deep'), 'deep');
});

test('the title drops the block marker in front of the first line', () => {
  assert.equal(titleOf('> a quoted line'), 'a quoted line');
  assert.equal(titleOf('- a list item'), 'a list item');
  assert.equal(titleOf('3. third step'), 'third step');
  assert.equal(titleOf('- [ ] ship it'), 'ship it');
  assert.equal(titleOf('* [x] shipped'), 'shipped');
});

test('the title reads inline markup as the preview would show it', () => {
  assert.equal(titleOf('**Plan** for `parser`'), 'Plan for parser');
  assert.equal(titleOf('read [the docs](https://example.com)'), 'read the docs');
  assert.equal(titleOf('![diagram](https://example.com/a.png)'), 'diagram');
  assert.equal(titleOf('see <https://example.com>'), 'see https://example.com');
  assert.equal(titleOf('an *emphasised* word'), 'an emphasised word');
  assert.equal(titleOf('~~old~~ new'), 'old new');
});

test('the title leaves what only looks like markup alone', () => {
  assert.equal(titleOf('rename user_id to account_id'), 'rename user_id to account_id');
  assert.equal(titleOf('2 * 3 * 4'), '2 * 3 * 4');
  assert.equal(titleOf('#hashtag'), '#hashtag');
  assert.equal(titleOf('-not a list'), '-not a list');
});

test('the slug survives accents and punctuation', () => {
  assert.equal(
    slugOf('# Refatorar o parser de eventos'),
    'refatorar-o-parser-de-eventos',
  );
  assert.equal(slugOf('### ção/ão!!'), 'cao-ao');
  assert.equal(slugOf(''), 'draft');
});

test('the snippet centres on the match', () => {
  const text = 'a'.repeat(60) + ' needle ' + 'b'.repeat(60);
  const snippet = snippetOf(text, 'needle');
  assert.ok(snippet.includes('needle'));
  assert.ok(snippet.startsWith('…'));
});

test('a draft that opens with code is titled by the code, not by its fence', () => {
  const code = '```js\nconst a = 1;\nconst b = 2;\n```\n\nand why';
  assert.equal(titleOf(code), 'const a = 1;');
  assert.equal(snippetOf(code, ''), 'const b = 2; and why');
  assert.equal(titleOf('~~~\nplain\n~~~'), 'plain');
  assert.equal(titleOf('```\n```'), '');
  // Three backticks in a line of text are code in it, and no fence.
  assert.equal(titleOf('```npm i``` first'), 'npm i first');
});

test('a long snippet is cut, and says so', () => {
  const snippet = snippetOf(`title\n${'word '.repeat(40)}`, '');
  assert.equal(snippet.length, 101);
  assert.ok(snippet.endsWith('…'));
  assert.equal(snippetOf(`title\n\n${'a'.repeat(100)}\n\n`, ''), 'a'.repeat(100));
});

test('the last day in the trash still counts as one', () => {
  const day = 86400000;
  const deleted = { trashAt: 0, updatedAt: 0 };
  assert.equal(daysLeft(deleted, 30, 0), 30);
  assert.equal(daysLeft(deleted, 30, day + 1), 29);
  assert.equal(daysLeft(deleted, 30, 29.5 * day), 1);
  assert.ok(daysLeft(deleted, 30, 30.5 * day) <= 0);
  // With no date of its own it never runs out, and one edited since, by a
  // version that does not know the trash, has its days from that edit.
  assert.equal(daysLeft({ updatedAt: 0 }, 30, 90 * day), 30);
  assert.equal(daysLeft({ trashAt: 0, updatedAt: 40 * day }, 30, 41 * day), 29);
});

test('a match the title already shows is not repeated under it', () => {
  const text = '# Parser plan\n\nShip it, then the parser tests.';
  assert.equal(snippetOf(text, 'plan'), 'Ship it, then the parser tests.');
  // Found in the body too, it is shown there.
  assert.equal(snippetOf(text, 'parser'), 'Ship it, then the parser tests.');
  // Where the title does not show it, the line it is on is what is shown.
  assert.equal(
    snippetOf('see [the docs](https://x.dev/a)\n\nbody', 'x.dev'),
    'see [the docs](https://x.dev/a) body',
  );
  assert.ok(snippetOf('---\ntitle: T\ntags: rust\n---\nbody', 'rust').includes('rust'));
});

test('with no query the snippet is the body, not the title again', () => {
  assert.equal(snippetOf('# Plan\n\nship the fix', ''), 'ship the fix');
  assert.equal(snippetOf('\n\n  only a title\n', ''), '');
  assert.equal(snippetOf('title\n## part two\nmore', ''), 'part two more');
  assert.equal(snippetOf('title\n\n## part two\n', ''), 'part two');
  assert.equal(snippetOf('title\n\n#tag and more', ''), '#tag and more');
});

test('front matter names the draft with its title, or its name', () => {
  assert.equal(
    titleOf('---\ntitle: My post\ndate: 2026-10-16\n---\n# Heading'),
    'My post',
  );
  assert.equal(titleOf('---\nname: pdf-skill\ndescription: x\n---\nbody'), 'pdf-skill');
  assert.equal(titleOf('---\nname: a\ntitle: "Quoted"\n---\nbody'), 'Quoted');
  assert.equal(titleOf("---\ntitle: 'single'\n---"), 'single');
  // Nested keys, empty values and multi-line ones name nothing.
  assert.equal(titleOf('---\nmeta:\n  title: nested\n---\n# Heading'), 'Heading');
  assert.equal(titleOf('---\ntitle:\n---\n# Heading'), 'Heading');
  assert.equal(titleOf('---\ntitle: |\n  long\n---\n# Heading'), 'Heading');
  // Without front matter, `---` is a rule and the first line as ever.
  assert.equal(titleOf('---\n# Heading'), '---');
});

test('with front matter the snippet starts after it', () => {
  assert.equal(snippetOf('---\ntitle: Post\n---\n# Intro\ntext', ''), 'Intro text');
  assert.equal(snippetOf('---\ndate: today\n---\n# Intro\ntext', ''), 'text');
});

test('word count ignores surrounding space', () => {
  assert.equal(wordCount('  one   two \n three '), 3);
  assert.equal(wordCount('   '), 0);
});

test('grouping drops empty buckets', () => {
  const now = new Date('2026-09-06T12:00:00').getTime();
  const groups = groupByDay(
    [
      draft({ id: 'a', updatedAt: now - 3600_000 }),
      draft({ id: 'b', updatedAt: now - 40 * 3600_000 }),
    ],
    now,
  );
  assert.deepEqual(
    groups.map((g) => g.label),
    ['today', 'earlier'],
  );
});

test('yesterday is the day before, even one the clocks change on', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    // November 1st, 2026 has 25 hours there.
    const now = new Date('2026-11-02T12:00:00').getTime();
    const early = new Date('2026-11-01T00:30:00').getTime();
    const [group] = groupByDay([draft({ id: 'a', updatedAt: early })], now);
    assert.equal(group?.label, 'yesterday');
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('only markdown and plain text files are taken in a drop', () => {
  assert.ok(isTextFile('notes.md'));
  assert.ok(isTextFile('NOTES.MD'));
  assert.ok(isTextFile('spec.markdown'));
  assert.ok(isTextFile('log.txt'));
  assert.ok(!isTextFile('photo.png'));
  assert.ok(!isTextFile('md'));
  assert.ok(!isTextFile('archive.md.zip'));
});

test('tokens are estimated at four characters each, rounded up', () => {
  assert.equal(tokenEstimate(''), 0);
  assert.equal(tokenEstimate('   '), 0);
  assert.equal(tokenEstimate('abcde'), 2);
});

test('counts stay short enough for the status', () => {
  assert.equal(compactCount(999), '999');
  assert.equal(compactCount(1000), '1k');
  assert.equal(compactCount(1949), '1.9k');
  assert.equal(compactCount(12400), '12k');
});

test('a backup is a .json file; a zip of notes opens as drafts', () => {
  assert.ok(isBackupFile('scratchpad-backup-2026-10-13.json'));
  assert.ok(!isBackupFile('notes.md'));
  assert.ok(isArchive('scratchpad-markdown-2026-10-12.zip'));
  assert.ok(isArchive('NOTES.ZIP'));
  assert.ok(!isArchive('notes.md'));
});

test('search ignores accents and case, both ways', () => {
  assert.ok(matches(draft({ text: 'Teste de título' }), 'titulo'));
  assert.ok(matches(draft({ text: 'teste de titulo' }), 'TÍTULO'));
  assert.ok(matches(draft({ text: 'ação e reação' }), 'acao'));
  assert.ok(!matches(draft({ text: 'título' }), 'titulos'));
});

test('folding keeps where each character came from', () => {
  const { text, at } = fold('Ação');
  assert.equal(text, 'acao');
  assert.deepEqual(at, [0, 1, 2, 3, 4]);
  // A decomposed accent is a character of its own in the original.
  assert.deepEqual(fold('éx'), { text: 'ex', at: [0, 2, 3] });
});

test('the snippet centres on an accented match too', () => {
  const text = 'a'.repeat(60) + ' título ' + 'b'.repeat(60);
  assert.ok(snippetOf(text, 'titulo').includes('título'));
});

test('the filter, the snippet and the marks fold a query the same way', () => {
  // Lowered whole, 'ΟΔΟΣ' ends in a final 'ς'; a character at a time, in 'σ'.
  const text = 'a'.repeat(90) + ' ΟΔΟΣ';
  assert.ok(matches(draft({ text }), 'ΟΔΟΣ'));
  assert.ok(snippetOf(text, 'ΟΔΟΣ').includes('ΟΔΟΣ'));
  // Spaces around a query are not part of it, here or in the marks.
  assert.ok(matches(draft({ text: 'foo.' }), 'foo '));
  assert.ok(snippetOf('b'.repeat(90) + ' foo.', 'foo ').includes('foo'));
});

test('a name given by hand is the title, over the first line and front matter', () => {
  assert.equal(draftTitle({ text: '# heading', name: 'Prompt review' }), 'Prompt review');
  assert.equal(draftTitle({ text: '---\ntitle: post\n---\nbody', name: 'mine' }), 'mine');
  assert.equal(draftTitle({ text: '# heading' }), 'heading');
});

test('a name is tidied to one line, and nothing left means no name', () => {
  assert.equal(cleanName('  Prompt\n  review\t '), 'Prompt review');
  assert.equal(cleanName('   '), undefined);
  assert.equal(cleanName(''), undefined);
  assert.equal(cleanName('x'.repeat(200))?.length, 80);
});

test('a named draft exports under its name', () => {
  assert.equal(slugOf('You are a helpful assistant', 'Revisor de PR'), 'revisor-de-pr');
  assert.equal(slugOf('# Plan', undefined), 'plan');
});

test('search finds a draft by its name as well as its text', () => {
  assert.ok(matches(draft({ text: 'You are a helpful', name: 'Revisão' }), 'revisao'));
  assert.ok(!matches(draft({ text: 'You are a helpful' }), 'revisao'));
});

test("a named draft's snippet starts at its first line, which no title took", () => {
  assert.equal(
    snippetOf('You are a helpful assistant', '', true),
    'You are a helpful assistant',
  );
  assert.equal(snippetOf('# Plan\n\nship the fix', '', false), 'ship the fix');
});

test('pinned drafts lead the rail, in the order they were pinned', () => {
  const at = (id: string, over: object) => ({ ...newDraft('x'), id, ...over });
  const groups = groupByDay([
    at('new', {}),
    at('second', { pinned: true, pinAt: 2 }),
    at('first', { pinned: true, pinAt: 1, updatedAt: 0 }),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.label, group.drafts.map((draft) => draft.id)]),
    [
      ['pinned', ['first', 'second']],
      ['today', ['new']],
    ],
  );
});
