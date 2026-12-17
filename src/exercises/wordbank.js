// Word bank: assemble the verse from word chips (SPEC.md §5, tier 1).
// Fixing one word never means undoing the rest:
//   - drag any word, in the answer or from the bank, to where it belongs
//   - tap a placed word to lift it out; it leaves a gap, and the next word
//     you pick fills that gap
// Verses over 25 words are worked chunk by chunk. A hint is brought in by the
// sparrow; "I don't know it yet" shows the verse.

import { tokenize, bareWord, normalizeWord, gradeAnswer } from '../grading.js';
import { seededRandom, shuffle } from '../scheduler.js';
import { pickDecoys, decoyCount } from './decoys.js';
import { el, verseText } from '../ui/text.js';
import { renderDiff } from '../ui/feedback.js';
import { deliver } from '../ui/garden.js';

export const CHUNK_ABOVE_WORDS = 25;
const DRAG_START = 7; // px of movement before a press becomes a drag

// Pure: the segments and chips for one presentation of a verse.
// `upto`: for a passage being learned cumulatively, build only its first
// upto+1 phrases, one phrase at a time.
export function buildWordBank(verse, library, seed, upto = null) {
  const rand = seededRandom(`wordbank:${seed}`);
  const texts = upto != null ? verse.chunks.slice(0, upto + 1)
    : verse.word_count > CHUNK_ABOVE_WORDS && verse.chunks.length > 1 ? verse.chunks : [verse.text];
  return texts.map((text) => {
    const tokens = tokenize(text);
    const words = tokens.map((t) => ({ label: bareWord(t.display), decoy: false }));
    const decoys = pickDecoys(verse, library, tokens.map((t) => t.norm), decoyCount(tokens.length), rand)
      .map((label) => ({ label, decoy: true }));
    let chips = shuffle([...words, ...decoys], rand);
    if (chips.length > 2 && chips.slice(0, words.length).every((c, i) => !c.decoy && c.label === words[i].label)) {
      chips = [...chips.slice(1), chips[0]];
    }
    return { text, wordCount: tokens.length, answer: tokens.map((t) => t.norm), labels: words.map((w) => w.label), chips: chips.map((c, i) => ({ ...c, key: i })) };
  });
}

// Pure helpers for the answer line: an array of chip keys, with null for a gap.
export function fillAt(slots, key, gap) {
  const out = slots.slice();
  if (gap != null && out[gap] == null) out[gap] = key;
  else out.push(key);
  return out;
}
export function moveTo(slots, key, target) {
  // target: { kind: 'gap', index } | { kind: 'insert', index }
  const from = slots.indexOf(key);
  const out = slots.slice();
  if (target.kind === 'gap') {
    if (from !== -1) out[from] = null;
    out[target.index] = key;
    return trim(out);
  }
  let index = target.index;
  if (from !== -1) { out.splice(from, 1); if (from < index) index--; }
  out.splice(index, 0, key);
  return trim(out);
}
export const trim = (slots, keep = null) => {
  const out = slots.slice();
  while (out.length && out.at(-1) == null && keep !== out.length - 1) out.pop();
  return out;
};

