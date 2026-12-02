// Bottom navigation: four tabs, hidden during a session (SPEC.md §11).

import { el } from './text.js';
import * as icons from './icons.js';

const TABS = [
  ['today', 'Today', () => icons.drop(20)],
  ['library', 'Library', () => icons.book()],
  ['progress', 'Progress', () => icons.plant(3, 24)],
  ['you', 'You', () => icons.gear()],
];

export function tabbar(active, go) {
  return el('nav', { class: 'tabbar', 'aria-label': 'Main' }, ...TABS.map(([id, label, icon]) => el('button', {
    type: 'button', class: id === active ? 'on' : '', 'aria-current': id === active ? 'page' : null,
    onclick: () => go(id),
  }, icon(), el('span', {}, label))));
}
