# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.1] — 2026-12-18

### Fixed

- **The side panel's shortcut on Windows.** Chrome keeps `Alt+Shift+P` for tab
  groups there, so the extension got no key at all and the shortcut made a tab
  group instead. It is now `Alt+Shift+L` everywhere but macOS, and the menu
  and settings show that. macOS keeps `⌥⇧P`.

## [2.0.0] — 2026-12-17

Drafts, preferences and backups are the same: nothing is converted, and every
draft opens as it was left.

### Added

- **Pin a draft** to the top of the list, from the list or the ⋯ menu.
- **Recently deleted.** A deleted draft waits there for 30 days, to be restored
  or erased for good. The undo right after deleting is still there.
- **Side panel.** Scratchpad also opens beside any page, from the ⋯ menu or with
  `⌥⇧P`. This needs a second permission, `sidePanel`, which gives no access to
  the page. The toolbar icon still opens the tab.
- Spell check, Chrome's own, off until it is turned on in the settings.
- Colours inside code blocks as they are written, and wrapped list lines that
  hang under their text.
- A link pasted over selected text links it.
- `> [!NOTE]` and GitHub's other callouts in the preview.
- A note on the first open after this update says what changed, once.
- The drafts list can be put away with `⌘\`.

### Changed

- A new editor, CodeMirror 6 in place of ByteMD. It continues lists and indents
  them, and never changes what was typed.
- A new design: the text on a sheet, centred at a reading measure when writing
  too, with everything else on the ground around it.
- The fourteen toolbar icons are now one **Aa** menu, with names and shortcuts.
  The shortcuts are the same.
- Split and narrow windows: below 720px the list slides over the text, the
  actions sit at the foot, and split shows the source alone.
- The preview is loaded and drawn only while it is on screen, and redraws only
  what changed, so writing in a long draft no longer freezes.
- `esc` leaves split view on. `⌘⇧P` goes back from reading to the view it came
  from.
- The theme, spell check, line numbers and reading typeface chosen in one page
  are followed by every other one that is open.
- A search result shows where the words are in the text, instead of repeating
  the title.
- A draft that opens with a code block is titled by its first line of code.
- Diagrams are drawn flat and in greys, like the page around them.
- Windows' contrast themes show which draft, view and option is chosen.
- Scratchpad asks Chrome to keep its data when the disk runs low.

### Fixed

- The last words typed before a page closes are no longer lost when the same
  draft goes on in another page, or when two pages close together.
- The keyboard scrolls the reading view.
- A diagram half typed shows its last drawing and one line on what is wrong,
  instead of mermaid's error picture.
- A list item pasted on an empty item no longer doubles the marker.
- Code with a backtick in it gets the longer marks it needs.
- The contents list works in every view.
- HTML in a draft can no longer take the app's own styles by naming its classes.

## [1.7.2] — 2026-12-16

### Changed

- The view stays on when another draft is opened, and write or split is
  remembered the next time Scratchpad opens. Reading is not: a tab opens ready
  to type. Opening a draft used to go back to write.
- Each draft keeps its undo history and its scroll while the page is open.
  Switching drafts used to lose both.
- A list marker typed twice is left as typed. Folding `- - ` into one marker
  made the rules `* * *` and `- - -`, and a list inside a list item,
  impossible to type.

### Fixed

- Italic on a bold word took half of the bold away (`**word**` became
  `*word*`). It now makes it both, and each comes off on its own.
- Bold, italic, strikethrough and code come off from anywhere inside them. The
  button used with the caret inside `**two words**` wrote
  `****two** words**`.
- A selection with its markers in it is unwrapped instead of wrapped twice, one
  with a space at its end keeps the space outside the markers, and one that
  crosses bold text becomes a single bold stretch.
- A draft deleted while another one was still being saved could come back on
  the next open.

### Security

- Updated the bundled DOMPurify, used by mermaid, and the build tools.

## [1.7.1] — 2026-11-12

### Fixed

- Prices no longer turn into formulas: `R$ 600 a R$ 900` rendered ` 600 a R`
  as maths, since any two `$` on a line made one. A single `$` now opens a
  formula only when no letter or digit sits right before it and no space right
  after, and closes one only after something other than a space and when no
  digit follows. `$x$` and `$\alpha + 1$` render as before; `$ x $`, spaced
  inside, is text.

## [1.7.0] — 2026-11-09

### Added

- Rename a draft from the list: the pencil that takes the place of its time
  under the pointer, or a double click on it. The name stands over the title
  the text gives, everywhere the draft is named — the list, search, the tab
  and an exported file — and the text itself is left as it is, so a prompt
  copied whole carries no title with it. An empty name goes back to the
  text's own title. Renaming does not move the draft up the list, and the
  name follows to other tabs and into backups.

### Changed

- The serif reading typeface also sets the preview in split view, so moving
  between split and read no longer changes the face of the same text.
- The drafts list shows a soft shadow at its top or bottom while drafts still
  hide there, as wide code blocks and tables do at their sides.

### Fixed

- Opening a draft from far down the list threw the list back to its top. It
  stays where it was, and moves only to show a draft opened from elsewhere — a
  new one, or one picked in search.
- The table of contents led to the wrong heading once the draft had a heading
  in a quote or a list, or an empty `#`: every entry after it was out by one.
  In the write view it went nowhere; it now takes the source to the heading,
  caret on it. The entry for the section in view is lit in every view; in
  reading it stayed on the first.
