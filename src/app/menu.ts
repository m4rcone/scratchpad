/**
 * The menus that open from a button: formatting, contents, more actions. They
 * are native popovers, so Chrome closes them on escape and on a click outside,
 * and keeps them over everything. What is added is where they open, the arrow
 * keys, and handing the keyboard back.
 */
export interface Menu {
  /** A button that opens it; several may. */
  attach(button: HTMLButtonElement): void;
}

const GAP = 6;

export function createMenu(
  label: string,
  /** Draws the items each time it opens, as they are then. */
  items: () => string,
  onPick: (item: HTMLElement) => void,
  className = '',
): Menu {
  const root = document.createElement('div');
  root.popover = 'auto';
  root.className = `menu ${className}`;
  root.setAttribute('role', 'menu');
  root.setAttribute('aria-label', label);
  document.body.append(root);

  let anchor: HTMLElement | null = null;
  const entries = () => [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')];

  root.addEventListener('beforetoggle', (event) => {
    const open = (event as ToggleEvent).newState === 'open';
    anchor?.setAttribute('aria-expanded', String(open));
    if (!open || !anchor) return;
    root.innerHTML = items();
    const at = anchor.getBoundingClientRect();
    // From a button in the lower half, as on a narrow window, it opens up.
    const up = at.top > innerHeight / 2;
    root.style.top = up ? 'auto' : `${at.bottom + GAP}px`;
    root.style.bottom = up ? `${innerHeight - at.top + GAP}px` : 'auto';
    root.style.maxHeight = `${(up ? at.top : innerHeight - at.bottom) - 2 * GAP}px`;
    const right = at.left + at.width / 2 > innerWidth / 2;
    root.style.left = right ? 'auto' : `${Math.max(at.left, 8)}px`;
    root.style.right = right ? `${Math.max(innerWidth - at.right, 8)}px` : 'auto';
  });
  root.addEventListener('toggle', (event) => {
    if ((event as ToggleEvent).newState === 'open') entries()[0]?.focus();
  });
  root.addEventListener('click', (event) => {
    const item = (event.target as HTMLElement).closest<HTMLElement>('[role="menuitem"]');
    if (!item) return;
    root.hidePopover();
    onPick(item);
  });
  root.addEventListener('keydown', (event) => {
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (at + 1) % list.length,
      ArrowUp: (at - 1 + list.length) % list.length,
      Home: 0,
      End: list.length - 1,
    }[event.key];
    if (event.key === 'Tab') root.hidePopover();
    if (to === undefined) return;
    event.preventDefault();
    list[to]?.focus();
  });

  return {
    attach(button) {
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
      button.popoverTargetElement = root;
      button.addEventListener('click', () => (anchor = button), { capture: true });
    },
  };
}

const openOne = () => document.querySelector<HTMLElement>('.menu:popover-open');
/** Whether a menu is open: escape is then its own. */
export const menuOpen = () => !!openOne();
export const closeMenu = () => openOne()?.hidePopover();
