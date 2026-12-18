# Project context

Chrome extension (MV3): a markdown scratchpad opened from the toolbar icon in
its own tab, or in Chrome's side panel (the same page, with `?panel`). Audience:
developers who work with AI. Free, MIT, no account, no network.

Repository: <https://github.com/m4rcone/scratchpad>. Everything in it —
code, comments, docs, commits, issues and PRs — is written in English.

## Non-negotiable principles

1. Nothing waits on the disk. The editor is mounted and focused before the
   first IndexedDB read; anything typed during that read becomes a draft
   instead of being lost.
2. Saving is automatic and silent.
3. No network requests, no telemetry, no permission beyond what is needed. A
   new permission needs a justification in the README. The manifest's content
   security policy enforces this (`connect-src 'none'`, nothing remote in
   `img-src`); loosening it needs an issue first.
4. Markdown is the editing format.

## Stack

TypeScript, Vite, IndexedDB for content, `chrome.storage.local` for
preferences. No UI framework: static markup plus a few modules that paint
`innerHTML`. `src/background.ts` is the service worker behind the toolbar icon
and the two commands: `Alt+Shift+S` for the tab, `Alt+Shift+L` for the side
panel (`⌥⇧S`, `⌥⇧P` on macOS, where Chrome reads `Alt` as Option). Outside
macOS Chrome keeps `Alt+Shift+P` for tab groups and gives an extension that
asks for it no key at all, so the manifest suggests the panel's key per
platform. `commandChord` in `platform.ts` is what the UI shows, and a test keeps
it in step with the manifest. Before suggesting another command key, check
`chrome://extensions/shortcuts` on Windows: a key Chrome keeps shows as unset.

The first frame is right already. `public/boot.js` runs before it, outside the
bundle, and puts the pinned theme and the hidden list on `<html>` from their
copies in `localStorage`; `prefs.peek()` gives the store the view the same way.
Anything else that must not flash on the way in goes through one of the two.

The editor is CodeMirror 6, wrapped by `src/app/editor.ts`; the rest of the app
sees only its `Editor` interface. `src/app/commands.ts` holds the formats and
the list keys, over pure functions in `format.ts` and `lists.ts`.
`src/app/line-look.ts` draws what belongs to a whole line (heading size, code
ground, hanging indent, line number). Each draft has an editor state of its own,
with its undo history and scroll, while the page is open. What is typed is never
rewritten.

The preview is remark and rehype. `src/app/render.ts` is the only place that
decides how markdown renders; it returns one block per top-level element, with
source offsets kept apart from the HTML so a keystroke does not make every block
below it look changed. `src/app/preview.ts` puts the changed blocks on the page
and is loaded, with the parser, only when a preview is first shown; KaTeX and
mermaid load only for a draft that has them. `src/app/reader.ts` decides when to
draw and keeps the two panes in step.

`src/app/syntax.ts` is the only place that reads markdown by hand, outside the
parse: a line's lead (quote, indent, list marker, task box, heading) and front
matter. `src/app/emphasis.ts` pairs the inline marks on a line, for the formats.

The app owns the view state: `data-mode` is `write`, `split` or `read`. At 720px
and under split shows as write, and the stored choice is left alone. Focus is
independent of it: `data-focus` on the shell, in any view. How large a control
is follows the pointer (`pointer: coarse`), not the width: the side panel is
narrow and used with a mouse.

A draft's text, name, pin and place in the trash change apart, so each has its
own clock: `updatedAt` dates the text and orders the rail, `nameAt` the name,
`pinAt` the pin, `trashAt` the delete.
`src/storage/merge.ts` puts two copies together field by field, and every
place copies meet goes through it: another tab's copy (`adopt`), the disk's
guard in `put`, a restore (`classify`) and the boot mirror. A new per-draft
field that can change without the text needs a clock of its own and a place
in `mergeDraft`, or it is dropped on its way to the other tab, the disk or a
backup. Bumping `updatedAt` instead moves the draft to the top of the rail.

A tab and the side panel are often open together. Each page mirrors what it is
writing to `localStorage` under a key of its own
(`scratchpad.pending.v1.<random>`), since one shared key let two pages closing
together clear each other's; the next page to open takes in every one it finds,
the old shared name included. A change is published once it is on the disk,
except as a page goes away (`flushSync`): then it is published at once, or a page
with the same draft open would type over the last words. A setting about how
everything looks (`SharedPrefs`) is sent to the other pages as a `prefs` event.

The database is `scratchpad`, version 1, since 1.0. New fields on a draft are
optional, opening a draft never writes it, and an older version must still read
what this one wrote.

The rail repaints by rebuilding its `innerHTML` when the markup differs. That
resets the list's scroll and destroys any field in it, so `rail.ts` keeps the
scroll across the rebuild and does not rebuild while a rename field is open.
`rebuild` in `html.ts` gives the keyboard back to the button that had it.

Closing anything that covers the text gives the keyboard back to it
(`focusText` in `main.ts`): whoever closes the list or a panel goes on typing.

A major update shows a note once (`announce` in the preferences, `news.ts`). It
does not take the focus: whoever opened the page is typing already.

Markdown markers stay visible, dimmed. Obsidian-style live preview (markers
hidden until the caret reaches them) was declined. Reading happens in the `read` view.

## Working rules

- Persistence sits behind the `Storage` interface; the UI never calls
  IndexedDB.
- Before adding a shortcut, check `commands.ts` and CodeMirror's
  `defaultKeymap`: the editor gets the key before the page, so a shared chord is
  lost.
- Shortcut labels follow the OS — `⌘⇧F` on macOS, `Ctrl+Shift+F` elsewhere —
  and come from `shortcut` or `formatChord` in `src/app/platform.ts`. Never
  write the glyphs into a string by hand.
- `npm test` uses Node's built-in runner, no dependency. Pure behaviour of our
  own (titles, slugs, snippets, grouping, view toggles, what `render.ts` adds to
  the parse) lands with a test.
- `npm run dev` has no content security policy; check anything network-related
  on a build. The Vite root is `src/`, so the page is at `/pad/index.html`.
  Drafts made there live in the dev server's origin, not the installed
  extension's.
- The store's texts and images are in `docs/store`; `npm run screenshots` retakes
  the images.
- Releases: the same version in `package.json` and `public/manifest.json`
  (integers only), and an entry in `CHANGELOG.md`.