- A heading picked in the table of contents, or a `#fragment` or footnote
  link's target, landed under the toolbar. It now stops just below it.
- On Windows and Linux, the find bar's buttons named their keys as on a Mac
  (`⇧↵`); they read `Shift+Enter` and `Enter` there.

## [1.6.0] — 2026-10-18

### Changed

- The list, numbered list, task and quote buttons toggle and convert: a list
  item clicked as a list loses its marker, a bullet clicked as numbered
  becomes numbered. A heading takes a list item's place instead of being
  written in front of its marker, and a marker goes after the line's indent.
- The code block button wraps the selected lines in a fence.

### Fixed

- Numbers of seven digits or more, and `#123`, were styled as links in the
  editor.
- Front matter — a draft opening with a `---` block of YAML, as posts, skills
  and agent files do — is coloured as YAML in the editor and left out of the
  preview. It used to be YAML in the editor but a rule and a heading in the
  preview, and a `---` that opened a draft as a rule turned the whole draft
  into YAML. Only a block that reads as YAML counts, so a draft that opens
  with a rule and uses more as separators stays prose. Its `title:` or
  `name:` is the draft's title.
- Strikethrough, bold or inline maths on an empty line wrote `~~~~`, `****`
  or `$$`, which opened a block down to the end of the draft. A placeholder
  to type over is written instead.
- Code block, table, block formula and diagram inserted at the end of a draft
  selected the line below the one meant, so typing broke the block.
- Bold, italic and the like across lines wrap each line instead of writing one
  pair of markers around a line break, which rendered as nothing; a second
  click takes them off again.
- A triple-clicked line, formatted from the toolbar, no longer brings the next
  line in with it.
- Every selection is formatted, not only the first.

## [1.5.0] — 2026-10-15

### Added

- Focus mode (`⌘⇧↵` or the toolbar button): the text alone, in any view. The
  toolbar and footer reappear at the window's edges; `esc` leaves. Drag the
  column's edges to set its width, double-click to reset.
- Optional line numbers, hidden in focus and in narrow windows.
- Optional serif typeface for the reading view.

### Changed

- The footer is now a monospace status bar: save state, view, line and
  column, word and token counts.
- The theme switch is a sun/moon icon, and switching themes fades.
- The settings' Theme section is now Appearance, with theme, line numbers and
  reading typeface.

### Fixed

- With overlay scrollbars (macOS), the editor's scrollbar was drawn over the
  toolbar and footer; it now passes under them, like the preview's.
- Closing settings by opening search or a draft left the update notice
  flagged.

## [1.4.0] — 2026-10-14

### Changed

- New draft moves to the top of the rail, under the logo, in the accent,
  with its key beside it; the rail's foot keeps search and settings.
- The rail's head reads "Scratchpad" beside the logo.
- Settings shows the date of the last backup instead of how long ago it was,
  and never in red. The rail and the drafts button no longer flag an overdue
  backup.
- Blank drafts stay until they are deleted. Opening another draft, reloading
  or restoring a backup no longer clears them, and new draft always makes a
  new one, even on a blank page.
- An empty file dropped on the page opens nothing, whatever draft is open.

## [1.3.0] — 2026-10-13

### Added

- Find and replace inside the open draft (`⌘F`), in a panel floating at the
  top right of the text: the count inside the field, a match-case toggle,
  `⌘G` / `⌘⇧G` to step through, and the replace row folded away until it is
  wanted. Replace-all is undone in one step. Chrome's own find missed text scrolled
  out of view.
