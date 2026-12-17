# Privacy policy

_Last updated: 2026-12-17_

Scratchpad is a Chrome extension that keeps markdown drafts on your computer.

## Data collection

None. There is no account, analytics, telemetry or server. The extension makes
no network requests, and its content security policy blocks them, including
remote images in a draft.

## Data storage

Everything stays in your Chrome profile:

- **Drafts** in the extension's IndexedDB.
  A deleted draft stays there for 30 days, in **Recently deleted**, and is then
  erased; you can erase it sooner.
- **Preferences** in `chrome.storage.local`: theme, line numbers, spell
  check, reading typeface, focus width, the view, whether the drafts list is
  shown, the open draft, the date of the last backup and whether an update's
  notes have been seen. A copy in `localStorage` lets the page open in the right
  theme at once.
- **A copy of the draft being edited** in `localStorage`, so the last
  keystroke survives a tab closed mid-save. It is cleared once the draft is
  saved, or on the next open.

Nothing is synced or readable by websites, and uninstalling the extension
deletes it all. Backups and exports are files your browser saves when you ask;
the extension does not send them anywhere.

## Permissions

- `storage`, for the preferences above.
- `sidePanel`, to open Scratchpad in Chrome's side panel. It gives no access to
  the page beside it.

There is no host permission: the extension cannot read or change the pages you
visit.

Spell check is off until you turn it on in the settings, and it is Chrome's own.
Its basic version works on your computer; if **Enhanced spell check** is on in
Chrome's settings, Chrome itself sends what you type in any page to Google.

## External links

Links in the preview and in the settings open in a new tab when clicked. The
destination site's own policy applies there.

## Contact

<https://github.com/m4rcone/scratchpad/issues>
