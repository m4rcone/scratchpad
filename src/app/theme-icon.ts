/**
 * Sun and moon are one drawing: for the moon the core grows and a second
 * circle bites into it, and the rays turn and fold away (`pad.css`). The
 * button shows the theme it switches to.
 */
export const THEME_ICON = `<svg class="theme-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
  <mask id="theme-icon-bite"><rect width="24" height="24" fill="#fff"/><circle class="theme-icon__bite" r="7" fill="#000"/></mask>
  <circle class="theme-icon__core" cx="12" cy="12" fill="currentColor" mask="url(#theme-icon-bite)"/>
  <path class="theme-icon__rays" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 2.2v2.1M12 19.7v2.1M2.2 12h2.1M19.7 12h2.1M5.1 5.1l1.5 1.5M17.4 17.4l1.5 1.5M5.1 18.9l1.5-1.5M17.4 6.6l1.5-1.5"/>
</svg>`;
