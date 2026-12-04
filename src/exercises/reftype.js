// Type the reference (SPEC.md §5, tier 6, typed): shown the verse, type where
// it is found. For reference cards past their first week, after multiple
// choice has done its job. Accepts the loose formats ("ps 34 8", "Psalm 34.8").

import { parseReference, formatReference } from '../refparse.js';
import { el, verseText } from '../ui/text.js';
import { locate } from '../bible.js';

// 'exact' | 'verse' (right chapter) | 'chapter' (right book) | 'wrong' | 'unreadable'
export function judgeReference(verse, typed) {
  const r = parseReference(typed);
  if (!r) return 'unreadable';
  if (r.book !== verse.book) return 'wrong';
  if (r.chapter !== verse.chapter) return 'chapter';
  const seg = r.segments?.[0];
  if (seg && seg.start === verse.verse_start && seg.end === verse.verse_end) return 'exact';
  return 'verse';
}

export function mount(container, { verse, onReady }) {
  let hints = 0;
  let checked = false;
  const name = verse.reference.replace(/\s\d[\w:,-]*$/, '');
  const input = el('input', {
    type: 'text', class: 'ref-in', id: `ref-${verse.id}`, placeholder: 'e.g. Psalm 34:8', inputmode: 'text',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Type the reference',
  });
  const understood = el('p', { class: 'muted small understood' });
  const clue = el('p', { class: 'clue' });
  container.replaceChildren(
    el('span', { class: 'eyebrow' }, 'Where is it found?'),
    el('p', { class: 'verse' }, verseText(verse.text)),
    el('label', { class: 'prompt', for: `ref-${verse.id}` }, 'Type the reference'),
    input, understood, clue);

  const update = () => {
    const r = parseReference(input.value);
    understood.textContent = !input.value.trim() ? '' : r?.segments ? `Reads as ${formatReference(r.book, r.chapter, r.segments[0].start, r.segments[0].end)}` : 'Keep going: book, chapter and verse.';
    onReady(!checked && !!r?.segments);
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  update();

  const loc = locate(verse.book);
  return {
    get hints() { return hints; },
    wordCount: 2,
    hint() {
      if (checked || hints >= 2) return;
      hints++;
      clue.textContent = hints === 1 ? `It is in ${verse.book}, in ${loc.section.name.toLowerCase()}.` : `${name} ${verse.chapter}, which verse?`;
    },
    giveUp() {
      checked = true; input.disabled = true;
      return { final: true, correct: false, sheet: { kind: 'info', title: verse.reference, body: `${loc.section.testament}, ${loc.section.name.toLowerCase()}, book ${loc.bookNumber} of 66. It will come back later in this session.` } };
    },
    check() {
      checked = true; input.disabled = true;
      const j = judgeReference(verse, input.value);
      if (j === 'exact') return { final: true, correct: true, sheet: { kind: 'ok', title: verse.reference, body: hints ? 'With a clue.' : 'Words and address together.' } };
      const body = j === 'verse' ? `Right chapter. It is ${verse.reference}.`
        : j === 'chapter' ? `Right book. It is ${verse.reference}.`
          : `It is ${verse.reference}: ${loc.section.testament}, ${loc.section.name.toLowerCase()}.`;
      return { final: true, correct: false, sheet: { kind: 'bad', title: j === 'verse' || j === 'chapter' ? 'Close' : 'Not quite', body } };
    },
    next: () => false,
  };
}
