/**
 * The line over the text: the draft's title, the view, and what is done with
 * the draft. On a narrow window formatting, a new draft, search and copy move
 * to a second line at the foot, where a thumb reaches them.
 *
 * The buttons are built once; a paint touches only what changed.
 */
import { FORMATS } from './commands.ts';
import type { Format } from './commands.ts';
import { escapeHtml } from './html.ts';
import { icons } from './icons.ts';
import { createMenu } from './menu.ts';
import { draftTitle } from './model.ts';
import { formatChord, isTouch } from './platform.ts';
import type { Mode, State } from './store.ts';
import { strings } from './strings.ts';
import type { Heading } from './toc.ts';

/** How long the copy button says it worked. */
const ACK_TIME = 1500;

export type Action =
  | 'rail'
  | 'new'
  | 'search'
  | 'copy'
  | 'find'
  | 'focus'
  | 'rename'
  | 'pin'
  | 'export'
  | 'panel'
  | 'tab'
  | 'shortcuts'
  | 'delete';

export interface BarHandlers {
  view(mode: Mode): void;
  action(action: Action): void;
  format(format: Format): void;
  heading(at: number): void;
}

export interface Bar {
  /**
   * `mode` is the view on screen, which a narrow window may narrow too, and
   * `listAway` says the drafts list is out of sight.
   */
  paint(state: State, mode: Mode, listAway: boolean): void;
  setOutline(headings: Heading[]): void;
  copied(): void;
}

const keys = (value: string) => (value && !isTouch ? `<kbd>${value}</kbd>` : '');
const item = (data: string, label: string, aside = '', extra = '') =>
  `<button type="button" role="menuitem" tabindex="-1" class="menu__item" ${data} ${extra}><span>${label}</span>${aside}</button>`;

/** The menu shows what each format looks like, not only what it is called. */
const formatItem = (format: Format) =>
  item(
    `data-format="${format.id}"`,
    `<span class="format format--${format.id}">${format.label}</span>`,
    keys(format.chord ? formatChord(format.chord) : ''),
  );

