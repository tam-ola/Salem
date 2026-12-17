// "Refresh my lesson" (§21): set the current verses aside as past verses and
// start fresh ones. Nothing is deleted; past verses can be tested any time.

import { el } from './text.js';
import { sparrowSvg } from './garden.js';

export function renderRefresh(root, { count, onConfirm, onCancel }) {
  root.replaceChildren(el('div', { class: 'screen' },
    el('main', { class: 'scroll' },
      el('div', { class: 'done-hero' }, sparrowSvg(64)),
      el('h1', { class: 'display' }, 'Refresh your lesson?'),
      el('p', {}, `Your ${count} current verse${count === 1 ? '' : 's'} move to Past verses. They keep everything you have learned, and you can test yourself on them any time with Test me.`),
      el('p', {}, 'Then fresh verses start, two a day, as usual.'),
      el('p', { class: 'muted small' }, 'You can bring any past verse back into practice from the library, or straight after a test.')),
    el('footer', { class: 'actions' },
      el('div', { class: 'helpers' }, el('button', { class: 'ghost plain', type: 'button', onclick: onCancel }, 'Keep my lesson')),
      el('button', { class: 'btn', type: 'button', onclick: onConfirm }, 'Refresh my lesson'))));
}
