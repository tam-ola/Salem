// First-letter cue (SPEC.md §5, tier 4): for verses held three weeks or more.
// Each word shows only its first letter, with punctuation kept; type the
// verse. Words light up as you get them right. Tapping a letter shows its
// word, which counts as a hint.

import { gradeAnswer, normalizeWord, matchWord, isAccepted } from '../grading.js';
import { el, verseText } from '../ui/text.js';
import { renderDiff } from '../ui/feedback.js';

// "Preserve" -> "P", "God:" -> "G:", "(and" -> "(a"
export function cueOf(display) {
  const m = display.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}])[\p{L}\p{N}'’]*(.*)$/u);
  return m ? `${m[1]}${m[2]}${m[3]}` : display;
}

// How many words from the start the typed text has right so far.
export function typedRun(words, typed) {
  const t = typed.trim().split(/\s+/).filter(Boolean).map(normalizeWord);
  let run = 0;
  for (let i = 0; i < words.length && i < t.length; i++) {
    if (!isAccepted(matchWord(normalizeWord(words[i]), t[i]))) break;
    run = i + 1;
  }
  return run;
}

export function mount(container, { verse, onReady }) {
  const words = verse.text.split(' ').filter(Boolean);
  const peeked = new Set();
  let checked = false;

  const cue = el('div', { class: 'cue', role: 'group', 'aria-label': 'First letters of each word' });
  const input = el('textarea', {
    class: 'type-in verse', id: `cue-${verse.id}`, rows: '4', placeholder: 'Type the verse. Each word lights up as you get it.',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': `Type ${verse.reference}`,
  });
  container.replaceChildren(
    el('span', { class: 'eyebrow' }, 'First letters'),
    el('h2', { class: 'ref ref-sm' }, verse.reference),
    cue, input,
    el('p', { class: 'muted small typing-note' }, 'Spelling help is off, so thou stays thou. Tap a letter to see its word.'));

  function drawCue() {
    const run = typedRun(words, input.value);
    cue.replaceChildren(...words.map((w, i) => {
      const show = i < run || peeked.has(i);
      return el('button', {
        type: 'button', class: i < run ? 'done' : peeked.has(i) ? 'peek' : '', disabled: checked || show,
        'aria-label': show ? w : `Word ${i + 1}: tap to see it`,
        onclick: () => { peeked.add(i); drawCue(); },
      }, verseText(show ? w : cueOf(w)));
    }));
    onReady(!checked && input.value.trim().length > 0);
  }
  input.addEventListener('input', drawCue);
  drawCue();

  return {
    get hints() { return peeked.size; },
    wordCount: words.length,
    giveUp() {
      checked = true; input.disabled = true; drawCue();
      return { final: true, correct: false, sheet: { kind: 'info', title: 'Here it is', body: el('div', {}, el('p', { class: 'verse' }, verseText(verse.text)), el('p', {}, 'It will come back later in this session.')) } };
    },
    check() {
      checked = true; input.disabled = true;
      const result = gradeAnswer(verse.text, input.value);
      drawCue();
      if (result.correct) {
        return { final: true, correct: true, sheet: { kind: 'ok', title: peeked.size ? 'You got there' : 'Word perfect', body: peeked.size ? `With ${peeked.size} word${peeked.size > 1 ? 's' : ''} shown.` : 'From first letters alone.' } };
      }
      return { final: true, correct: false, sheet: { kind: 'bad', title: 'Nearly', body: renderDiff(result) } };
    },
    next: () => false,
  };
}
