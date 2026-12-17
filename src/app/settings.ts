/**
 * The settings panel, laid over the editor the way search is: backup and
 * restore first, since they are what keeps the drafts safe, then the Markdown
 * export, the theme, and what the extension is.
 *
 * A restore never happens straight from the file. Reading a backup only
 * shows what it would do — so many new, so many newer than the copy here, so
 * many already here — and the writer says yes. The page holds that pending
 * restore and passes it in; this module only draws it.
 *
 * The HTML is rebuilt only when it would differ, like the rail's.
 */
import type { Backup } from './backup.ts';
import { backupLabel } from './backup.ts';
import type { ImportPreview, State } from './store.ts';
import { FORMATS } from './commands.ts';
import { rebuild, withKey } from './html.ts';
import { CHANGELOG_URL, PRIVACY_URL, REVIEW_URL } from './links.ts';
import { formatChord, isTouch } from './platform.ts';
import { strings } from './strings.ts';

/** A backup that was read and waits for the writer's yes. */
export interface PendingRestore {
  backup: Backup;
  preview: ImportPreview;
}

/**
 * The review link carries a star, on a 48-unit grid. The part tagged `fill` fills in on hover.
 */
const linkIcon = (body: string) =>
  `<svg class="settings__icon" xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 48 48" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const STAR = linkIcon(
  '<path class="fill" d="M24 5.5l5.1 13 13.9.8-10.8 8.9 3.6 13.5L24 34.1l-11.8 7.6 3.6-13.5L5 19.3l13.9-.8Z"/>',
);

const link = (href: string, label: string, icon = '') =>
  `<a class="settings__link" href="${href}" target="_blank" rel="noopener noreferrer">${icon}${label}</a>`;

function restoreCard(pending: PendingRestore): string {
  const { backup, preview } = pending;
  const date = new Date(backup.createdAt).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const changes = preview.added + preview.updated;
  return `<div class="settings__restore" role="group" aria-label="${strings.restoreButton}">
      <p>${strings.restoreFrom(date, backup.drafts.length)}
        ${changes ? strings.restoreWould(preview.added, preview.updated, preview.same) : strings.restoreNothing}</p>
      <div class="settings__row">
        ${changes ? `<button type="button" class="button is-primary" data-action="restore-confirm">${strings.restoreConfirm}</button>` : ''}
        <button type="button" class="button" data-action="restore-cancel">${strings.restoreCancel}</button>
      </div>
    </div>`;
}

export function createSettings(
  root: HTMLElement,
  version: string,
): (state: State, pending: PendingRestore | null) => void {
  let last = '';

  return (state, pending) => {
    if (!state.settingsOpen) return;
    const backup = backupLabel(state.lastBackup, state.drafts);
    const theme = (value: 'system' | 'light' | 'dark', label: string) =>
      `<button type="button" data-action="theme" data-theme-choice="${value}" aria-pressed="${state.theme === value}">${label}</button>`;
    const lines = (value: 'off' | 'on', label: string) =>
      `<button type="button" data-action="line-numbers" data-lines-choice="${value}" aria-pressed="${state.lineNumbers === (value === 'on')}">${label}</button>`;
    const spell = (value: 'off' | 'on', label: string) =>
      `<button type="button" data-action="spellcheck" data-spell-choice="${value}" aria-pressed="${state.spellcheck === (value === 'on')}">${label}</button>`;
    const chords = [
      ...strings.shortcuts,
      ...FORMATS.filter((format) => format.chord).map(
        (format) => [format.label, formatChord(format.chord)] as const,
      ),
    ];
    // The serif option is set in a serif, so the choice shows what it is.
    const font = (value: 'sans' | 'serif', label: string) =>
      `<button type="button" class="settings__font-${value}" data-action="reading-font" data-font-choice="${value}" aria-pressed="${state.readingFont === value}">${label}</button>`;

    /**
     * The look of things is a handful of small choices, so they share one
     * section, a line each: what it is on the left, with a word on it below,
     * and the choice on the right.
     */
    const pref = (id: string, label: string, hint: string, buttons: string) => `
      <div class="settings__pref">
        <div class="settings__pref-text">
          <span class="settings__pref-label" id="settings-${id}">${label}</span>
          ${hint ? `<span class="settings__pref-hint">${hint}</span>` : ''}
        </div>
        <div class="segments" role="group" aria-labelledby="settings-${id}">${buttons}</div>
      </div>`;

    const html = `
      <div class="panel__card">
        <div class="panel__head">
          <h1>${strings.settingsTitle}</h1>
          <button type="button" class="panel__close" data-action="close">${withKey(strings.escKey, strings.close)}</button>
        </div>
        <div class="panel__body">

        <section class="settings__section" aria-labelledby="settings-backup">
          <h2 id="settings-backup">${strings.backupTitle}</h2>
          ${backup ? `<p class="settings__status">${backup}</p>` : ''}
          <p>${strings.backupExplain}</p>
          <div class="settings__row">
            <button type="button" class="button is-primary" data-action="backup">${strings.backupNowButton}</button>
            <button type="button" class="button" data-action="restore">${strings.restoreButton}</button>
          </div>
          ${pending ? restoreCard(pending) : ''}
        </section>

        <section class="settings__section" aria-labelledby="settings-export">
          <h2 id="settings-export">${strings.exportTitle}</h2>
          <p>${strings.exportExplain}</p>
          <div class="settings__row">
            <button type="button" class="button" data-action="export-all">${strings.exportAllButton}</button>
            <button type="button" class="button" data-action="open-files">${strings.openFilesButton}</button>
          </div>
        </section>

        <section class="settings__section" aria-labelledby="settings-appearance">
          <h2 id="settings-appearance">${strings.appearanceTitle}</h2>
          ${pref('theme', strings.themeLabel, '', theme('system', strings.themeSystem) + theme('light', strings.themeLightOption) + theme('dark', strings.themeDarkOption))}
          ${pref('spell', strings.spellcheckLabel, strings.spellcheckHint, spell('off', strings.off) + spell('on', strings.on))}
          ${pref('lines', strings.lineNumbersLabel, strings.lineNumbersHint, lines('off', strings.off) + lines('on', strings.on))}
          ${pref('reading', strings.readingLabel, strings.readingHint, font('sans', strings.readingSans) + font('serif', strings.readingSerif))}
        </section>

        ${
          isTouch
            ? ''
            : `<section class="settings__section" aria-labelledby="settings-shortcuts">
          <h2 id="settings-shortcuts">${strings.shortcutsTitle}</h2>
          <dl class="settings__keys">${chords.map(([label, chord]) => `<div><dt>${label}</dt><dd><kbd>${chord}</kbd></dd></div>`).join('')}</dl>
        </section>`
        }

        <section class="settings__section" aria-labelledby="settings-about">
          <h2 id="settings-about">${strings.aboutTitle}</h2>
          <p class="settings__status">${version ? strings.version(version) : strings.appName}${
            state.whatsNew
              ? ` <span class="news-flag settings__new">${strings.newsFlag}</span>`
              : ''
          }</p>
          <p>${strings.aboutPrivacy}</p>
          <div class="settings__row">
            ${link(CHANGELOG_URL, strings.changelogLink)}
            ${link(PRIVACY_URL, strings.privacyLink)}
            ${link(REVIEW_URL, strings.reviewLink, STAR)}
          </div>
        </section>
        </div>
      </div>`;
    if (html === last) return;
    last = html;
    const scrolled = root.querySelector('.panel__body')?.scrollTop ?? 0;
    rebuild(root, html, '[data-action="backup"]');
    root.querySelector('.panel__body')!.scrollTop = scrolled;
  };
}
