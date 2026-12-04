// Match up: three or four verses you have met, and their references, shuffled.
// Tap a verse, then its reference. Practice for the address, which is the
// skill most people find hardest. Not scored for the schedule.

import { el, verseText } from '../ui/text.js';
import { seededRandom, shuffle } from '../scheduler.js';
import { leafBurst } from '../ui/garden.js';

const opening = (text, n = 8) => {
  const w = text.split(' ');
  return w.length > n ? `${w.slice(0, n).join(' ')}…` : text;
};

export function mount(container, { verses, seed, onReady }) {
  const rand = seededRandom(`match:${seed}`);
  const left = shuffle(verses, rand);
  const right = shuffle(verses, rand);
  const matched = new Set();
  let pick = null; // { side, id }
  let misses = 0;

  const cols = el('div', { class: 'match' });
  container.replaceChildren(
    el('span', { class: 'eyebrow' }, 'Match up'),
    el('h2', { class: 'display sm' }, 'Which verse lives where?'),
    el('p', { class: 'muted small' }, 'Tap a verse, then its reference.'),
    cols);

  function tap(side, id, node) {
    if (matched.has(id)) return;
    if (!pick || pick.side === side) { pick = { side, id }; draw(); return; }
    if (pick.id === id) {
      matched.add(id);
      pick = null;
      draw();
      leafBurst(cols.querySelector(`[data-side="${side}"][data-id="${id}"]`));
    } else {
      misses++;
      const other = cols.querySelector(`[data-side="${pick.side}"][data-id="${pick.id}"]`);
      for (const n of [node, other]) n?.classList.add('shake');
      pick = null;
      setTimeout(draw, 450);
    }
  }

  function draw() {
    const item = (side, v) => {
      const state = matched.has(v.id) ? 'matched' : pick?.side === side && pick.id === v.id ? 'sel' : '';
      const node = el('button', {
        type: 'button', class: `match-item ${side} ${state}`, 'data-side': side, 'data-id': v.id, disabled: matched.has(v.id),
        'aria-pressed': String(state === 'sel'),
        onclick: () => tap(side, v.id, node),
      }, side === 'verse' ? verseText(opening(v.text)) : v.reference);
      return node;
    };
    cols.replaceChildren(
      el('div', { class: 'match-col' }, ...left.map((v) => item('verse', v))),
      el('div', { class: 'match-col addrs' }, ...right.map((v) => item('addr', v))));
    onReady(matched.size === verses.length);
  }
  draw();

  return {
    hints: 0,
    check() {
      return { final: true, correct: misses === 0, sheet: { kind: 'ok', title: misses ? 'All matched' : 'All matched, first try', body: misses ? `${misses} mix-up${misses > 1 ? 's' : ''} on the way. Those are the ones to watch.` : 'Every verse in its place.' } };
    },
    next: () => false,
  };
}
