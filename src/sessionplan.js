// Turns an assembled session (a list of cards) into the steps the learner
// actually sees. A new verse is taught, not just tested: meet it, order its
// phrases, build it, find it in the Bible, and fill it in once more at the end.
// Only one step per card is graded; everything else is practice and never
// touches the schedule.

import { exerciseFor, passageUpto } from './scheduler.js';
import { phrasesOf } from './phrases.js';
import { chunkText } from './chunking.js';

// ---------------------------------------------------------------- passages verse by verse

// A passage of two or more verses is learned one verse at a time (§21):
// stage 0 is its first verse, stage 1 the second, and so on; the last stage
// (stage = number of verses) builds the whole passage, verse by verse,
// before it moves on to normal review.
export const isStaged = (verse) => verse.track !== 'reflection' && (verse.verses?.length ?? 1) >= 2;
export const stageCount = (verse) => verse.verses.length + 1;

export function stageOf(card, verse) {
  if (!isStaged(verse) || !card || card.state === 'review') return null;
  return passageUpto(card, stageCount(verse));
}

// The part of a passage a stage works on, as a stand-in verse. The text is
// the library's own text, sliced by verse; the real verse keeps its id in
// the step's verseId, so its card and its reference skills are untouched.
export function stageVerse(verse, k) {
  const n = verse.verses.length;
  if (k >= n) return { ...verse, id: `${verse.id}#all`, chunks: verse.verses.slice(), stage: { k, n } };
  return versesSlice(verse, k, k, { k, n });
}

export function versesSlice(verse, from, to, stage = null) {
  const verses = verse.verses.slice(from, to + 1);
  const text = verses.join(' ');
  const a = verse.verse_start + from;
  const b = verse.verse_start + to;
  const name = verse.reference.replace(/\s\d[\w:,-]*$/, '');
  return {
    ...verse, id: `${verse.id}#${from}-${to}`, reference: `${name} ${verse.chapter}:${a}${b > a ? `-${b}` : ''}`,
    text, verses, chunks: chunkText(text), word_count: text.split(' ').length, verse_span: to - from + 1,
    track: 'verse', gloss: from === 0 && to === verse.verses.length - 1 ? verse.gloss : null, stage,
  };
}

export const MAX_REPEATS = 3;

function reviewStep(card, isNew, kind, practice, verse) {
  const type = exerciseFor(card);
  const base = { verseId: card.verseId, cardId: card.id, newCard: isNew ? card : null, graded: kind !== 'extra' && !practice };
  // A passage still being learned: today's verse (or the whole, at the end).
  const k = card.skill === 'ref2text' && verse ? stageOf(card, verse) : null;
  if (k != null) return { ...base, kind: 'build', verse: stageVerse(verse, k), stage: { k, n: verse.verses.length } };
  if (type === 'refchoice') return { ...base, kind: card.skill === 'book' ? 'book' : 'ref' };
  if (type === 'reftype') return { ...base, kind: 'reftype' };
  if (type === 'wordbank') return { ...base, kind: 'build' };
  if (type === 'blanks30') return { ...base, kind: 'blanks', ratio: 0.3 };
  if (type === 'blanks60') return { ...base, kind: 'blanks', ratio: 0.6 };
  return { ...base, kind: type }; // firstletter, typecold
}

// The teaching steps for one new verse, in order (the closing fill-in is
// added separately, at the end of the session).
// A passage starts with its first verse only.
export function newVerseBlock(card, verse) {
  const part = isStaged(verse) ? stageVerse(verse, 0) : null;
  const with_ = (step) => (part ? { ...step, verse: part } : step);
  const steps = [with_({ kind: 'meet', verseId: verse.id, graded: false })];
  if (phrasesOf(part ?? verse).length > 1) steps.push(with_({ kind: 'phrases', verseId: verse.id, graded: false }));
  steps.push(with_({ kind: 'build', verseId: verse.id, cardId: card.id, newCard: card, graded: true, ...(part ? { stage: part.stage } : {}) }));
  steps.push({ kind: 'where', verseId: verse.id, graded: false });
  return steps;
}
export const closingStep = (verseId, verse = null) => ({ kind: 'blanks', ratio: 0.3, verseId, graded: false, closing: true, ...(verse ? { verse } : {}) });

