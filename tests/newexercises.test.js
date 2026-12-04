import { test, assert, equal } from './assert.js';
import { loadLibrary } from './fixtures.js';
import { fillAt, moveTo, trim } from '../src/exercises/wordbank.js';
import { cueOf, typedRun } from '../src/exercises/firstletter.js';
import { judgeReference } from '../src/exercises/reftype.js';
import { planSteps, MATCH_MIN } from '../src/sessionplan.js';
import * as S from '../src/scheduler.js';

const G = 'new exercises';

test(G, 'word building: a word can be fixed in the middle without undoing the rest', () => {
  // answer so far: [b, a, c]; a and b swapped
  let slots = ['b', 'a', 'c'];
  slots = moveTo(slots, 'a', { kind: 'insert', index: 0 });
  equal(slots, ['a', 'b', 'c'], 'drag a in front of b');
  // lift word 2 out, leaving a gap, then fill the gap
  slots = ['a', 'x', 'c'];
  slots[1] = null;
  equal(fillAt(slots, 'b', 1), ['a', 'b', 'c'], 'the next pick fills the gap');
  equal(fillAt(['a'], 'b', null), ['a', 'b'], 'no gap: append');
  equal(moveTo(['a', null, 'c', 'b'], 'b', { kind: 'gap', index: 1 }), ['a', 'b', 'c'], 'drop into a gap, trailing gap trimmed');
  equal(moveTo(['a', 'b'], 'z', { kind: 'insert', index: 1 }), ['a', 'z', 'b'], 'drag from the bank into the middle');
  equal(trim(['a', null, null]), ['a']);
  equal(trim(['a', null], 1), ['a', null], 'a selected gap at the end is kept');
});

test(G, 'first-letter cues keep punctuation and capitals', async () => {
  equal(cueOf('Preserve'), 'P');
  equal(cueOf('God:'), 'G:');
  equal(cueOf('(and'), '(a');
  equal(cueOf('Lord’s'), 'L');
  const lib = await loadLibrary();
  const v = lib.verses.find((x) => x.id === 'psa-16-1');
  const words = v.text.split(' ');
  equal(words.map(cueOf).join(' '), 'P m, O G: f i t d I p m t.');
  equal(typedRun(words, 'preserve me o god'), 4);
  equal(typedRun(words, 'preserve me o lord for'), 3, 'stops at the first wrong word');
  equal(typedRun(words, 'preserv me'), 2, 'a one-letter slip on a long word still counts');
});

test(G, 'typed references: exact, right chapter, right book, wrong', async () => {
  const lib = await loadLibrary();
  const v = lib.verses.find((x) => x.id === 'psa-34-8');
  equal(judgeReference(v, 'Psalm 34:8'), 'exact');
  equal(judgeReference(v, 'ps 34 . 8'), 'exact');
  equal(judgeReference(v, 'psalm 34:7'), 'verse');
  equal(judgeReference(v, 'psalms 35:8'), 'chapter');
  equal(judgeReference(v, 'prov 34:8'), 'wrong');
  equal(judgeReference(v, 'thirty four'), 'unreadable');
  const passage = lib.verses.find((x) => x.verse_end > x.verse_start && x.track === 'passage');
  const ref = passage.reference;
  equal(judgeReference(passage, ref), 'exact', ref);
});

test(G, 'a session gets one match-up round once three verses have been met, practice only', async () => {
  const library = await loadLibrary();
  const verseById = new Map(library.verses.map((v) => [v.id, v]));
  const T0 = new Date(2026, 4, 4, 7).getTime();
  const ids = library.starter_path.slice(0, 5);
  const cards = ids.slice(0, 2).map((id) => ({ ...S.createCard(id, 'ref2text', T0 - 9 * S.DAY), state: 'review', interval: 3, due: T0 - S.DAY, lastSeen: T0 - 4 * S.DAY }));
  const session = S.assembleSession(S.makeContext({ library, cards, settings: { skills: ['ref2text'] } }), T0);
  equal(planSteps(session, verseById).filter((s) => s.kind === 'matchup').length, 0, 'two met verses are not enough');
  const steps = planSteps(session, verseById, { matchPool: ids.slice(2, 5) });
  const m = steps.filter((s) => s.kind === 'matchup');
  equal(m.length, 1);
  assert(m[0].verseIds.length >= MATCH_MIN && m[0].verseIds.length <= 4, `${m[0].verseIds.length} verses`);
  assert(!m[0].graded, 'practice only');
  const extra = planSteps({ kind: 'extra', items: session.items }, verseById, { matchPool: ids });
  equal(extra.filter((s) => s.kind === 'matchup').length, 0, 'only in daily sessions');
});