export function createBar(
  bar: HTMLElement,
  dock: HTMLElement,
  /** Where this page is: the side panel offers a tab, and a tab the panel. */
  place: 'tab' | 'panel' | 'page',
  on: BarHandlers,
): Bar {
  const button = (action: string, label: string, body: string, title = label) =>
    `<button type="button" class="bar__button" data-action="${action}" aria-label="${escapeHtml(label)}" title="${escapeHtml(title)}">${body}</button>`;
  const view = (mode: Mode, label: string, title: string) =>
    `<button type="button" data-view="${mode}" title="${title}" aria-pressed="false">${label}</button>`;
  const copyButton = `<button type="button" class="bar__button bar__copy" data-action="copy" title="${strings.copyTitle}">${icons.copy}<span>${strings.copy}</span></button>`;

  bar.innerHTML = `
    ${button('rail', strings.railToggle, icons.rail)}
    <span class="bar__title"></span>
    <button type="button" class="bar__button" data-menu="contents" aria-label="${strings.contents}" title="${strings.contents}" hidden>${icons.contents}</button>
    <div class="segments" role="group" aria-label="${strings.viewsLabel}">
      ${view('write', strings.viewWrite, strings.viewWriteTitle)}
      ${view('split', strings.viewSplit, strings.viewSplitTitle)}
      ${view('read', strings.viewRead, strings.viewReadTitle)}
    </div>
    <button type="button" class="bar__button bar__format" data-menu="format" aria-label="${strings.format}" title="${strings.format}">Aa</button>
    ${copyButton}
    <button type="button" class="bar__button" data-menu="more" aria-label="${strings.more}" title="${strings.more}">${icons.more}</button>`;
  dock.innerHTML = `
    <button type="button" class="bar__button bar__format" data-menu="format" aria-label="${strings.format}">Aa</button>
    ${button('new', strings.newDraft, icons.plus)}
    ${button('search', strings.searchDrafts, icons.search)}
    ${copyButton}`;

  let outline: Heading[] = [];
  let last: State | null = null;

  const format = createMenu(
    strings.format,
    () => FORMATS.map(formatItem).join(''),
    (picked) => on.format(FORMATS.find(({ id }) => id === picked.dataset.format)!),
    'menu--format',
  );
  const contents = createMenu(
    strings.contents,
    () => {
      const top = Math.min(...outline.map(({ level }) => level));
      return outline
        .map(({ level, title, at }) =>
          item(
            `data-at="${at}"`,
            escapeHtml(title),
            '',
            `style="--level:${Math.min(level - top, 4)}"`,
          ),
        )
        .join('');
    },
    (picked) => on.heading(Number(picked.dataset.at)),
    'menu--contents',
  );
  const more = createMenu(
    strings.more,
    () => {
      const open = last?.drafts.find((draft) => draft.id === last?.activeId);
      const act = (action: Action, label: string, chord = '') =>
        item(`data-action="${action}"`, label, keys(chord));
      const rule = '<hr class="menu__rule" />';
      return [
        last?.mode === 'read' ? '' : act('find', strings.find, strings.findKeys),
        act('focus', strings.focus, strings.focusKeys),
        place === 'tab' ? act('panel', strings.openPanel, strings.panelKeys) : '',
        place === 'panel' ? act('tab', strings.openTab, strings.tabKeys) : '',
        rule,
        act('pin', open?.pinned ? strings.unpin : strings.pin),
        act('rename', strings.rename),
        act('export', strings.export, strings.exportKeys),
        act('delete', strings.delete),
        isTouch ? '' : rule + act('shortcuts', strings.shortcutsLink),
      ].join('');
    },
    (picked) => on.action(picked.dataset.action as Action),
  );
  const menus = { format, contents, more };

  for (const root of [bar, dock]) {
    for (const opener of root.querySelectorAll<HTMLButtonElement>('[data-menu]'))
      menus[opener.dataset.menu as keyof typeof menus].attach(opener);
    // The text keeps the caret while its buttons are used with the mouse.
    root.addEventListener('mousedown', (event) => {
      if ((event.target as HTMLElement).closest('button')) event.preventDefault();
    });
    root.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>(
        '[data-view],[data-action]',
      );
      if (target?.dataset.view) on.view(target.dataset.view as Mode);
      else if (target?.dataset.action) on.action(target.dataset.action as Action);
    });
  }

  const title = bar.querySelector<HTMLElement>('.bar__title')!;
  const contentsButton = bar.querySelector<HTMLElement>('[data-menu="contents"]')!;
  const railButton = bar.querySelector<HTMLElement>('[data-action="rail"]')!;
  const formatButtons = [bar, dock].map((root) =>
    root.querySelector<HTMLButtonElement>('[data-menu="format"]')!,
  );
  let ack: number | undefined;

  return {
    paint(state, mode, listAway) {
      last = state;
      const open = state.drafts.find((draft) => draft.id === state.activeId);
      const text = (open && draftTitle(open)) || (state.loaded ? strings.untitled : '');
      if (title.textContent !== text) title.textContent = text;
      for (const segment of bar.querySelectorAll<HTMLElement>('[data-view]'))
        segment.setAttribute('aria-pressed', String(segment.dataset.view === mode));
      // Reading has no source to format.
      for (const opener of formatButtons) opener.disabled = mode === 'read';
      // With the list out of sight, its news would be too.
      railButton.classList.toggle(
        'is-flagged',
        listAway && !!state.whatsNew && !state.settingsOpen,
      );
    },
    setOutline(headings) {
      outline = headings;
      contentsButton.hidden = headings.length < 2;
    },
    copied() {
      const buttons = [bar, dock].map((root) =>
        root.querySelector<HTMLElement>('.bar__copy')!,
      );
      clearTimeout(ack);
      const say = (label: string, done: boolean) => {
        for (const el of buttons) {
          el.querySelector('span')!.textContent = label;
          el.classList.toggle('is-done', done);
        }
      };
      say(strings.copiedButton, true);
      ack = window.setTimeout(() => say(strings.copy, false), ACK_TIME);
    },
  };
}
