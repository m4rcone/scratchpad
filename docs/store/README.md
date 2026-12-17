# Chrome Web Store listing

What the developer dashboard asks for, in its order. Upload the zip from
`npm run package` and the images in this folder.

## Store listing tab

**Name** (from the manifest): Scratchpad: Markdown notes

**Summary** (from the manifest, 132 characters at most):

> Markdown notes and prompts, one click away. In a tab or beside any page. No
> account, no network: it all stays on your machine.

**Description:**

```text
A place for the text you are about to use: a prompt, a snippet, meeting notes, a reply you want to think about first.

Click the icon and you are back where you stopped, cursor in place. There is no save button. Every keystroke is kept, even if you close the tab.

WRITE
• Markdown with code highlighting, and spell check if you want it
• Preview beside the text, or on its own for reading
• Tables, task lists, LaTeX and Mermaid diagrams
• Copy the whole draft with one shortcut
• Word count and a rough token count

KEEP
• Open it in a tab or in Chrome's side panel
• Search every draft, with or without accents
• Pin the ones you keep using
• Deleted drafts can be restored for 30 days
• Back up everything to one file, or export as .md

PRIVATE
• No account, no sync, no analytics
• No network requests: the extension blocks them itself
• It cannot read the pages you visit

Free and open source: https://github.com/m4rcone/scratchpad
```

**Category:** Productivity → Tools

**Language:** English

**Graphic assets:**

| field                         | file                                               |
| ----------------------------- | -------------------------------------------------- |
| Store icon (128×128)          | `public/icons/128.png`                             |
| Screenshots (1280×800)        | `screenshot-1.png` to `screenshot-5.png`, in order |
| Small promo tile (440×280)    | `promo-small-440x280.png`                          |
| Marquee promo tile (1400×560) | `promo-marquee-1400x560.png`                       |

**Homepage URL:** <https://github.com/m4rcone/scratchpad>
**Support URL:** <https://github.com/m4rcone/scratchpad/issues>

## Privacy tab

**Single purpose:**

> Scratchpad is a place to write and keep markdown notes locally, opened from
> the toolbar icon in a tab of its own, or in Chrome's side panel.

**Permission justification — `storage`:**

> Stores a few preferences in chrome.storage.local (theme, line numbers, spell
> check, reading typeface, focus width, the view, whether the list is shown, the
> open draft, the last backup date and whether an update's notes were seen) so
> the scratchpad reopens as it was left. Draft text lives in the extension's
> IndexedDB, which needs no permission.

**Permission justification — `sidePanel`:**

> Opens the same scratchpad in Chrome's side panel, so a note can be written
> beside the page it is about. It is opened only by the user, from the menu or a
> shortcut, and has no access to the page.

Neither permission shows a warning in Chrome, so an update that adds
`sidePanel` installs by itself and nobody is asked to turn Scratchpad back on.

**Remote code:** No. Every script is bundled; the content security policy
allows `'self'` only.

**Data usage:** tick no data types, and certify the three statements.

**Privacy policy URL:**
<https://github.com/m4rcone/scratchpad/blob/main/PRIVACY.md>

## Distribution tab

Free, public, all regions.

## Retaking the screenshots

```sh
npm run screenshots
```

It serves `dist/`, opens it in headless Chrome, loads the drafts from
`demo-backup.json` (moved to today, with the page's clock set to the same hour,
so the list reads the same every time) and takes each shot. `scenes.html` then
frames each one under its phrase, `promo.html` draws the tiles (`?small` for the
440×280 one), and the first screenshot is copied to `.github/banner.png` for the
README.

The same `demo-backup.json` can be restored from the settings to see the
drafts in the extension itself.
