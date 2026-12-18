/**
 * Every piece of UI copy lives here, so translating is a one-file change.
 * Shortcut labels follow the OS, and disappear where there is no keyboard.
 */
import { commandChord, formatChord, isMac, isTouch, shortcut } from './platform.ts';

const hint = (key: string, shift = false) => (isTouch ? '' : ` ${shortcut(key, shift)}`);
/** Enter as the platform writes it in a chord: `⌘⇧↵`, `Ctrl+Shift+Enter`. */
const ENTER = isMac ? '↵' : 'Enter';
/** Shift+Enter, with no command modifier: `⇧↵`, `Shift+Enter`. */
const SHIFT_ENTER = isMac ? '⇧↵' : 'Shift+Enter';
/** The two keys the manifest asks Chrome for, unless they were changed there. */
const TAB_KEYS = formatChord(commandChord('tab'));
const PANEL_KEYS = formatChord(commandChord('panel'));

export const strings = {
  appName: 'Scratchpad',
  emptyHint: 'Write, paste or drop a file',
  sourceLabel: 'Draft text, in markdown',
  untitled: 'Untitled',
  now: 'now',

  // The drafts list.
  pinned: 'Pinned',
  today: 'Today',
  yesterday: 'Yesterday',
  earlier: 'Earlier',
  newDraft: 'New draft',
  newDraftKeys: isTouch ? '' : shortcut('D', true),
  searchDrafts: 'Search',
  searchKeys: isTouch ? '' : shortcut('F', true),
  railEmpty: 'No drafts yet',
  rename: 'Rename',
  /** `title` arrives escaped, from the rail's markup. */
  renameLabel: (title: string) => `Rename ${title}`,
  renameField: 'Name this draft, or leave it empty for its own title',
  pin: 'Pin to the top',
  unpin: 'Unpin',
  pinLabel: (title: string) => `Pin ${title} to the top`,
  unpinLabel: (title: string) => `Unpin ${title}`,
  railToggle: `Show or hide drafts${hint('\\')}`,
  trash: 'Recently deleted',
  settings: 'Settings',
  settingsKeys: isTouch ? '' : shortcut(',', true),
  newsFlag: 'new',
  themeDark: 'dark',
  themeLight: 'light',
  themeSwitch: (to: string) => `Switch to the ${to} theme`,

  // The bar.
  viewWrite: 'Write',
  viewSplit: 'Split',
  viewRead: 'Read',
  viewsLabel: 'View',
  viewWriteTitle: 'Text only',
  viewSplitTitle: `Text and preview${hint('/')}`,
  viewReadTitle: `Preview only${hint('P', true)}`,
  format: 'Formatting',
  contents: 'Contents',
  more: 'More actions',
  copy: 'Copy',
  copyTitle: `Copy the whole draft${hint('A', true)}`,
  copiedButton: 'Copied',
  copied: 'Copied to the clipboard',
  find: 'Find and replace',
  findKeys: shortcut('F'),
  focus: 'Focus',
  focusKeys: shortcut(ENTER, true),
  export: 'Export as .md',
  exportKeys: shortcut('S'),
  openPanel: 'Open in the side panel',
  panelKeys: PANEL_KEYS,
  openTab: 'Open in a tab',
  tabKeys: TAB_KEYS,
  panelFailed: 'Chrome did not open the side panel. Try its shortcut instead.',
  delete: 'Delete',
  shortcutsLink: 'Keyboard shortcuts',
  focusExit: 'Leave focus',
  focusWidthTitle: 'Drag to set the width; double-click for the default',

  // Formats.
  heading: (level: number) => `Heading ${level}`,
  formats: {
    bold: 'Bold',
    italic: 'Italic',
    strike: 'Strikethrough',
    code: 'Inline code',
    link: 'Link',
    bullet: 'List',
    ordered: 'Numbered list',
    task: 'Task list',
    quote: 'Quote',
    fence: 'Code block',
    table: 'Table',
    formula: 'Formula',
    diagram: 'Diagram',
  },
  tableColumn: 'Column',
  /**
   * Written between a format's markers where there is no word to wrap, and
   * selected to be typed over; keyed by the opening marker.
   */
  formatPlaceholders: {
    '**': 'bold text',
    '*': 'italic text',
    '~~': 'strikethrough',
    '`': 'code',
    $: 'formula',
    '[': 'link text',
  } as Record<string, string>,
  formatPlaceholder: 'text',

  // The status.
  words: (count: number) =>
    `${count.toLocaleString('en-US')} ${count === 1 ? 'word' : 'words'}`,
  tokens: (count: string) => `~${count} tokens`,
  position: (line: number, column: number) => `Ln ${line}, Col ${column}`,
  saved: 'Saved',
  saving: 'Saving…',
  saveFailed: 'Not saved, retrying',
  loadFailed: 'Could not read your drafts. Reload the page.',
  exported: (name: string) => `Exported as ${name}`,
  undo: 'Undo',
  deleted: 'Moved to Recently deleted',
  deletedEmpty: 'Empty draft deleted',

  // Search and find.
  close: 'Close',
  /** Beside every close: the key that does the same. */
  escKey: isTouch ? '' : 'esc',
  searchPlaceholder: 'Search your drafts',
  /** Key and what it does, drawn as key caps rather than run together. */
  searchKeysHelp: [
    ['↑↓', 'move'],
    ['↵', 'open'],
  ] as [string, string][],
  searchCount: (shown: number, total: number) => `${shown} of ${total}`,
  searchEmpty: 'Nothing matches',
  findPlaceholder: 'Find',
  replacePlaceholder: 'Replace with',
  findPrev: isTouch ? 'Previous match' : `Previous match (${SHIFT_ENTER})`,
  findNext: isTouch ? 'Next match' : `Next match (${ENTER})`,
  matchCase: 'Match case',
  toggleReplace: 'Replace',
  replaceOne: 'Replace',
  replaceAll: 'Replace all',
  findCount: (at: number, total: number) => (total ? `${at} of ${total}` : 'No matches'),
  replaced: (count: number) => `Replaced ${count}`,

  // The preview.
  copyCode: 'Copy',
  copyCodeLabel: 'Copy code',
  codeCopied: 'Copied',
  diagramError: (reason: string) => `This diagram is not complete yet: ${reason}`,

  // Files.
  dropTitle: 'Drop to open as a new draft',
  dropDetail: ['.md and .txt files'],
  dropOnly: 'Only .md and .txt files open here',
  dropToSettings: 'Open a .zip or a backup from Settings',
  dropped: (count: number) =>
    count === 1 ? 'Opened as a draft' : `Opened as ${count} drafts`,
  droppedAlready: 'Already here: nothing new to open',
  droppedNothing: 'Nothing to open: those files are empty',
  restoreFailed: 'That file is not a Scratchpad backup',
  zipFailed: 'Could not read that .zip',

  // Recently deleted.
  trashTitle: 'Recently deleted',
  trashExplain: (days: number) =>
    `Deleted drafts stay here for ${days} days, then they are erased.`,
  trashEmpty: 'Nothing here. A draft you delete waits here before it is erased.',
  trashLeft: (days: number) => (days <= 1 ? 'Last day' : `${days} days left`),
  restore: 'Restore',
  restoreLabel: (title: string) => `Restore ${title}`,
  erase: 'Erase',
  eraseLabel: (title: string) => `Erase ${title} for good`,
  eraseAll: 'Erase all',
  eraseConfirm: 'Erase for good?',

  // Settings.
  settingsTitle: 'Settings',
  backupNever: 'No backup yet',
  backupOn: (date: string) => `Last backup ${date}`,
  backupTitle: 'Backup',
  backupExplain:
    'Drafts live only in this Chrome profile: uninstalling the extension or clearing its data erases them. A backup is one .json file with every draft, its dates included, to restore here or on another computer.',
  backupNowButton: 'Back up now',
  restoreButton: 'Restore from a backup…',
  backedUp: (name: string) => `Backed up as ${name}`,
  backupEmpty: 'Nothing to back up yet',
  backupCancelled: 'Not backed up',
  backupFileType: 'Scratchpad backup',
  restoreFrom: (date: string, total: number) =>
    `Backup from ${date}, with ${total} ${total === 1 ? 'draft' : 'drafts'}.`,
  restoreWould: (added: number, updated: number, same: number) =>
    [
      added && `${added} new`,
      updated && `${updated} newer than the copy here`,
      same && `${same} already here`,
    ]
      .filter(Boolean)
      .join(', ') + '.',
  restoreNothing: 'Everything in it is already here.',
  restoreConfirm: 'Restore',
  restoreCancel: 'Cancel',
  restored: (added: number, updated: number) => {
    if (!added && !updated) return 'Nothing new in that backup';
    const parts = [];
    if (added) parts.push(`${added} ${added === 1 ? 'draft' : 'drafts'} restored`);
    if (updated) parts.push(`${updated} updated`);
    return parts.join(', ');
  },
  exportTitle: 'Markdown files',
  exportExplain:
    'Every draft as a .md file, in one .zip, to read or use elsewhere. Each file is dated by its draft’s last change. To bring drafts back whole, use a backup.',
  exportAllButton: 'Export all as Markdown',
  openFilesButton: 'Open .md files…',
  exportedAll: (name: string) => `Exported as ${name}`,
  appearanceTitle: 'Writing and reading',
  themeLabel: 'Theme',
  themeSystem: 'System',
  themeLightOption: 'Light',
  themeDarkOption: 'Dark',
  spellcheckLabel: 'Spell check',
  spellcheckHint:
    'Chrome’s own. With Chrome’s enhanced spell check on, Chrome sends what you type to Google.',
  lineNumbersLabel: 'Line numbers',
  lineNumbersHint: 'With the line and column of the caret in the status.',
  off: 'Off',
  on: 'On',
  readingLabel: 'Reading typeface',
  readingHint: 'For the preview; code stays monospace.',
  readingSans: 'Sans',
  readingSerif: 'Serif',
  shortcutsTitle: 'Keyboard shortcuts',
  aboutTitle: 'About',
  version: (version: string) => `Scratchpad ${version}`,
  aboutPrivacy: 'No account, no network, no telemetry.',
  changelogLink: 'What’s new',
  privacyLink: 'Privacy',
  reviewLink: 'Review',
  shortcuts: [
    ['New draft', shortcut('D', true)],
    ['Search drafts', shortcut('F', true)],
    ['Show or hide drafts', shortcut('\\')],
    ['Find and replace', shortcut('F')],
    ['Split view', shortcut('/')],
    ['Reading view', shortcut('P', true)],
    ['Focus', shortcut(ENTER, true)],
    ['Copy the draft', shortcut('A', true)],
    ['Export as .md', shortcut('S')],
    ['Settings', shortcut(',', true)],
    ['Open from anywhere', TAB_KEYS],
    ['Side panel from anywhere', PANEL_KEYS],
  ] as [string, string][],
  emptyKeys: [
    [shortcut('/'), 'Preview beside'],
    [shortcut('P', true), 'Read'],
    [shortcut('F', true), 'Search drafts'],
    [shortcut('F'), 'Find in this draft'],
  ] as [string, string][],

  /** The note a major update shows once, over the page. */
  news: {
    title: 'Scratchpad 2 is here',
    intro: 'Your drafts are all where you left them.',
    items: [
      [
        'A new editor',
        'It highlights code as you write and never changes what you type.',
      ],
      ['More room for text', 'Formatting is now under Aa. The shortcuts are the same.'],
      [
        'Beside any page',
        `Open it in Chrome’s side panel from the ⋯ menu${isTouch ? '' : ` or with ${PANEL_KEYS}`}.`,
      ],
      [
        'Pin and recover',
        'Pin drafts to the top. Deleted ones can be restored for 30 days.',
      ],
    ] as [string, string][],
    all: 'See all changes',
    dismiss: 'Start writing',
  },
};
