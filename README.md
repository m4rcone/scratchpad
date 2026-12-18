# Scratchpad

A place for the text you are about to use: a prompt, a snippet, meeting notes, a
reply you want to think about first. One click in Chrome, in a tab or beside any
page. No account, no network: it all stays on your machine.

**[Install from the Chrome Web Store][store]**

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/pfcimbknnlnnebpaohbocihjjmcejoml.svg)][store]
[![CI](https://github.com/m4rcone/scratchpad/actions/workflows/ci.yml/badge.svg)](https://github.com/m4rcone/scratchpad/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Scratchpad in split view: a prompt in markdown on the left and the page it renders on the right](.github/banner.png)

## Use

1. Click the icon, or press `⌥⇧S` anywhere in Chrome. You are back where you
   stopped, caret in place.
2. Write. There is no save button: every keystroke is kept, even if the tab
   closes right away.
3. Press **Copy**, or `⌘⇧A`, and paste it where it goes.

To write beside a page, open the side panel with `⌥⇧P` (`Alt+Shift+L` on
Windows and Linux) or from the ⋯ menu.

## What it does

- **Write.** Markdown with its markers visible and colours inside code. Lists
  continue as you type, and what you type is never changed. Spell check is there
  if you turn it on.
- **Preview.** Beside the text or on its own: tables, task lists you can tick,
  code, LaTeX, Mermaid, callouts and `:emoji:`. Embedded HTML is sanitized.
- **Find it again.** Drafts are titled by their first line, or by a name you
  give. Search them all, pin the ones you keep using, and restore deleted ones
  for 30 days.
- **Focus.** The text alone, at a width you set by dragging.
- **Take it out.** Copy or export a draft as `.md`, drop a `.md` or `.txt` file
  to open it, back everything up to one `.json` file, or export all as a `.zip`.

Version **2.0.0**. See [what changed](CHANGELOG.md).

## Shortcuts

On Windows and Linux, `⌘` is `Ctrl` and `⌥` is `Alt`.

| shortcut | action                                         |
| -------- | ---------------------------------------------- |
| `⌥⇧S`    | open Scratchpad in a tab, from anywhere ¹      |
| `⌥⇧P`    | open it in the side panel, from anywhere ¹ ²   |
| `⌘⇧D`    | new draft                                      |
| `⌘⇧F`    | search drafts                                  |
| `⌘\`     | show or hide the drafts list                   |
| `⌘F`     | find and replace (`⌘G` / `⌘⇧G` next, previous) |
| `⌘/`     | split view                                     |
| `⌘⇧P`    | reading view                                   |
| `⌘⇧↵`    | focus                                          |
| `⌘⇧A`    | copy the draft                                 |
| `⌘S`     | export as `.md`                                |
| `⌘⇧,`    | settings                                       |
| `esc`    | close what is open, leave focus or reading     |

¹ Configurable at `chrome://extensions/shortcuts`. The **Aa** menu shows the
formatting ones, and the settings list them all.

² `Alt+Shift+L` on Windows and Linux: Chrome on Windows keeps `Alt+Shift+P` for
tab groups.

## Privacy

Drafts live in your Chrome profile and are erased when the extension is
uninstalled, so back them up from **Settings** first. Two permissions, and
neither reads the pages you visit:

- `storage` keeps your preferences.
- `sidePanel` opens Scratchpad beside a page.

The extension's own content security policy blocks every network request. See
[PRIVACY.md](PRIVACY.md).

## Development

Requires Node 22.18+.

```bash
git clone https://github.com/m4rcone/scratchpad.git
cd scratchpad
npm install
npm run build
```

In `chrome://extensions`, enable developer mode, choose **Load unpacked** and
select `dist/` (Chrome 120+).

| command                           | action                               |
| --------------------------------- | ------------------------------------ |
| `npm run dev`                     | Vite dev server                      |
| `npm run build`                   | type-check and build `dist/`         |
| `npm test`                        | unit tests                           |
| `npm run lint` / `npm run format` | ESLint / Prettier                    |
| `npm run package`                 | zip `dist/` for the Chrome Web Store |
| `npm run screenshots`             | retake the store's images            |
| `npm run icons`                   | regenerate the icons                 |

The dev server has no content security policy; test anything network-related
against `dist/`. The store's texts and images are in [docs/store](docs/store).

## License

[MIT](LICENSE) © Marcone Boff

[store]: https://chromewebstore.google.com/detail/scratchpad/pfcimbknnlnnebpaohbocihjjmcejoml
