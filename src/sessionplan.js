// Turns an assembled session (a list of cards) into the steps the learner
// actually sees. A new verse is taught, not just tested: meet it, order its
// phrases, build it, find it in the Bible, and fill it in once more at the end.
// Only one step per card is graded; everything else is practice and never
// touches the schedule.

import { exerciseFor } from './scheduler.js';
import { phrasesOf } from './phrases.js';

export const MAX_REPEATS = 3;

function reviewStep(card, isNew, kind, practice) {
  const type = exerciseFor(card);
  const base = { verseId: card.verseId, cardId: card.id, newCard: isNew ? card : null, graded: kind !== 'extra' && !practice };
  if (type === 'refchoice') return { ...base, kind: card.skill === 'book' ? 'book' : 'ref' };
  if (type === 'wordbank') return { ...base, kind: 'build' };
  if (type === 'blanks30') return { ...base, kind: 'blanks', ratio: 0.3 };
  return { ...base, kind: 'blanks', ratio: 0.6 }; // blanks60; first-letter and type-cold arrive later
}

// The teaching steps for one new verse, in order (the closing fill-in is
// added separately, at the end of the session).
export function newVerseBlock(card, verse) {
  const steps = [{ kind: 'meet', verseId: verse.id, graded: false }];
  if (phrasesOf(verse).length > 1) steps.push({ kind: 'phrases', verseId: verse.id, graded: false });
  steps.push({ kind: 'build', verseId: verse.id, cardId: card.id, newCard: card, graded: true });
  steps.push({ kind: 'where', verseId: verse.id, graded: false });
  return steps;
}
export const closingStep = (verseId) => ({ kind: 'blanks', ratio: 0.3, verseId, graded: false, closing: true });

export function planSteps(session, verseById) {
  if (session.kind === 'graduation') {
    return session.items
      .filter(({ card }) => verseById.get(card.verseId))
      .map(({ card }, i) => ({ id: i, kind: 'typecold', verseId: card.verseId, cardId: card.id, graded: true, graduation: true }));
  }
  const fresh = [];
  const reviews = [];
  for (const { card, isNew, practice } of session.items) {
    if (!verseById.get(card.verseId)) continue;
    if (isNew && card.skill === 'ref2text') fresh.push(card);
    else reviews.push(reviewStep(card, isNew, session.kind, practice));
  }
  if (session.kind === 'comeback') {
    for (const r of reviews) if (r.kind === 'build' || r.kind === 'blanks') Object.assign(r, { kind: 'blanks', ratio: 0.6 });
  }

  const blocks = fresh.map((card) => newVerseBlock(card, verseById.get(card.verseId)));

  // Reviews warm up first, new verses are spread between them, and each new
  // verse gets one more go at the end.
  const out = [];
  const slices = blocks.length + 1;
  const per = Math.ceil(reviews.length / slices);
  let r = 0;
  for (let b = 0; b <= blocks.length; b++) {
    out.push(...reviews.slice(r, r + per));
    r += per;
    if (b < blocks.length) out.push(...blocks[b]);
  }
  for (const card of fresh) out.push(closingStep(card.verseId));
  return out.map((s, i) => ({ id: i, ...s }));
}

// "I already know this verse": drop every remaining step for the verse and
// put the replacement's steps (if any) where it was. Steps keep unique ids.
export function replaceVerse(steps, index, verseId, replacement = []) {
  const done = steps.slice(0, index);
  const rest = steps.slice(index).filter((s) => s.verseId !== verseId);
  let next = Math.max(-1, ...steps.map((s) => s.id)) + 1;
  const added = replacement.map((s) => ({ ...s, id: next++ }));
  const closing = added.filter((s) => s.closing);
  return [...done, ...added.filter((s) => !s.closing), ...rest, ...closing];
}

// After a miss or "I don't know it yet": one practice repeat at the end, at
// most MAX_REPEATS a session, so the session still always ends.
export function withRepeat(steps, step) {
  const repeats = steps.filter((s) => s.repeatOf != null).length;
  if (repeats >= MAX_REPEATS || step.repeatOf != null) return steps;
  const kind = step.kind === 'blanks' ? 'build' : step.kind;
  return [...steps, { id: Math.max(...steps.map((s) => s.id)) + 1, kind, ratio: step.ratio, verseId: step.verseId, graded: false, repeatOf: step.id }];
}
