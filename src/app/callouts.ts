/**
 * GitHub's callouts: a quote whose first line is `[!NOTE]`, or one of its four
 * siblings, is drawn as a note with a title. Anything else stays a quote.
 */
import type { HastNode } from './images.ts';

const KIND = /^\s*\[!(note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i;

export function callouts(node: HastNode): void {
  for (const child of node.children ?? []) {
    callouts(child);
    if (child.tagName !== 'blockquote') continue;
    const first = child.children?.find((part) => part.type === 'element');
    const words = first?.tagName === 'p' ? first.children?.[0] : undefined;
    const kind = words?.type === 'text' ? KIND.exec(words.value ?? '') : null;
    if (!kind || !first) continue;
    const name = kind[1]!.toLowerCase();
    words!.value = words!.value!.slice(kind[0].length);
    // The line break after the mark goes with it.
    if (!words!.value) first.children!.shift();
    if (first.children![0]?.tagName === 'br') first.children!.shift();
    const next = first.children![0];
    if (next?.type === 'text') next.value = next.value?.replace(/^\n/, '') ?? '';
    if (!first.children!.length)
      child.children!.splice(child.children!.indexOf(first), 1);
    child.properties = {
      ...child.properties,
      className: ['callout', `callout--${name}`],
    };
    child.children!.unshift({
      type: 'element',
      tagName: 'p',
      properties: { className: ['callout__title'] },
      children: [{ type: 'text', value: name[0]!.toUpperCase() + name.slice(1) }],
    });
  }
}