// For a passage being learned verse by verse, today's extra steps: meet the
// new verse, and recall the verses already learned from their first letters.
function stageExtras(step, verse) {
  const { k, n } = step.stage;
  if (k >= n) return [];
  const extras = [{ kind: 'meet', verseId: verse.id, verse: stageVerse(verse, k), graded: false }];
  if (k >= 1) extras.push({ kind: 'firstletter', verseId: verse.id, verse: versesSlice(verse, 0, k - 1), graded: false, recap: true });
  return extras;
}

// One match-up round needs at least this many verses already met.
export const MATCH_MIN = 3;
const MATCH_MAX = 4;

// `matchPool`: ids of other verses already met, most recent first, used to
// fill a match-up round when the session alone has too few.
export function planSteps(session, verseById, { matchPool = [] } = {}) {
  // "Test me" on past verses: first-letter recall, practice only (§21).
  if (session.kind === 'test') {
    return session.items
      .filter(({ card }) => verseById.get(card.verseId))
      .map(({ card }, i) => ({ id: i, kind: 'firstletter', verseId: card.verseId, graded: false, test: true }));
  }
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
    else reviews.push(reviewStep(card, isNew, session.kind, practice, verseById.get(card.verseId)));
  }
  // A passage adding a verse today: meet it and recall the earlier verses first.
  for (let i = reviews.length - 1; i >= 0; i--) {
    const st = reviews[i];
    if (st.stage && st.cardId) reviews.splice(i, 0, ...stageExtras(st, verseById.get(st.verseId)));
  }
  // The comeback check-in moves quickly: first-letter cues throughout (§4.6).
  if (session.kind === 'comeback') {
    for (const r of reviews) if ((r.kind === 'build' || r.kind === 'blanks') && !r.stage) Object.assign(r, { kind: 'firstletter', ratio: undefined });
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
  // A match-up round in the middle: verses and their references.
  if (session.kind === 'daily') {
    const met = [...new Set([...reviews.map((r) => r.verseId), ...matchPool])].filter((id) => verseById.get(id)).slice(0, MATCH_MAX);
    if (met.length >= MATCH_MIN) out.splice(Math.floor(out.length / 2), 0, { kind: 'matchup', verseId: met[0], verseIds: met, graded: false });
  }
  for (const card of fresh) {
    const v = verseById.get(card.verseId);
    out.push(closingStep(card.verseId, isStaged(v) ? stageVerse(v, 0) : null));
  }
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
  if (step.kind === 'matchup') return steps;
  const kind = step.kind === 'blanks' || step.kind === 'firstletter' || step.kind === 'typecold' ? 'build' : step.kind;
  return [...steps, { id: Math.max(...steps.map((s) => s.id)) + 1, kind, ratio: step.ratio, verseId: step.verseId, verse: step.verse, graded: false, repeatOf: step.id }];
}

// ---------------------------------------------------------------- projects

// A stand-in verse made of some of a long read's phrases, so the ordinary
// exercises can work on it. Its text is the library's own text, sliced.
export function phraseVerse(verse, from, to, label) {
  const chunks = verse.chunks.slice(from, to + 1);
  const text = chunks.join(' ');
  return {
    ...verse, id: `${verse.id}#${from}-${to}`, reference: `${verse.reference} · ${label}`,
    text, verses: [text], chunks, word_count: text.split(' ').length, verse_span: 1, track: 'verse', gloss: null, project: verse.id,
  };
}

// One project session (§6.3): meet the next phrase, build it, build it with
// the two before it, then recall the recent stretch from first letters.
// Building the three together correctly moves the project on a phrase.
export function projectSteps(verse, k) {
  const n = verse.chunks.length;
  const at = Math.min(k, n - 1);
  const label = (a, b) => (a === b ? `phrase ${a + 1} of ${n}` : `phrases ${a + 1}–${b + 1}`);
  const one = phraseVerse(verse, at, at, label(at, at));
  const from = Math.max(0, at - 2);
  const steps = [
    { kind: 'meet', verseId: one.id, verse: one, graded: false },
    { kind: 'build', verseId: one.id, verse: one, graded: false, projectAdvance: at === from },
  ];
  if (from < at) {
    const win = phraseVerse(verse, from, at, label(from, at));
    steps.push({ kind: 'build', verseId: win.id, verse: win, graded: false, projectAdvance: true });
  }
  if (at >= 1) {
    const start = Math.max(0, at - 7);
    const recap = phraseVerse(verse, start, at, label(start, at));
    steps.push({ kind: 'firstletter', verseId: recap.id, verse: recap, graded: false });
  }
  return steps.map((s, i) => ({ id: i, ...s }));
}
