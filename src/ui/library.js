// Library: every verse, grouped by book in Bible order, with search, four
// rows of filters, and a select mode for choosing verses to focus on
// (SPEC.md §9).

import { el, verseText } from './text.js';
import * as icons from './icons.js';
import { tabbar } from './tabbar.js';
import { flowerSvg, flowerTheme } from './garden.js';
import { parseReference, parseBook, referenceMatches } from '../refparse.js';
import { normalizeText } from '../grading.js';
import { bookIndex } from '../bible.js';

export const STATUS = { new: 'Not started', rooted: 'Rooted', growing: 'Growing', held: 'Held', known: 'Known', past: 'Past verses', archived: 'Archived' };
const TRACKS = [['verse', 'Verses'], ['passage', 'Passages'], ['reflection', 'Long reads']];
const COLLECTIONS = [['personal', 'Your verses'], ['public', 'Common verses']];
const SORTS = [['bible', 'Bible order'], ['mastery', 'Mastery'], ['length', 'Length'], ['recent', 'Recently added']];
const MASTERY = { held: 0, known: 1, growing: 2, rooted: 3, past: 4, new: 5, archived: 6 };

export const emptyFilters = () => ({ query: '', track: null, collection: null, status: null, theme: null, occasion: null, sort: 'bible', selecting: false, selected: new Set() });

function matches(e, f, ref, words) {
  const v = e.verse;
  if (f.track && v.track !== f.track) return false;
  if (f.collection && v.collection !== f.collection) return false;
  if (f.status ? e.status !== f.status : e.status === 'archived') return false;
  if (f.theme && !e.themes.includes(f.theme)) return false;
  if (f.occasion && !e.occasions.includes(f.occasion)) return false;
  if (ref) return referenceMatches(ref, v);
  if (words.length) {
    const hay = `${normalizeText(v.reference)} ${e.norm}`;
    return words.every((w) => hay.includes(w));
  }
  return true;
}

function sortEntries(list, sort) {
  const bible = (a, b) => bookIndex(a.verse.book) - bookIndex(b.verse.book) || a.verse.chapter - b.verse.chapter || a.verse.verse_start - b.verse.verse_start;
  if (sort === 'mastery') return list.sort((a, b) => MASTERY[a.status] - MASTERY[b.status] || bible(a, b));
  if (sort === 'length') return list.sort((a, b) => a.verse.word_count - b.verse.word_count || bible(a, b));
  if (sort === 'recent') return list.sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0) || bible(a, b));
  return list.sort(bible);
}

const opening = (text, n = 9) => {
  const w = text.split(' ');
  return w.length > n ? `${w.slice(0, n).join(' ')}…` : text;
};

export function statusIcon(e, size = 30) {
  const theme = flowerTheme(e.themes);
  const width = Math.round(size * 0.72);
  if (e.status === 'known') return flowerSvg(theme, 3, width, { sway: false, known: true });
  return flowerSvg(theme, e.status === 'archived' ? 0 : e.stage, width, { sway: false });
}

