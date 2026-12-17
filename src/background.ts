/**
 * Service worker: the toolbar icon opens the scratchpad.
 *
 * One tab is enough. If the page is already open somewhere, the click brings
 * that tab and its window to the front instead of stacking a second copy of
 * the same drafts. `runtime.getContexts` sees the extension's own pages without
 * the `tabs` permission, so finding it costs nothing in the manifest.
 *
 * The keyboard command (`_execute_action` in the manifest) lands here too: with
 * no popup declared, Chrome reports it as a click on the icon.
 */
import { isFeatureRelease, isMajorRelease } from './app/release.ts';
import { prefsStore } from './storage/prefs.ts';

const PAGE = chrome.runtime.getURL('pad/index.html');

/** The page's own URL, whatever fragment or query it picked up since. */
const isPage = (url: string | undefined) => url?.split(/[?#]/)[0] === PAGE;

async function openPad(): Promise<void> {
  // Filtered here rather than through `documentUrls`, which matches the whole
  // URL: a footnote link or a reload with `#` would hide the tab from it.
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.TAB],
  });
  const open = contexts.find(
    (context) => context.tabId !== -1 && isPage(context.documentUrl),
  );

  if (open) {
    await chrome.tabs.update(open.tabId, { active: true });
    await chrome.windows.update(open.windowId, { focused: true });
    return;
  }

  await chrome.tabs.create({ url: PAGE });
}

chrome.action.onClicked.addListener(() => void openPad());

// The side panel's own page asks for a tab, which is found or opened here.
chrome.runtime.onMessage.addListener((message: unknown) => {
  if (message === 'open-tab') void openPad();
});

// Chrome opens the panel only while it answers the keys, so nothing is
// awaited before the call.
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'open-side-panel' || tab?.windowId === undefined) return;
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {
    /* a window with no panel, like a popup's */
  });
});

// Chrome tucks a new extension into the puzzle-piece menu, so a first install
// would otherwise leave nothing on screen to click. An update opens nothing:
// a new minor or major only leaves a note for the page, which flags settings
// until it is opened, and points at the changelog from there. A new major also
// introduces itself on the page, once (`news.ts`).
chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) void openPad();
  if (reason !== chrome.runtime.OnInstalledReason.UPDATE) return;
  const current = chrome.runtime.getManifest().version;
  if (isFeatureRelease(previousVersion, current)) {
    const announce = isMajorRelease(previousVersion, current)
      ? { announce: current }
      : {};
    void prefsStore().write({ whatsNew: current, ...announce });
  }
});