export function mount(container, { verse, library, seed, upto = null, onReady }) {
  const segments = buildWordBank(verse, library, seed, upto);
  let index = 0;
  let slots = [];
  let gap = null; // index of the selected gap
  let hinted = new Set(); // chip keys the sparrow brought
  let checked = false;
  let marks = null;
  let allCorrect = true;
  let hints = 0;
  let busy = false;

  const count = el('span', { class: 'muted small' });
  const status = el('span', { class: 'eyebrow' });
  const answerLine = el('div', { class: 'answer verse', 'aria-live': 'polite' });
  const help = el('p', { class: 'muted small build-help' });
  const bank = el('div', { class: 'bank' });
  container.replaceChildren(el('div', { class: 'row2' }, status, count), el('h2', { class: 'ref ref-sm' }, verse.reference), answerLine, help, bank);

  const seg = () => segments[index];
  const wordOf = (key) => normalizeWord(seg().chips[key].label);
  const ready = () => slots.length === seg().wordCount && !slots.includes(null);

  function draw(settleKey = null) {
    const s = seg();
    const total = upto != null ? verse.chunks.length : segments.length;
    status.textContent = upto != null && total > 1
      ? (index === upto ? `New phrase · ${upto + 1} of ${total}` : `Phrase ${index + 1} of ${total}`)
      : segments.length > 1 ? `Build the verse · part ${index + 1} of ${segments.length}` : 'Build the verse';
    count.textContent = `${slots.filter((k) => k != null).length}/${s.wordCount} words`;
    answerLine.replaceChildren(...(slots.length || gap != null
      ? slots.map((key, i) => {
          if (key == null) {
            return el('button', { class: `gap ${gap === i ? 'sel' : ''}`, type: 'button', 'data-slot': i, disabled: checked, 'aria-label': `Empty space ${i + 1}${gap === i ? ', selected' : ''}`,
              onclick: () => { if (busy) return; gap = gap === i ? null : i; if (gap == null) slots = trim(slots.filter((_, j) => j !== i)); draw(); } });
          }
          const mark = marks ? (marks[i] ? 'good' : 'bad') : hinted.has(key) ? 'hinted' : '';
          return el('button', {
            class: `chip p${key % 4} ${mark} ${key === settleKey ? 'in' : ''}`, type: 'button', 'data-slot': i, 'data-key': key, disabled: checked,
            'aria-label': `${s.chips[key].label}, word ${i + 1}. Tap to lift it out, or drag it.`,
            onclick: (e) => { if (suppress(e) || busy) return; slots[i] = null; gap = i; draw(); },
          }, verseText(s.chips[key].label));
        })
      : [el('span', { class: 'placeholder' }, 'Tap the words in order, or drag them into place')]));
    help.textContent = gap != null ? 'Pick the word for the gap, or tap the gap again to close it.' : 'Drag a word to move it. Tap a placed word to lift it out.';
    const used = new Set(slots);
    bank.replaceChildren(...s.chips.map((c) => el('button', {
      class: `chip p${c.key % 4} ${used.has(c.key) ? 'used' : ''}`, type: 'button', 'data-key': c.key, disabled: checked || used.has(c.key),
      onclick: (e) => { if (suppress(e) || busy) return; slots = trim(fillAt(slots, c.key, gap)); gap = null; draw(c.key); },
    }, verseText(c.label))));
    onReady(!checked && !busy && ready());
  }

  // ------------------------------------------------------------ dragging
  let drag = null;
  let suppressUntil = 0;
  const suppress = (e) => { if (Date.now() < suppressUntil) { e.preventDefault(); return true; } return false; };

  function dropTarget(x, y) {
    const box = answerLine.getBoundingClientRect();
    if (x < box.left - 16 || x > box.right + 16 || y < box.top - 16 || y > box.bottom + 16) return null;
    const kids = [...answerLine.querySelectorAll('[data-slot]')];
    for (const k of kids) {
      const r = k.getBoundingClientRect();
      if (k.classList.contains('gap') && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { kind: 'gap', index: Number(k.dataset.slot) };
    }
    for (let i = 0; i < kids.length; i++) {
      const r = kids[i].getBoundingClientRect();
      if (y < r.top - 4) return { kind: 'insert', index: i };
      if (y <= r.bottom + 4 && x < r.left + r.width / 2) return { kind: 'insert', index: i };
    }
    return { kind: 'insert', index: kids.length };
  }

  container.addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('.chip[data-key]');
    if (!chip || chip.disabled || checked || busy || e.button > 0) return;
    const r = chip.getBoundingClientRect();
    drag = { chip, key: Number(chip.dataset.key), x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false, id: e.pointerId };
  });
  container.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_START) return;
      drag.on = true;
      try { drag.chip.setPointerCapture(e.pointerId); } catch { /* fine */ }
      drag.ghost = drag.chip.cloneNode(true);
      drag.ghost.classList.add('ghostchip');
      drag.ghost.removeAttribute('data-key');
      document.body.append(drag.ghost);
      drag.chip.classList.add('lifted');
      drag.caret = el('span', { class: 'caret', 'aria-hidden': 'true' });
    }
    e.preventDefault();
    drag.ghost.style.left = `${e.clientX - drag.dx}px`;
    drag.ghost.style.top = `${e.clientY - drag.dy}px`;
    drag.target = dropTarget(e.clientX, e.clientY);
    drag.caret.remove();
    if (drag.target?.kind === 'insert') {
      const kids = [...answerLine.querySelectorAll('[data-slot]')];
      if (kids[drag.target.index]) answerLine.insertBefore(drag.caret, kids[drag.target.index]);
      else answerLine.append(drag.caret);
    }
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) return; // a tap: the click handler deals with it
    suppressUntil = Date.now() + 350;
    d.ghost.remove();
    d.caret.remove();
    if (d.target && e.type === 'pointerup') { slots = moveTo(slots, d.key, d.target); gap = null; }
    draw(d.key);
  };
  container.addEventListener('pointerup', endDrag);
  container.addEventListener('pointercancel', endDrag);

  draw();

  const fullVerse = () => el('p', { class: 'verse' }, verseText(verse.text));

  return {
    get hints() { return hints; },
    get wordCount() { return segments.reduce((n, s) => n + s.wordCount, 0); },
    async hint() {
      if (checked || busy) return;
      const s = seg();
      let i = slots.findIndex((key, j) => key == null || wordOf(key) !== s.answer[j]);
      if (i === -1) i = slots.length;
      if (i >= s.wordCount) return;
      const wrongHere = slots[i];
      const free = s.chips.filter((c) => !c.decoy && (!slots.includes(c.key) || c.key === wrongHere) && wordOf(c.key) === s.answer[i]);
      const chip = free.find((c) => c.label === s.labels[i]) ?? free[0]
        ?? s.chips.find((c) => !c.decoy && wordOf(c.key) === s.answer[i]); // taken by a later wrong position
      busy = true;
      onReady(false);
      const target = answerLine.querySelector(`[data-slot="${i}"]`) ?? answerLine;
      await deliver(target, verseText(chip.label));
      const out = slots.slice();
      const elsewhere = out.indexOf(chip.key);
      if (elsewhere !== -1) out[elsewhere] = null;
      while (out.length < i) out.push(null);
      out[i] = chip.key;
      slots = trim(out);
      gap = null;
      hinted.add(chip.key);
      hints++;
      busy = false;
      draw(chip.key);
    },
    giveUp() {
      checked = true;
      allCorrect = false;
      index = segments.length - 1;
      bank.replaceChildren();
      help.textContent = '';
      return { final: true, correct: false, sheet: { kind: 'info', title: 'Here it is', body: el('div', {}, fullVerse(), el('p', {}, 'Read it through once. It will come back later in this session.')) } };
    },
    check() {
      const s = seg();
      const result = gradeAnswer(s.text, slots.map((k) => s.chips[k].label).join(' '));
      marks = slots.map((key, i) => wordOf(key) === s.answer[i]);
      checked = true;
      allCorrect = allCorrect && result.correct;
      draw();
      help.textContent = '';
      const final = index === segments.length - 1;
      if (result.correct) {
        const title = hints ? 'You got there' : 'Word perfect';
        const body = hints ? `With ${hints} hint${hints > 1 ? 's' : ''} from the sparrow.` : final ? 'No hints needed.' : 'On to the next part.';
        return { final, correct: allCorrect, sheet: { kind: 'ok', title, body } };
      }
      return { final, correct: allCorrect, sheet: { kind: 'bad', title: 'Nearly', body: renderDiff(result) } };
    },
    next() {
      if (index >= segments.length - 1) return false;
      index++; slots = []; gap = null; hinted = new Set(); checked = false; marks = null;
      draw();
      return true;
    },
  };
}