export function renderLibrary(root, { entries, themes, occasions, filters: f, focusCount, onChange, onOpen, onAdd, onFocusSelected, onFocusSubject, go }) {
  const ref = parseReference(f.query) ?? bookOnly(f.query);
  const words = ref ? [] : normalizeText(f.query).split(' ').filter(Boolean);
  const shown = sortEntries(entries.filter((e) => matches(e, f, ref, words)), f.sort);
  const set = (changes) => onChange({ ...f, focusSearch: false, ...changes });

  const search = el('input', {
    type: 'search', id: 'library-search', class: 'search', value: f.query, placeholder: 'Search: jn 3:16, Rom 8, or words',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Search the library',
  });
  let timer = null;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => set({ query: search.value, focusSearch: true }), 150); });

  const chipRow = (label, options, value, key) => el('div', { class: 'chip-row', role: 'group', 'aria-label': label },
    el('span', { class: 'chip-row-label' }, label),
    ...options.map(([v, text]) => el('button', {
      type: 'button', class: `filter ${value === v ? 'on' : ''}`, 'aria-pressed': String(value === v),
      onclick: () => set({ [key]: value === v ? null : v }),
    }, text)));

  const filtersEl = el('details', { class: 'filters', open: f.track || f.collection || f.status || f.theme || f.occasion ? true : null },
    el('summary', {}, 'Filters', activeCount(f) ? el('span', { class: 'count' }, String(activeCount(f))) : null),
    chipRow('Collection', COLLECTIONS, f.collection, 'collection'),
    chipRow('Type', TRACKS, f.track, 'track'),
    chipRow('Progress', Object.entries(STATUS), f.status, 'status'),
    chipRow('Theme', themes.map((t) => [t, t]), f.theme, 'theme'),
    occasions.length ? chipRow('Occasion', occasions.map((o) => [o, o.replace(/-/g, ' ')]), f.occasion, 'occasion') : null,
    el('label', { class: 'sort' }, 'Sort by ', el('select', { id: 'library-sort', onchange: (e) => set({ sort: e.target.value }) },
      ...SORTS.map(([v, text]) => el('option', { value: v, selected: f.sort === v }, text)))));

  const subject = f.theme ?? f.occasion;
  const tools = el('div', { class: 'row2 tools' },
    el('span', { class: 'muted small' }, `${shown.length} ${shown.length === 1 ? 'entry' : 'entries'}`),
    el('div', { class: 'tool-buttons' },
      subject ? el('button', { class: 'ghost small-btn', type: 'button', onclick: () => onFocusSubject(f.theme ? 'theme' : 'occasion', subject) }, icons.target(), `Focus on ${subject.replace(/-/g, ' ')}`) : null,
      el('button', { class: `ghost small-btn ${f.selecting ? 'on' : ''}`, type: 'button', onclick: () => set({ selecting: !f.selecting, selected: new Set() }) }, f.selecting ? 'Cancel' : 'Select')));

  const list = el('div', { class: 'lib-list' });
  const row = (e) => {
    const selected = f.selected.has(e.verse.id);
    return el('button', {
      type: 'button', class: `lib-row ${selected ? 'selected' : ''}`, 'aria-pressed': f.selecting ? String(selected) : null,
      onclick: () => {
        if (!f.selecting) return onOpen(e.verse.id);
        const next = new Set(f.selected);
        if (selected) next.delete(e.verse.id); else next.add(e.verse.id);
        set({ selected: next });
      },
    },
    f.selecting ? el('span', { class: `tick ${selected ? 'on' : ''}`, 'aria-hidden': 'true' }, selected ? icons.check(16) : null) : statusIcon(e),
    el('span', { class: 'lib-main' },
      el('span', { class: 'lib-ref' }, e.verse.reference, e.focus ? el('span', { class: 'badge' }, 'focus') : null, e.verse.user_added ? el('span', { class: 'badge soft' }, 'added') : null),
      el('span', { class: 'lib-open' }, verseText(opening(e.verse.text)))),
    el('span', { class: 'lib-len muted' }, e.verse.track === 'reflection' ? 'long read' : `${e.verse.word_count} words`));
  };

  if (!shown.length) {
    list.append(el('p', { class: 'muted empty' }, ref ? `${f.query.trim()} is not in your library yet.` : 'Nothing matches. Try fewer filters.'));
    if (ref) list.append(el('button', { class: 'ghost', type: 'button', onclick: () => onAdd(f.query) }, icons.plus(), `Add ${f.query.trim()}`));
  } else if (f.sort === 'bible') {
    let book = null;
    let group = null;
    for (const e of shown) {
      if (e.verse.book !== book) {
        book = e.verse.book;
        group = el('section', { class: 'book-group' }, el('h2', { class: 'book-head' }, book));
        list.append(group);
      }
      group.append(row(e));
    }
  } else {
    for (const e of shown) list.append(row(e));
  }

  const header = el('div', { class: 'row2' }, el('h1', { class: 'display' }, 'Library'),
    el('button', { class: 'ghost small-btn', type: 'button', onclick: () => onAdd('') }, icons.plus(), 'Add a verse'));
  const main = el('main', { class: 'scroll library' }, header,
    el('label', { class: 'search-wrap' }, icons.search(), search), filtersEl, tools,
    focusCount ? el('p', { class: 'muted small' }, `You are focusing on ${focusCount} verse${focusCount > 1 ? 's' : ''}. Focused verses are marked.`) : null,
    list);

  const footer = f.selecting
    ? el('footer', { class: 'actions with-tabs' }, el('div', { class: 'helpers hidden' }),
      el('button', { class: 'btn', type: 'button', disabled: !f.selected.size, onclick: () => onFocusSelected([...f.selected]) },
        f.selected.size ? `Focus on ${f.selected.size} verse${f.selected.size > 1 ? 's' : ''}` : 'Tap verses to choose them'))
    : null;
  root.replaceChildren(el('div', { class: 'screen has-tabs' }, main, footer, tabbar('library', go)));
  if (f.focusSearch) { search.focus({ preventScroll: true }); search.setSelectionRange(search.value.length, search.value.length); }
}

// A book name on its own ("Psalms", "1 cor") lists the whole book. Needs at
// least three letters, so short words like "is" or "he" still search the text.
function bookOnly(q) {
  const t = q.trim();
  if (t.replace(/[^a-z]/gi, '').length < 3) return null;
  const book = parseBook(t);
  return book ? { book, chapter: null, segments: null } : null;
}

function activeCount(f) {
  return ['track', 'collection', 'status', 'theme', 'occasion'].filter((k) => f[k]).length;
}