- A settings panel, opened from the foot of the rail or with `⌘⇧,`: backup,
  Markdown export, theme (system, light or dark) and what the extension is.
- Backups: every draft, whole — text, dates, caret — in one `.json` file,
  saved through Chrome's save dialog, so a dialog closed without saving does
  not count as a backup. Restoring one, from the settings, first shows what
  it would add, update or leave alone, and asks. Restoring the same backup
  twice changes nothing.
- Export every draft as Markdown, one `.md` per draft in a `.zip`, each file
  dated by its draft's last change. A `.zip` of notes, opened from the
  settings, brings every text file in it in as a draft.
- Two scratchpad tabs keep each other up to date instead of overwriting one
  another's text.
- An empty draft lists the shortcuts worth knowing first; they go with the
  first keystroke.
- The `?` sheet lists the app's own shortcuts above the formatting ones.
- The footer counts tokens, roughly, beside the words.
- Task boxes in the preview tick: a click writes the `x` into the text, and
  undo takes it back.
- Settings says how long ago everything was backed up, in red after two
  weeks; the rail flags it on the way in.

### Changed

- An update's news no longer adds a link to the footer. It flags settings, in
  the rail and on the narrow-screen drafts button, until settings is opened,
  where the About section points at the changelog.
- The About section links to the extension's reviews on the Chrome Web Store.
- When the disk refuses the text, "not saved" stays on screen in red, and
  the write is retried on its own, until it lands.
- Copy and export confirm on the button that was pressed.
- Delete asks on its own button, in red, with the keys that answer it beside
  the status; the three seconds left to undo it run down the footer's top
  hairline.
- Escape after a delete prompt, and any footer button clicked with the
  mouse, hand the caret back to the text.
- Keyboard hints are shown as key caps, and the footer, rail and search no
  longer run their parts together with `·`.
- Write, split and read are one segmented switch on the toolbar, drawn like
  the theme switch in the settings; the formatting buttons step back until
  the pointer reaches the toolbar.
- The open draft is tinted in the rail, and every row's title lines up with
  the day labels. The rail's foot is three plain actions — new draft, search
  drafts, settings — each with its key. Search marks the row under the arrows the same way.
- The toolbar and the footer float over the text, a little see-through, so
  the writing shows as it scrolls under them; the caret is kept clear of
  both.
- The footer is split by hairlines: the save state, then the counts; the
  draft's actions, then the theme. It keeps one height whatever it shows,
  and on a narrow window the status gives way instead of running into the
  actions.
- A key and what it does read the same way everywhere, key first:
  `esc close` in settings and search, `↵ delete` and `esc undo` in the
  footer. The rail's own actions keep their keys in a column on the right.
  The `?` sheet's Scratchpad rows have icons like ByteMD's own.
- The settings' and find panel's buttons are drawn as key caps, like the
  shortcut hints, and so are the rail's shortcuts. The footer's actions stay
  plain words; an empty draft says "empty" there instead of "saved".
- The rail's day labels read as headings over their drafts, and its actions
  answer the pointer.
- On a phone the toolbar takes two tidy rows — the view switch and help
  above, the formatting buttons below — and the top bar carries the logo.
- The `?` sheet writes every shortcut alike, as key caps in the app's own
  notation, ByteMD's included.
- Narrower windows, such as Chrome's split view, keep the toolbar on one
  line: below 1100px the rail and the margins narrow, and below 880px the
  rail becomes a sheet opened from a top bar. The counts give way first on a
  thin window.
- A file dragged over the page brings up a note saying what it will become.
- A dropped `.md` or `.txt` keeps its file's date instead of today's.
- Search marks the query in each result.
- State changes fade in over 150 ms, and nothing animates when the system
  asks for reduced motion.

### Fixed

- Undo right after switching drafts no longer brings the previous draft's
  text into the one now open.
- Enter confirms a delete only from the delete button: tabbing to another
  button and pressing enter used to delete the draft instead.
- A disk that cannot be read at startup no longer leaves the page without a
  draft, where typing went nowhere. It opens a draft of its own, says so in
  the footer, and a disk that comes back is written to again.
- A backup whose draft ids are not the extension's own is refused draft by
  draft, instead of their ids being written into the page.
- The heading, maths and diagram menus open whole, instead of as a sliver
  cut off under the toolbar.
- New draft on an empty draft is that draft, and leaving an empty draft
  takes it away: empty "untitled" drafts no longer pile up in the rail.
  Those already there are cleared on the next open.
- The draft being written moves to the top of the rail at once, as its time
  says, instead of at the next reload.
