// Read-through mode for long reads (SPEC.md §6.2): the quietest screen in
// the app. The whole passage in large type, verse numbers small in the
// margin, and one unhurried action at the end. No score, no timer, no count.

import { el, verseText } from './text.js';
import * as icons from './icons.js';

const WORDS_PER_MINUTE = 160;
export const PROJECT_DAYS_PER_PHRASE = 2;
export const PROJECT_SOFT_LIMIT = 2;

// "about 5 months", "about 3 weeks"
export function projectEstimate(phrases) {
  const days = phrases * PROJECT_DAYS_PER_PHRASE;
  if (days < 14) return `about ${Math.max(1, Math.round(days / 7))} week${days < 11 ? '' : 's'}`;
  if (days < 60) return `about ${Math.round(days / 7)} weeks`;
  const months = Math.round(days / 30);
  return `about ${months} month${months === 1 ? '' : 's'}`;
}

export function renderReadThrough(root, { verse, meta, activeProjects, onRead, onStartProject, onBack }) {
  const minutes = Math.max(1, Math.round(verse.word_count / WORDS_PER_MINUTE));
  const lastRead = meta?.readAt?.at(-1);
  const passage = el('div', { class: 'reading' }, ...verse.verses.map((t, i) => el('p', {},
    el('span', { class: 'vnum-margin', 'aria-label': `Verse ${verse.verse_start + i}` }, String(verse.verse_start + i)),
    verseText(t))));

  const readBtn = el('button', { class: 'ghost read-done', type: 'button', onclick: onRead }, icons.check(18), 'Mark as read');
  const phrases = verse.chunks.length;
  const project = meta?.project;
  const projectBox = project
    ? el('p', { class: 'muted small' }, `You are learning this by heart: phrase ${Math.min(project.phrase + 1, phrases)} of ${phrases}.`)
    : el('details', { class: 'project-offer' },
      el('summary', {}, 'Learn this one by heart'),
      el('p', {}, `This is ${phrases} phrases. At about one new phrase every ${PROJECT_DAYS_PER_PHRASE} days, it takes ${projectEstimate(phrases)}. It runs alongside your daily practice, at your own pace.`),
      activeProjects >= PROJECT_SOFT_LIMIT ? el('p', { class: 'warning' }, `You already have ${activeProjects} projects. A third makes each one slower; finishing one first usually goes better.`) : null,
      el('button', { class: 'ghost', type: 'button', onclick: onStartProject }, 'Start learning it'));

  const main = el('main', { class: 'scroll read-through' },
    el('div', { class: 'row2' }, el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: onBack }, icons.back()), el('span', { class: 'eyebrow' }, 'Long read'), el('span', { class: 'spacer' })),
    el('h1', { class: 'ref' }, verse.reference),
    el('p', { class: 'muted small' }, `${verse.verse_span} verses · about ${minutes} minute${minutes > 1 ? 's' : ''} to read`),
    passage,
    el('div', { class: 'read-end' },
      lastRead ? el('p', { class: 'muted small' }, `Last read ${new Date(lastRead).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`) : null,
      readBtn),
    projectBox);
  root.replaceChildren(el('div', { class: 'screen' }, main));
}

// One long read a week (§6.1): the same one all week, unread ones first,
// the owner's own before the public lists.
export function weeklyLongRead(library, metaById, now) {
  const reads = library.verses.filter((v) => v.track === 'reflection' && !metaById.get(v.id)?.archived);
  if (!reads.length) return null;
  const order = [...reads.filter((v) => v.collection !== 'public'), ...reads.filter((v) => v.collection === 'public')];
  const unread = order.filter((v) => !metaById.get(v.id)?.readAt?.length);
  const pool = unread.length ? unread : order;
  const week = Math.floor((now - new Date(2024, 0, 1).getTime()) / (7 * 86400000));
  return pool[week % pool.length];
}
