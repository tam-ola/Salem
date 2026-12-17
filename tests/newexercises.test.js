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

test(G, 'verses chosen in the intro are learned first, in the order picked', async () => {
  const library = await loadLibrary();
  const meta = [{ verseId: 'jhn-3-16', chosen: true, chosenAt: 2 }, { verseId: 'psa-23-1', chosen: true, chosenAt: 1 }];
  const order = S.newVerseOrder(library, meta);
  equal(order.slice(0, 2), ['psa-23-1', 'jhn-3-16']);
  equal(new Set(order).size, order.length, 'no verse twice');
  const ctx = S.makeContext({ library, cards: [], meta });
  equal(S.nextNewVerses(ctx, 2).map((v) => v.id), ['psa-23-1', 'jhn-3-16']);
});

test(G, 'long-read projects: one new phrase, then it with the two before, then a recap', async () => {
  const { projectSteps } = await import('../src/sessionplan.js');
  const library = await loadLibrary();
  const v = library.verses.find((x) => x.id === '1ki-8-22-53') ?? library.verses.find((x) => x.track === 'reflection' && x.chunks.length > 10);
  const first = projectSteps(v, 0);
  equal(first.map((s) => s.kind), ['meet', 'build']);
  assert(first[1].projectAdvance, 'phrase 1 alone moves the project on');
  equal(first[1].verse.text, v.chunks[0], 'text is the library\'s own phrase');
  const later = projectSteps(v, 5);
  equal(later.map((s) => s.kind), ['meet', 'build', 'build', 'firstletter']);
  equal(later[2].verse.text, v.chunks.slice(3, 6).join(' '));
  equal(later.filter((s) => s.projectAdvance).length, 1);
  assert(later.every((s) => !s.graded), 'projects never touch the daily schedule');
  equal(later[3].verse.text, v.chunks.slice(0, 6).join(' '));
});

test(G, 'one long read a week, unread first; honest estimates', async () => {
  const { weeklyLongRead, projectEstimate } = await import('../src/ui/readthrough.js');
  const library = await loadLibrary();
  const t = new Date(2026, 11, 7).getTime();
  const a = weeklyLongRead(library, new Map(), t);
  equal(a.track, 'reflection');
  equal(weeklyLongRead(library, new Map(), t + 2 * S.DAY).id, a.id, 'same all week');
  const read = new Map([[a.id, { readAt: [t] }]]);
  assert(weeklyLongRead(library, read, t).id !== a.id, 'a read one gives way to an unread one');
  equal(projectEstimate(68), 'about 5 months');
  equal(projectEstimate(10), 'about 3 weeks');
});
