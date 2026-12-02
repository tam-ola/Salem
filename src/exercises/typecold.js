// Type cold: the reference only; type the verse from memory (SPEC.md §5,
// tier 5). Used for the focus graduation check. No cues and no hints.

import { gradeAnswer } from '../grading.js';
import { el } from '../ui/text.js';
import { renderDiff } from '../ui/feedback.js';

export function mount(container, { verse, onReady }) {
  const input = el('textarea', {
    class: 'type-in verse', id: `type-${verse.id}`, rows: '5',
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false',
    'aria-label': `Type ${verse.reference} from memory`,
    oninput: () => onReady(input.value.trim().length > 0),
  });
  container.replaceChildren(
    el('span', { class: 'eyebrow' }, 'Type it from memory'),
    el('h2', { class: 'ref' }, verse.reference),
    input,
    el('p', { class: 'muted small typing-note' }, 'Spelling help is off, so your keyboard will not change thou to though. Punctuation and capitals do not matter.'),
  );
  onReady(false);

  return {
    hints: 0,
    wordCount: verse.word_count,
    giveUp() {
      input.disabled = true;
      return { final: true, correct: false, sheet: { kind: 'info', title: 'Not ready yet', body: 'This one needs a little longer in focus.' } };
    },
    check() {
      input.disabled = true;
      const result = gradeAnswer(verse.text, input.value);
      if (result.correct) {
        return { final: true, correct: true, sheet: { kind: 'ok', title: result.counts.close ? 'Ready, with a spelling slip' : 'Word perfect', body: result.counts.close ? renderDiff(result) : 'Ready to graduate.' } };
      }
      return { final: true, correct: false, sheet: { kind: 'bad', title: 'Not quite yet', body: renderDiff(result) } };
    },
    next: () => false,
  };
}
