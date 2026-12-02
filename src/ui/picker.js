// Add a verse from the full Bible (SPEC.md §9, phase 8). Type a reference in
// the loose formats, or browse book -> chapter -> verse; tap a second verse to
// make a passage. The text comes from data/kjv.json, loaded on first use.

import { el, verseText } from './text.js';
import * as icons from './icons.js';
import { SECTIONS } from '../bible.js';
import { parseReference, formatReference } from '../refparse.js';
import { kjvBook, trackFor, findInLibrary } from '../userverses.js';

const TRACK_NOTE = {
  verse: 'Goes into daily practice.',
  passage: 'A passage: practised phrase by phrase.',
  reflection: 'A long read: 7 or more verses or over 120 words. It goes in the library for reading, not daily practice.',
};

export function renderPicker(root, { kjv, library, state: s, onState, onAdd, onOpen, onBack }) {
  const set = (changes) => onState({ ...s, ...changes });
  const book = s.book ? kjvBook(kjv, s.book) : null;

  const input = el('input', {
    type: 'search', id: 'picker-ref', class: 'search', value: s.query ?? '', placeholder: 'Type a reference, e.g. Rom 8:28 or ps 23:1-3',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Reference',
  });
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const q = input.value;
      const r = parseReference(q);
      if (!r) return set({ query: q, focus: true, error: q.trim() && /\d/.test(q) ? 'That does not look like a reference yet.' : null });
      const b = kjvBook(kjv, r.book);
      if (r.chapter < 1 || r.chapter > b.chapters.length) return set({ query: q, focus: true, error: `${r.book} has ${b.chapters.length} chapter${b.chapters.length > 1 ? 's' : ''}.` });
      const count = b.chapters[r.chapter - 1].length;
      if (!r.segments) return set({ query: q, focus: true, error: null, book: r.book, chapter: r.chapter, start: null, end: null });
      const seg = r.segments[0];
      if (seg.end > count) return set({ query: q, focus: true, error: `${r.book} ${r.chapter} has ${count} verses.`, book: r.book, chapter: r.chapter, start: null, end: null });
      set({ query: q, focus: true, error: r.segments.length > 1 ? 'Add one verse or range at a time. Showing the first.' : null, book: r.book, chapter: r.chapter, start: seg.start, end: seg.end });
    }, 200);
  });

  const crumbs = el('div', { class: 'crumbs' },
    el('button', { type: 'button', class: 'crumb', onclick: () => set({ book: null, chapter: null, start: null, end: null }) }, 'Books'),
    book ? el('button', { type: 'button', class: 'crumb', onclick: () => set({ chapter: null, start: null, end: null }) }, s.book) : null,
    s.chapter ? el('span', { class: 'crumb current' }, `Chapter ${s.chapter}`) : null);

  let browse;
  if (!book) {
    browse = el('div', { class: 'stack-sm' }, ...SECTIONS.map((sec) => el('div', {},
      el('span', { class: 'chip-row-label' }, `${sec.name} · ${sec.testament}`),
      el('div', { class: 'grid-books' }, ...sec.books.map((name) => el('button', { type: 'button', class: 'pick', onclick: () => set({ book: name, chapter: kjvBook(kjv, name).chapters.length === 1 ? 1 : null, start: null, end: null }) }, name))))));
  } else if (!s.chapter) {
    browse = el('div', { class: 'grid-nums' }, ...book.chapters.map((_, i) => el('button', { type: 'button', class: 'pick num', onclick: () => set({ chapter: i + 1, start: null, end: null }) }, String(i + 1))));
  } else {
    const verses = book.chapters[s.chapter - 1];
    const inRange = (n) => s.start && n >= s.start && n <= (s.end ?? s.start);
    browse = el('div', {},
      el('p', { class: 'muted small' }, s.start ? 'Tap another verse to make it a passage, or the same verse to start again.' : 'Tap a verse. Tap a second one to choose a passage.'),
      el('div', { class: 'grid-nums' }, ...verses.map((_, i) => {
        const n = i + 1;
        return el('button', {
          type: 'button', class: `pick num ${inRange(n) ? 'on' : ''}`, 'aria-pressed': String(!!inRange(n)),
          onclick: () => {
            if (!s.start || s.end !== s.start || n === s.start) return set({ start: n, end: n, query: '' });
            set({ start: Math.min(s.start, n), end: Math.max(s.start, n), query: '' });
          },
        }, String(n));
      })));
  }

  let preview = null;
  let primary = el('button', { class: 'btn', type: 'button', disabled: true }, 'Choose a verse');
  if (book && s.chapter && s.start) {
    const texts = book.chapters[s.chapter - 1].slice(s.start - 1, s.end);
    const text = texts.join(' ');
    const words = text.split(' ').length;
    const span = s.end - s.start + 1;
    const ref = formatReference(s.book, s.chapter, s.start, s.end);
    const existing = findInLibrary(library, s.book, s.chapter, s.start, s.end);
    preview = el('section', { class: 'card preview' },
      el('span', { class: 'eyebrow' }, 'Preview'),
      el('h2', { class: 'ref ref-sm' }, ref),
      el('p', { class: 'verse' }, ...texts.flatMap((t, i) => [span > 1 ? el('sup', { class: 'vnum' }, String(s.start + i)) : null, verseText(t), ' '])),
      el('p', { class: 'muted small' }, existing ? 'Already in your library.' : `${words} words. ${TRACK_NOTE[trackFor(span, words)]}`));
    primary = existing
      ? el('button', { class: 'btn', type: 'button', onclick: () => onOpen(existing.id) }, 'Open it in the library')
      : el('button', { class: 'btn', type: 'button', onclick: () => onAdd(s.book, s.chapter, s.start, s.end) }, `Add ${ref}`);
  }

  const main = el('main', { class: 'scroll picker' },
    el('div', { class: 'row2' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back to the library', onclick: onBack }, icons.back()), el('h1', { class: 'display' }, 'Add a verse'), el('span', { class: 'spacer' })),
    el('label', { class: 'search-wrap' }, icons.search(), input),
    s.error ? el('p', { class: 'warning' }, s.error) : null,
    preview, crumbs, browse);
  root.replaceChildren(el('div', { class: 'screen' }, main, el('footer', { class: 'actions' }, el('div', { class: 'helpers hidden' }), primary)));
  if (s.focus) { input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length); }
}

export function renderPickerLoading(root, { error, onBack, onRetry }) {
  root.replaceChildren(el('div', { class: 'screen' },
    el('main', { class: 'scroll picker' },
      el('div', { class: 'row2' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: onBack }, icons.back()), el('h1', { class: 'display' }, 'Add a verse'), el('span', { class: 'spacer' })),
      error ? el('p', { class: 'warning' }, `The Bible text could not load: ${error}`) : el('p', { class: 'muted' }, 'Opening the Bible. The first time takes a moment.')),
    el('footer', { class: 'actions' }, el('div', { class: 'helpers hidden' }), error ? el('button', { class: 'btn', type: 'button', onclick: onRetry }, 'Try again') : el('button', { class: 'btn', type: 'button', disabled: true }, 'Loading…'))));
}
