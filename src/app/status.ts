/**
 * What the app has to say, in two places. The save state and the counts have a
 * line at the foot of the sheet, quiet. A notice — copied, deleted, restored —
 * comes up over everything for a moment, with an undo when there is one.
 *
 * The line changes on every keystroke, which would make it a very talkative
 * live region, so only the notices and a failed save are announced.
 */
import { compactCount, tokenEstimate, wordCount } from './model.ts';
import type { State } from './store.ts';
import { strings } from './strings.ts';

export interface Status {
  paint(state: State, text: string, at: { line: number; column: number } | null): void;
}

export function createStatus(foot: HTMLElement, notice: HTMLElement): Status {
  foot.innerHTML = `<span class="status__save"></span><span class="status__counts"></span>`;
  notice.innerHTML = `<span class="notice__text" role="status"></span><button type="button" class="notice__action" data-action="undo">${strings.undo}</button>`;
  const save = foot.querySelector<HTMLElement>('.status__save')!;
  const counts = foot.querySelector<HTMLElement>('.status__counts')!;
  const words = notice.querySelector<HTMLElement>('.notice__text')!;
  const undo = notice.querySelector<HTMLElement>('.notice__action')!;
  const setText = (el: HTMLElement, value: string) => {
    if (el.textContent !== value) el.textContent = value;
  };

  let countedFor: string | null = null;
  let counted = '';

  return {
    paint(state, text, at) {
      const failure = state.loadFailed
        ? strings.loadFailed
        : state.saveFailed
          ? strings.saveFailed
          : '';
      // Counting is a pass over the whole draft; skip it when nothing changed.
      if (text !== countedFor) {
        countedFor = text;
        counted = text.trim()
          ? `${strings.words(wordCount(text))}, ${strings.tokens(compactCount(tokenEstimate(text)))}`
          : '';
      }
      const place = at && state.lineNumbers ? strings.position(at.line, at.column) : '';
      if (failure) save.setAttribute('role', 'alert');
      else save.removeAttribute('role');
      setText(
        save,
        failure || (state.saving ? strings.saving : counted && strings.saved),
      );
      setText(counts, [counted, place].filter(Boolean).join(', '));
      foot.classList.toggle('is-failed', !!failure);

      const said = state.status || (state.deleted ? strings.deleted : '');
      undo.hidden = !state.deleted || !!state.status;
      const wasOn = notice.classList.contains('is-on');
      notice.classList.toggle('is-on', !!said);
      if (said) setText(words, said);
      // The words stay while the notice fades out. Then they go, so the same
      // ones said again are read aloud again.
      else if (wasOn)
        setTimeout(() => !notice.classList.contains('is-on') && setText(words, ''), 200);
    },
  };
}
