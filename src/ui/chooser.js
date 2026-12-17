// Choose the verses to start with: search the library, or add any verse in
// the Bible. Chosen verses are learned first, in the order picked.

import { el, verseText } from './text.js';
import * as icons from './icons.js';
import { parseReference, parseBook, referenceMatches } from '../refparse.js';
import { normalizeText } from '../grading.js';

const LIMIT = 60;
const opening = (text, n = 10) => { const w = text.split(' '); return w.length > n ? `${w.slice(0, n).join(' ')}…` : text; };

export function renderChooser(root, { verses, suggested, state: s, onState, onAddFromBible, onStart, onBack }) {
  const set = (changes) => onState({ ...s, focus: false, ...changes });
  const q = s.query.trim();
  const ref = parseReference(q) ?? (q.replace(/[^a-z]/gi, '').length >= 3 && parseBook(q) ? { book: parseBook(q), chapter: null, segments: null } : null);
  const words = ref ? [] : normalizeText(q).split(' ').filter(Boolean);
  const list = !q ? suggested
    : verses.filter((v) => (ref ? referenceMatches(ref, v) : words.every((w) => `${normalizeText(v.reference)} ${normalizeText(v.text)}`.includes(w)))).slice(0, LIMIT);
  const byId = new Map(verses.map((v) => [v.id, v]));

  const search = el('input', {
    type: 'search', id: 'chooser-search', class: 'search', value: s.query, placeholder: 'Find a verse: John 3:16, Psalm 23, or words',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Find a verse',
  });
  let timer = null;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => onState({ ...s, query: search.value, focus: true }), 150); });

  const toggle = (id) => {
    const next = s.selected.filter((x) => x !== id);
    if (next.length === s.selected.length) next.push(id);
    set({ selected: next });
  };
  const chips = s.selected.length ? el('div', { class: 'tag-list chosen' }, ...s.selected.map((id) => el('button', {
    type: 'button', class: 'filter on', 'aria-label': `Remove ${byId.get(id)?.reference}`, onclick: () => toggle(id),
  }, byId.get(id)?.reference ?? id, ' ×'))) : null;

  const rows = list.map((v) => {
    const on = s.selected.includes(v.id);
    return el('button', { type: 'button', class: `lib-row ${on ? 'selected' : ''}`, 'aria-pressed': String(on), onclick: () => toggle(v.id) },
      el('span', { class: `tick ${on ? 'on' : ''}`, 'aria-hidden': 'true' }, on ? icons.check(16) : null),
      el('span', { class: 'lib-main' }, el('span', { class: 'lib-ref' }, v.reference), el('span', { class: 'lib-open' }, verseText(opening(v.text)))),
      el('span', { class: 'lib-len muted' }, `${v.word_count} words`));
  });

  const main = el('main', { class: 'scroll chooser' },
    el('div', { class: 'row2' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: onBack }, icons.back()), el('h1', { class: 'display' }, 'Choose your verses'), el('span', { class: 'spacer' })),
    el('p', { class: 'muted' }, 'Tap the verses you want to learn first. You will meet them two a day, in the order you pick them.'),
    chips,
    el('label', { class: 'search-wrap' }, icons.search(), search),
    el('p', { class: 'eyebrow' }, q ? `${list.length} found` : 'Well-loved verses to start with'),
    el('div', { class: 'lib-list' }, ...rows),
    q && !list.length ? el('p', { class: 'muted' }, 'Not in the library yet.') : null,
    el('button', { class: 'ghost', type: 'button', onclick: () => onAddFromBible(q) }, icons.plus(), q && ref?.segments ? `Find ${q} in the Bible` : 'Find any verse in the Bible'));
  const n = s.selected.length;
  root.replaceChildren(el('div', { class: 'screen' }, main, el('footer', { class: 'actions' }, el('div', { class: 'helpers hidden' }),
    el('button', { class: 'btn', type: 'button', disabled: !n, onclick: () => onStart(s.selected) }, n ? `Start with ${n} verse${n > 1 ? 's' : ''}` : 'Choose at least one verse'))));
  if (s.focus) { search.focus({ preventScroll: true }); search.setSelectionRange(search.value.length, search.value.length); }
}
