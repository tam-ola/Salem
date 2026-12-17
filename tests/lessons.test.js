import { test, assert, equal } from './assert.js';
import { loadLibrary } from './fixtures.js';
import * as S from '../src/scheduler.js';
import { planSteps, newVerseBlock, stageVerse, isStaged, stageCount } from '../src/sessionplan.js';

const G = 'lessons';
const T0 = new Date(2026, 4, 4, 7, 0).getTime();
const passage = (lib) => lib.verses.find((v) => v.track === 'passage' && v.verses.length === 4);

test(G, 'a new passage starts with its first verse only, in every step', async () => {
  const lib = await loadLibrary();
  const v = passage(lib);
  const verseById = new Map(lib.verses.map((x) => [x.id, x]));
  const card = S.createCard(v.id, 'ref2text', T0);
  const block = newVerseBlock(card, v);
  const build = block.find((s) => s.kind === 'build');
  equal(build.verse.text, v.verses[0], 'build is verse 1, the library\'s own text');
  equal(build.verseId, v.id, 'the step still belongs to the whole passage');
  equal(build.stage, { k: 0, n: 4 });
  assert(block.filter((s) => s.kind !== 'where').every((s) => s.verse?.text === v.verses[0]), 'meet and phrase steps use verse 1 too');
  const session = { kind: 'daily', items: [{ card, isNew: true }] };
  const closing = planSteps(session, verseById).find((s) => s.closing);
  equal(closing.verse.text, v.verses[0], 'the closing fill-in is verse 1, not the whole passage');
});

test(G, 'each day adds the next verse, with a recap of the earlier ones, then the whole passage', async () => {
  const lib = await loadLibrary();
  const v = passage(lib);
  const verseById = new Map(lib.verses.map((x) => [x.id, x]));
  let card = S.createCard(v.id, 'ref2text', T0);
  const seen = [];
  for (let day = 0; day < 6 && card.state !== 'review'; day++) {
    const t = T0 + day * S.DAY;
    const session = { kind: 'daily', items: [{ card, isNew: card.state === 'new' }] };
    const steps = planSteps(session, verseById);
    const graded = steps.find((s) => s.graded);
    seen.push(graded.verse.verses.length === 1 ? graded.verse.reference.split(':')[1] : 'all');
    if (day >= 1 && graded.stage.k >= 1 && graded.stage.k < 4) {
      const recap = steps.find((s) => s.recap);
      equal(recap.verse.text, v.verses.slice(0, graded.stage.k).join(' '), 'recap of the verses already learned');
    }
    card = S.answerPassageStage(card, { correct: true }, t, stageCount(v));
  }
  const n = v.verse_start;
  equal(seen, [`${n}`, `${n + 1}`, `${n + 2}`, `${n + 3}`, 'all']);
  equal(card.state, 'review', 'graduates after the whole passage is built');
  equal(stageVerse(v, 4).chunks, v.verses, 'the final stage builds verse by verse');
});

test(G, 'single verses are not staged; two-verse entries are', async () => {
  const lib = await loadLibrary();
  assert(!isStaged(lib.verses.find((x) => x.verses.length === 1 && x.word_count > 30)), 'a long single verse stays whole');
  assert(isStaged(lib.verses.find((x) => x.verses.length === 2 && x.track === 'verse')));
  assert(!isStaged(lib.verses.find((x) => x.track === 'reflection')));
});

test(G, '"Not right now" swaps a new verse out for a week, then it comes back first', async () => {
  const lib = await loadLibrary();
  const [a, b, c] = [lib.starter_path[0], lib.classic_path[0], lib.starter_path[1]];
  const meta = [{ verseId: a, snoozedUntil: T0 + S.SNOOZE_DAYS * S.DAY }];
  const today = S.assembleSession(S.makeContext({ library: lib, cards: [], meta }), T0);
  equal(today.items.map((i) => i.card.verseId).sort(), [b, c].sort(), 'replaced today');
  const later = S.assembleSession(S.makeContext({ library: lib, cards: [], meta }), T0 + 8 * S.DAY);
  assert(later.items.some((i) => i.card.verseId === a), 'back after a week, not removed');
});

test(G, 'Refresh my lesson: past verses leave practice; Test me picks them up', async () => {
  const lib = await loadLibrary();
  const ids = lib.starter_path.slice(0, 3);
  const cards = ids.map((id) => ({ ...S.createCard(id, 'ref2text', T0 - 20 * S.DAY), state: 'review', interval: 3, due: T0 - S.DAY, lastSeen: T0 - 4 * S.DAY }));
  const meta = ids.map((id, i) => ({ verseId: id, shelved: true, testedAt: [30, 10, 20][i] }));
  const ctx = S.makeContext({ library: lib, cards, meta });
  const s = S.assembleSession(ctx, T0);
  assert(!s.items.some((i) => ids.includes(i.card.verseId)), 'past verses are not in the daily lesson');
  assert(s.items.some((i) => i.isNew), 'fresh verses come in');
  const t = S.assembleTest(ctx);
  equal(t.kind, 'test');
  equal(t.items.map((i) => i.card.verseId), [ids[1], ids[2], ids[0]], 'least recently tested first');
  const steps = planSteps(t, new Map(lib.verses.map((x) => [x.id, x])));
  assert(steps.every((x) => x.kind === 'firstletter' && !x.graded && x.test), 'practice only: schedules untouched');
});
