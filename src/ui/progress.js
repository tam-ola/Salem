// Progress: the counts that matter, a calendar of days practised, how far
// through each book, and theme badges (SPEC.md §10). Nothing here counts
// overdue items or frames a missed day as failure.

import { el } from './text.js';
import * as icons from './icons.js';
import { tabbar } from './tabbar.js';
import { flowerSvg, FLOWERS } from './garden.js';
import { dayKey, DAY } from '../scheduler.js';

const WEEKS = 18;

function heatmap(dayItems, now) {
  const end = new Date(now); end.setHours(0, 0, 0, 0);
  // Start on a Sunday so each column is one week.
  const start = new Date(end); start.setDate(start.getDate() - (WEEKS - 1) * 7);
  start.setDate(start.getDate() - start.getDay());
  const grid = el('div', { class: 'heat', role: 'img' });
  let practised = 0;
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const k = dayKey(d.getTime());
    const n = dayItems.get(k) ?? 0;
    if (n) practised++;
    const level = n === 0 ? 0 : n < 6 ? 1 : n < 12 ? 2 : 3;
    grid.append(el('i', { class: `h${level}`, title: `${d.toLocaleDateString()}: ${n ? `${n} answered` : 'no session'}` }));
  }
  grid.setAttribute('aria-label', `${practised} days practised in the last ${WEEKS} weeks`);
  return { grid, practised };
}

function longestRun(days) {
  const sorted = [...new Set(days)].sort();
  let best = 0; let run = 0; let prev = null;
  for (const k of sorted) {
    const t = new Date(k.replace(/-/g, '/')).getTime();
    run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export function renderProgress(root, { longReads, counts, streak, sessions, books, themes, now, onBook, onTheme, go }) {
  const dayItems = new Map();
  for (const s of sessions) dayItems.set(s.date, (dayItems.get(s.date) ?? 0) + (s.items ?? 0));
  const { grid, practised } = heatmap(dayItems, now);
  const points = sessions.reduce((n, s) => n + (s.xp ?? 0), 0);
  const stat = (value, label) => el('div', {}, el('b', {}, String(value)), el('span', {}, label));

  const bookRows = books.map((b) => {
    const pct = (n) => `${(n / b.total) * 100}%`;
    return el('button', { type: 'button', class: 'book-row', onclick: () => onBook(b.book) },
      el('span', { class: 'book-name' }, b.book),
      el('span', { class: 'book-bar', role: 'img', 'aria-label': `${b.done} of ${b.total} held or known, ${b.started} in progress` },
        el('i', { class: 'done', style: `width:${pct(b.done)}` }), el('i', { class: 'started', style: `width:${pct(b.started)}` })),
      el('span', { class: 'muted small num' }, `${b.done}/${b.total}`));
  });

  const badges = themes.map((t) => {
    const complete = t.total > 0 && t.done === t.total;
    return el('button', { type: 'button', class: `badge-card ${complete ? 'complete' : ''}`, onclick: () => onTheme(t.theme), 'aria-label': `${t.theme}: ${t.done} of ${t.total}${complete ? ', complete' : ''}` },
      (() => { const f = flowerSvg(t.theme, 3, 30, { sway: complete }); if (!complete) f.classList.add('locked'); return f; })(), el('b', {}, t.theme), el('span', { class: 'muted small flower-name' }, FLOWERS[t.theme]?.name ?? ''),
      el('span', { class: 'muted small' }, complete ? 'Complete' : `${t.done} of ${t.total}`),
      el('span', { class: 'mini-bar' }, el('i', { style: `width:${t.total ? (t.done / t.total) * 100 : 0}%` })));
  });

  const main = el('main', { class: 'scroll progress' },
    el('h1', { class: 'display' }, 'Progress'),
    el('div', { class: 'stats' }, stat(counts.held, 'verses held'), stat(counts.known, 'already known'), stat(counts.growing, 'growing')),
    el('section', { class: 'card' },
      el('div', { class: 'row2' }, el('span', { class: 'eyebrow' }, 'Days practised'), el('span', { class: 'muted small' }, `${practised} in ${WEEKS} weeks`)),
      el('div', { class: 'heat-wrap' }, grid),
      el('div', { class: 'row2 muted small' },
        el('span', {}, icons.drop(12), ` ${streak.days === 1 ? '1 day' : `${streak.days} days`} watered · longest run ${longestRun(sessions.filter((s) => s.kind !== 'extra').map((s) => s.date))}`),
        el('span', {}, `${points} points`))),
    longReads?.total ? el('section', { class: 'card' },
      el('span', { class: 'eyebrow' }, 'Long reads'),
      el('p', {}, `${longReads.read} of ${longReads.total} read`, longReads.learning ? `, ${longReads.learning} being learned by heart` : '', '.'),
      el('p', { class: 'muted small' }, 'Long reads are for reading, not for scores. They are counted here and nowhere else.')) : null,
    el('section', { class: 'card' },
      el('span', { class: 'eyebrow' }, 'Theme badges'),
      el('p', { class: 'muted small' }, 'Each theme has its own flower. Its badge blooms when every verse in the theme is held or known.'),
      el('div', { class: 'badges' }, ...badges)),
    el('section', { class: 'card' },
      el('span', { class: 'eyebrow' }, 'By book'),
      el('p', { class: 'muted small legend' }, el('i', { class: 'key done' }), 'held or known', el('i', { class: 'key started' }), 'in progress'),
      el('div', { class: 'books' }, ...bookRows)));
  root.replaceChildren(el('div', { class: 'screen has-tabs' }, main, tabbar('progress', go)));
}
