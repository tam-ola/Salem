// Verse detail: the text, the gloss, where it is found, how each skill is
// doing, a private note, editable tags, and the actions: focus, "I know this
// verse", archive (SPEC.md §9). Archive, never delete.

import { el, verseText } from './text.js';
import * as icons from './icons.js';
import { tabbar } from './tabbar.js';
import { bibleStrip } from '../exercises/meet.js';
import { STAGES } from '../progress.js';
import { DAY, startOfDay } from '../scheduler.js';
import { STATUS, statusIcon } from './library.js';

const SKILL_NAMES = { ref2text: 'The words', book: 'Which book', text2ref: 'The reference' };

function whenNext(card, now) {
  if (!card || card.state === 'new') return 'not started';
  if (card.retired) return 'learned';
  const days = Math.round((startOfDay(card.due) - startOfDay(now)) / DAY);
  if (days <= 0) return 'practise today';
  return days === 1 ? 'next practice tomorrow' : `next practice in ${days} days`;
}

export function renderVerseDetail(root, props) {
  const { entry: e, cards, allThemes, allOccasions, now, onBack, onToggle, onNote, onTags, onRead, go } = props;
  const v = e.verse;
  const m = e.meta ?? {};

  const skills = el('div', { class: 'skills' }, ...['ref2text', 'book', 'text2ref'].map((skill) => {
    const c = cards[skill];
    return el('div', { class: 'skill' }, el('span', {}, SKILL_NAMES[skill]), el('span', { class: 'muted' }, whenNext(c, now)));
  }));

  const note = el('textarea', { id: `note-${v.id}`, class: 'note-field', rows: '3', placeholder: 'Only you can see this note.' }, m.note ?? '');
  let noteTimer = null;
  note.addEventListener('input', () => { clearTimeout(noteTimer); noteTimer = setTimeout(() => onNote(note.value), 400); });

  let editing = false;
  const tagsBox = el('div', { class: 'stack-sm' });
  const drawTags = () => {
    const tags = e.themes;
    const occ = e.occasions;
    if (!editing) {
      tagsBox.replaceChildren(
        el('div', { class: 'tag-list' }, ...(tags.length ? tags.map((t) => el('span', { class: 'tag' }, t)) : [el('span', { class: 'muted small' }, 'No themes')]),
          ...occ.map((o) => el('span', { class: 'tag soft' }, o.replace(/-/g, ' ')))),
        el('button', { class: 'ghost small-btn', type: 'button', onclick: () => { editing = true; drawTags(); } }, 'Edit tags'));
      return;
    }
    const toggle = (list, value, key) => el('button', {
      type: 'button', class: `filter ${list.includes(value) ? 'on' : ''}`, 'aria-pressed': String(list.includes(value)),
      onclick: () => { const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value]; onTags(key, next); },
    }, value.replace(/-/g, ' '));
    tagsBox.replaceChildren(
      el('span', { class: 'chip-row-label' }, 'Themes'), el('div', { class: 'tag-list' }, ...allThemes.map((t) => toggle(tags, t, 'themesOverride'))),
      el('span', { class: 'chip-row-label' }, 'Occasions'), el('div', { class: 'tag-list' }, ...allOccasions.map((o) => toggle(occ, o, 'occasionsOverride'))),
      el('button', { class: 'ghost small-btn', type: 'button', onclick: () => { editing = false; drawTags(); } }, 'Done editing'));
  };
  drawTags();
  if (props.editingTags) { editing = true; drawTags(); }

  const action = (label, on, key, extra) => el('button', { class: `action-row ${on ? 'on' : ''}`, type: 'button', 'aria-pressed': String(!!on), onclick: () => onToggle(key, !on) },
    el('span', {}, el('b', {}, label), el('span', { class: 'muted small' }, extra)), el('span', { class: `switch ${on ? 'on' : ''}`, 'aria-hidden': 'true' }));

  const drillable = v.track !== 'reflection';
  const main = el('main', { class: 'scroll detail' },
    el('div', { class: 'row2' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back to the library', onclick: onBack }, icons.back()),
      el('span', { class: 'status-pill' }, statusIcon(e, 22), STATUS[e.status])),
    el('h1', { class: 'ref' }, v.reference),
    bibleStrip(v.book),
    el('p', { class: 'verse' }, verseText(v.text)),
    v.gloss ? el('p', { class: 'gloss' }, el('b', {}, 'In plain words: '), v.gloss) : null,
    v.track === 'reflection' ? el('div', { class: 'stack-sm' },
      el('p', { class: 'muted small' }, `A long read: ${v.verse_span} verses, ${v.word_count} words. Long reads are for reading, outside daily practice.`),
      el('button', { class: 'ghost', type: 'button', onclick: onRead }, 'Read it, or learn it by heart')) : null,
    v.subverse ? el('p', { class: 'muted small' }, `You marked part ${v.subverse} of this verse. Practice uses the whole verse for now.`) : null,
    drillable ? el('section', { class: 'card' }, el('span', { class: 'eyebrow' }, 'Progress'), skills) : null,
    el('section', { class: 'card' }, el('span', { class: 'eyebrow' }, 'Tags'), tagsBox),
    el('section', { class: 'card' }, el('label', { class: 'eyebrow', for: `note-${v.id}` }, 'Private note'), note),
    el('section', { class: 'card actions-card' },
      drillable ? action('Focus on this verse', m.focus, 'focus', 'It gets most of each session until you graduate it.') : null,
      drillable ? action('I already know this verse', m.known, 'known', m.known ? 'Out of practice. Switch off to learn it again.' : 'Takes it out of practice. A new verse takes its place.') : null,
      drillable && e.card ? action('Past verse', m.shelved, 'shelved', m.shelved ? 'Out of daily practice; included in Test me. Switch off to practise it again.' : 'Set it aside from daily practice. It stays in Test me.') : null,
      action('Archive', m.archived, 'archived', m.archived ? 'Hidden from practice and the library list. History kept.' : 'Hide it. Its history is kept if you bring it back.')),
    el('p', { class: 'muted small' }, `${v.collection === 'personal' ? (v.user_added ? 'Added by you' : 'From your own lists') : 'From the common memory-verse lists'} · ${v.word_count} words${e.stage != null && e.status !== 'known' ? ` · ${STAGES[e.stage]}` : ''}`));
  root.replaceChildren(el('div', { class: 'screen has-tabs' }, main, tabbar('library', go)));
}