- Searching drafts ignores accents: "titulo" finds "título", and the match
  is marked as it is written.
- Find leaves room for its panel at the top of the text, so a match on the
  first line is no longer hidden under it.
- A list marker typed again right after enter wrote it (`- - `, `2. 2. `,
  `- [ ] [ ] `) is folded back into one, instead of nesting a list.
- Enter on an empty item of a nested list steps out one level, instead of
  ending the whole list.
- The app's shortcuts work on keyboard layouts without Latin letters
  (Russian, Greek, Hebrew…): ⌘⇧F is the key where F sits, as Chrome's own
  shortcuts are.
- On Windows and Linux, where scrollbars take a column of their own, they
  are thin and tinted to the theme, and no longer run under the toolbar and
  the footer with their ends hidden.
- `npm run package` works on Windows: it packs with a Node script instead of
  `rm` and `zip`, and the release workflow uses the same one. Node 22.18 or
  later is required, which is what running the TypeScript tests needed all
  along.

### Accessibility

- Search results are a listbox a screen reader can follow; the open draft is
  marked in the rail; notices such as "copied" are announced.
- The dimmest text in the dark theme now meets WCAG AA contrast (5:1).
- The toolbar works from the keyboard: one tab stop, the arrows between its
  buttons, enter or space to press one, ↓ into the heading, maths and
  diagram menus, escape back to the text. Each button is named for a screen
  reader.
- The focus ring is thicker, and no longer cut off on the rail's and search's
  rows or on "undo"; the search field shows that it has focus.
- The selection is easier to see, and find's and search's matches have a
  warm wash of their own, so a match is never mistaken for the selection;
  the match find is on has a thicker outline. Inline code in the light theme
  and the time on the open draft's row now reach 4.5:1.

## [1.2.0] — 2026-10-08

### Added

- The logo, small and dimmed, at the head of the drafts rail.

### Changed

- A new logo and toolbar icon.
- After a delete, "undo" sits beside the status instead of taking the delete
  button's place, so another draft can be deleted straight away.

## [1.1.0] — 2026-10-07

### Added

- A copy button on every code block in the preview.
- A soft shadow on the side of a code block or table that still scrolls.
- Dropping `.md` or `.txt` files on the page opens each one as a draft.
- The reading view reopens each draft where the reading stopped.

### Changed

- The footer says "saved" only once the text is on disk, and "saving…" while
  it is not.
- The reading and split views let code blocks, tables and diagrams grow
  rightwards past the prose column, up to the pane's edge, keeping the
  column's left edge.
- In split view the source takes its whole pane, as it already did in write
  view, instead of wrapping at the reading measure.
- Table headers no longer break mid-label; a table too wide for its pane
  scrolls instead.
- A confirmed delete can be undone from the footer, or with `esc`, for a few
  seconds.

## [1.0.0] — 2026-09-27

First release.

### Added

- A markdown scratchpad opened from the toolbar icon or `⌥⇧S` / `Alt+Shift+S`,
  in a tab of its own that is reused when already open.
- Silent autosave, down to the last keystroke; the draft reopens with the caret
  where it was.
- Markdown highlighting with the markers kept visible, dimmed.
- Three views: writing, preview beside it (`⌘/`), and reading (`⌘⇧P`).
- A preview with GFM, code highlighting, KaTeX maths, mermaid diagrams and
  emoji. Embedded HTML is sanitized; links open in a new tab.
- Multiple drafts titled by their first line, grouped by day, with full-text
  search.
- Copy a draft, export it as `.md`, delete it with a confirmation step.
- Light and dark themes following the system.
- A layout for narrow windows.

### Security

- One permission: `storage`. No host permissions, no telemetry, no account.
- A content security policy that allows nothing outside the package: no network
  requests, and remote images in drafts are not loaded.

[unreleased]: https://github.com/m4rcone/scratchpad/compare/v2.0.1...HEAD
[2.0.1]: https://github.com/m4rcone/scratchpad/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/m4rcone/scratchpad/compare/v1.7.2...v2.0.0
[1.7.2]: https://github.com/m4rcone/scratchpad/compare/v1.7.1...v1.7.2
[1.7.1]: https://github.com/m4rcone/scratchpad/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/m4rcone/scratchpad/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/m4rcone/scratchpad/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/m4rcone/scratchpad/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/m4rcone/scratchpad/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/m4rcone/scratchpad/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/m4rcone/scratchpad/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/m4rcone/scratchpad/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/m4rcone/scratchpad/releases/tag/v1.0.0
