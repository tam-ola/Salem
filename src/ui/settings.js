// Settings: text size first, because it matters most (SPEC.md §12).

import { el, verseText } from './text.js';
import * as icons from './icons.js';
import { tabbar } from './tabbar.js';

export const TEXT_SCALES = [['Small', 0.95], ['Medium', 1], ['Large', 1.15], ['Extra large', 1.3]];

export function renderSettings(root, { settings, sample, degraded, account, onChange, onIntro, go }) {
  const group = (title, name, options, value) => el('fieldset', { class: 'card' },
    el('legend', { class: 'eyebrow' }, title),
    el('div', { class: 'segmented' }, ...options.map(([label, v]) => el('button', {
      type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value),
      onclick: () => onChange(name, v),
    }, label))));

  const main = el('main', { class: 'scroll' },
    el('h1', { class: 'display' }, 'You'),
    account,
    group('Text size', 'textScale', TEXT_SCALES, settings.textScale),
    sample ? el('p', { class: 'verse sample' }, verseText(sample)) : null,
    group('Appearance', 'theme', [['Match device', 'system'], ['Day', 'light'], ['Night', 'dark']], settings.theme),
    group('Sounds', 'sound', [['Off', false], ['Wind chimes', true]], !!settings.sound),
    el('button', { class: 'ghost', type: 'button', onclick: onIntro }, 'See the introduction again'),
    el('p', { class: 'muted small' }, degraded
      ? 'This browser is not letting the app save. Progress lasts only until the tab closes.'
      : settings.signedIn ? 'A copy is also kept on this device, so practice works with no signal.' : 'Your progress is saved in this browser on this device only.'));
  root.replaceChildren(el('div', { class: 'screen has-tabs' }, main, tabbar('you', go)));
}
