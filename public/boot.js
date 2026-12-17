/**
 * Runs before the first paint, which the page's own module is too late for: a
 * pinned theme and a hidden list are on the root by then, so neither flashes
 * past on the way in. Both are the copies `theme.ts` and `prefs.ts` keep in
 * localStorage; without them the page opens as it does by default.
 */
{
  const root = document.documentElement;
  try {
    const theme = localStorage.getItem('scratchpad.theme.v1');
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
    const prefs = JSON.parse(localStorage.getItem('scratchpad.prefs.v1') ?? 'null');
    if (prefs?.railHidden === true) root.dataset.railHidden = '';
  } catch {
    /* the page sets both a moment later, from the preferences themselves */
  }
}
