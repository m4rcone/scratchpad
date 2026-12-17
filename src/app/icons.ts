/** The app's icons, on one 20-unit grid and one stroke, in the text's ink. */
const svg = (body: string) =>
  `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  rail: svg(
    '<rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2.5"/><path d="M7.75 3.75v12.5"/>',
  ),
  contents: svg('<path d="M3.5 5.5h13M6.5 10h10M6.5 14.5h10"/>'),
  more: svg(
    '<g fill="currentColor" stroke="none"><circle cx="4.5" cy="10" r="1.4"/><circle cx="10" cy="10" r="1.4"/><circle cx="15.5" cy="10" r="1.4"/></g>',
  ),
  plus: svg('<path d="M10 4v12M4 10h12"/>'),
  search: svg('<circle cx="9" cy="9" r="5.25"/><path d="M13 13l3.75 3.75"/>'),
  copy: svg(
    '<rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M13 7V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7"/>',
  ),
  pencil: svg('<path d="M12.75 4.25l3 3L7.5 15.5l-3.75.75.75-3.75z"/>'),
  pin: svg('<path d="M7 3.5h6M8 3.5v4.75L5.5 11.5h9L12 8.25V3.5M10 11.5v5"/>'),
  pinned: svg(
    '<path fill="currentColor" d="M8 3.5v4.75L5.5 11.5h9L12 8.25V3.5z"/><path d="M7 3.5h6M10 11.5v5"/>',
  ),
  close: svg('<path d="M5 5l10 10M15 5L5 15"/>'),
};
