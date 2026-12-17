/**
 * The note a major update shows once, the first time the page opens after it.
 *
 * It sits over the text without taking the keyboard: whoever opened the page
 * to write something down is writing already, and those keys belong in the
 * draft. Escape or its button puts it away.
 */
import { CHANGELOG_URL } from './links.ts';
import { escapeHtml } from './html.ts';
import logo from './logo.svg?raw';
import type { State } from './store.ts';
import { strings } from './strings.ts';

export function createNews(
  root: HTMLElement,
  onClose: () => void,
): (state: State) => void {
  root.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('[data-action="dismiss"], a')) onClose();
  });
  return (state) => {
    const on = !!state.announce;
    if (on === !root.hidden) return;
    root.hidden = !on;
    if (!on) return;
    const { title, intro, items, all, dismiss } = strings.news;
    root.innerHTML = `
      <div class="news__head"><span class="news__logo" aria-hidden="true">${logo}</span>
        <div><h2 id="news-title">${title}</h2><p>${intro}</p></div></div>
      <dl>${items.map(([name, what]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(what)}</dd>`).join('')}</dl>
      <div class="news__foot">
        <button type="button" class="button is-primary" data-action="dismiss">${dismiss}</button>
        <a href="${CHANGELOG_URL}" target="_blank" rel="noopener noreferrer">${all}</a>
      </div>`;
  };
}
