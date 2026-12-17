/**
 * "Recently deleted": the drafts waiting to be brought back or erased. Erasing
 * is the one thing in the app that cannot be undone, so its button asks again,
 * in place, and stops asking when it loses the keyboard.
 */
import { escapeHtml, withKey } from './html.ts';
import { daysLeft, draftTitle, snippetOf } from './model.ts';
import { TRASH_DAYS } from './store.ts';
import type { State } from './store.ts';
import { strings } from './strings.ts';

export function createTrash(
  root: HTMLElement,
  on: { restore(id: string): void; erase(id?: string): void; close(): void },
): (state: State) => void {
  let last = '';

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
    const action = button?.dataset.action;
    if (action === 'close') on.close();
    else if (action === 'restore') on.restore(button!.dataset.id!);
    else if (action === 'erase') {
      if (button!.classList.contains('is-armed')) on.erase(button!.dataset.id);
      else {
        // The question is its name too, to a screen reader, and not which
        // draft it is for, which it has just said.
        button!.classList.add('is-armed');
        button!.dataset.label = button!.ariaLabel ?? '';
        button!.ariaLabel = null;
        button!.textContent = strings.eraseConfirm;
      }
    }
  });
  root.addEventListener('focusout', (event) => {
    const button = event.target as HTMLElement;
    if (!button.classList.contains('is-armed')) return;
    button.classList.remove('is-armed');
    button.ariaLabel = button.dataset.label || null;
    button.textContent = button.dataset.id ? strings.erase : strings.eraseAll;
  });
  const buttons = () => [...root.querySelectorAll<HTMLElement>('button')];

  return (state) => {
    if (!state.trashOpen) return;
    const rows = state.trash
      .map((draft) => {
        const id = escapeHtml(draft.id);
        const title = escapeHtml(draftTitle(draft) || strings.untitled);
        return `<li class="trash__row">
          <div class="trash__text">
            <span class="trash__title">${title}</span>
            <span class="trash__snippet">${strings.trashLeft(daysLeft(draft, TRASH_DAYS))}${
              draft.text.trim()
                ? `. ${escapeHtml(snippetOf(draft.text, '', !!draft.name))}`
                : ''
            }</span>
          </div>
          <button type="button" class="button" data-action="restore" data-id="${id}" aria-label="${strings.restoreLabel(title)}">${strings.restore}</button>
          <button type="button" class="button is-danger" data-action="erase" data-id="${id}" aria-label="${strings.eraseLabel(title)}">${strings.erase}</button>
        </li>`;
      })
      .join('');
    const html = `
      <div class="panel__card">
        <div class="panel__head">
          <h1>${strings.trashTitle}</h1>
          <button type="button" class="panel__close" data-action="close">${withKey(strings.escKey, strings.close)}</button>
        </div>
        <div class="panel__body">
          ${
            rows
              ? `<p>${strings.trashExplain(TRASH_DAYS)}</p><ul class="trash__list">${rows}</ul>
                 ${state.trash.length > 1 ? `<button type="button" class="button is-danger" data-action="erase">${strings.eraseAll}</button>` : ''}`
              : `<p>${strings.trashEmpty}</p>`
          }
        </div>
      </div>`;
    if (html === last) return;
    last = html;
    // Erasing a row takes its button with it: the keyboard goes to the one
    // that takes its place.
    const at = buttons().indexOf(document.activeElement as HTMLElement);
    root.innerHTML = html;
    if (at >= 0) buttons()[Math.min(at, buttons().length - 1)]!.focus();
  };
}
