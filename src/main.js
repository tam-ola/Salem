// App entry: load data, open storage, route between screens.

import * as store from './store.js';
import {
  makeContext, assembleSession, assembleExtraPractice, assembleGraduation, isHeld, dayKey, DAY, SKILLS,
  nextNewVerses, newVerseRoom, createCard,
} from './scheduler.js';
import { planSteps, newVerseBlock, closingStep } from './sessionplan.js';
import { streak, stageOf } from './progress.js';
import { normalizeText } from './grading.js';
import { bookIndex } from './bible.js';
import { parseReference } from './refparse.js';
import { loadKjv, buildUserVerse } from './userverses.js';
import { renderIntro } from './ui/intro.js';
import { renderToday } from './ui/today.js';
import { renderSettings } from './ui/settings.js';
import { renderLibrary, emptyFilters } from './ui/library.js';
import { renderVerseDetail } from './ui/versedetail.js';
import { renderPicker, renderPickerLoading } from './ui/picker.js';
import { renderProgress } from './ui/progress.js';
import { runSession, renderSessionDone, renderGraduationDone } from './ui/session.js';
import { renderWelcome } from './ui/welcome.js';
import { flowerTheme, timeOfDay } from './ui/garden.js';
import { setSound } from './ui/sound.js';

const SESSION_FORMAT = 2;

// Time travel for checking the schedule by hand: ?offset=3d (or 12h).
const CLOCK_OFFSET = (() => {
  const m = new URLSearchParams(location.search).get('offset')?.match(/^(-?\d+(?:\.\d+)?)([dh])$/);
  return m ? Number(m[1]) * (m[2] === 'd' ? DAY : DAY / 24) : 0;
})();
const now = () => Date.now() + CLOCK_OFFSET;

const root = document.getElementById('app');
const DEFAULTS = { theme: 'system', textScale: 1, introDone: false, subject: null, sound: false };

async function readSettings() {
  const out = {};
  for (const [k, v] of Object.entries(DEFAULTS)) out[k] = await store.getSetting(k, v);
  return out;
}

function applyAppearance({ theme, textScale, sound }) {
  setSound(sound);
  const html = document.documentElement;
  if (theme === 'light' || theme === 'dark') html.dataset.theme = theme;
  else delete html.dataset.theme;
  html.style.setProperty('--text-scale', String(Number(textScale) || 1));
}

function dayKeyToMs(key) {
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

// "Psalm 34:8" -> "Psa 34:8", "1 Kings 8:22-53" -> "1 Kin 8:22-53"
const shortRef = (ref) => ref.replace(/^((?:\d )?)([A-Za-z]+)(?: of [A-Za-z]+)?(?= \d)/, (_, n, name) => `${n}${name.slice(0, 3)}`);
const bibleOrder = (a, b) => bookIndex(a.book) - bookIndex(b.book) || a.chapter - b.chapter || a.verse_start - b.verse_start;

// ---------------------------------------------------------------- data

// The shipped library plus the verses the user has added, in Bible order.
async function refreshLibrary(app) {
  const added = (await store.getUserVerses()).filter((v) => !app.baseIds.has(v.id));
  app.library = { ...app.base, verses: [...app.base.verses, ...added].sort(bibleOrder) };
  app.verseById = new Map(app.library.verses.map((v) => [v.id, v]));
}

const themesOf = (v, m) => m?.themesOverride ?? v.themes;
const occasionsOf = (v, m) => m?.occasionsOverride ?? v.occasions;

function focusState(app, meta, settings) {
  const metaById = new Map(meta.map((m) => [m.verseId, m]));
  const drillable = (v) => v.track !== 'reflection' && !metaById.get(v.id)?.archived && !metaById.get(v.id)?.known;
  const s = settings.subject;
  if (s) {
    const ids = app.library.verses.filter((v) => drillable(v) && (s.kind === 'theme' ? themesOf(v, metaById.get(v.id)) : occasionsOf(v, metaById.get(v.id))).includes(s.value)).map((v) => v.id);
    return { mode: 'subject', ids, label: `Focusing on the ${s.kind} “${s.value.replace(/-/g, ' ')}”: ${ids.length} verses.` };
  }
  const ids = meta.filter((m) => m.focus && app.verseById.has(m.verseId) && drillable(app.verseById.get(m.verseId))).map((m) => m.verseId);
  return { mode: ids.length ? 'hand' : 'none', ids, label: `Focusing on ${ids.length} verse${ids.length === 1 ? '' : 's'} you chose.` };
}

async function loadState(app) {
  const [cards, meta, settings, sessions] = await Promise.all([store.getCards(), store.getMeta(), readSettings(), store.getSessions()]);
  const focus = focusState(app, meta, settings);
  const ctx = makeContext({ library: app.library, cards, meta, settings: { skills: SKILLS, focusIds: focus.ids } });
  return { cards, meta, settings, sessions, ctx, focus };
}

function entriesFor(app, cards, meta) {
  const metaById = new Map(meta.map((m) => [m.verseId, m]));
  const cardByVerse = new Map(cards.filter((c) => c.skill === 'ref2text').map((c) => [c.verseId, c]));
  return app.library.verses.map((verse) => {
    const m = metaById.get(verse.id);
    const card = cardByVerse.get(verse.id);
    const stage = stageOf(card);
    const status = m?.archived ? 'archived' : m?.known ? 'known' : !card || card.state === 'new' ? 'new' : ['new', 'rooted', 'growing', 'held'][stage];
    let norm = app.normCache.get(verse.id);
    if (norm == null) { norm = normalizeText(verse.text); app.normCache.set(verse.id, norm); }
    return { verse, meta: m, card, stage, status, focus: !!m?.focus, themes: themesOf(verse, m), occasions: occasionsOf(verse, m), addedAt: verse.added_at ?? card?.introducedAt ?? 0, norm };
  });
}

const sessionStreak = (sessions, t) => streak(sessions.filter((s) => s.kind !== 'extra').map((s) => s.date), t);

// ---------------------------------------------------------------- navigation

function go(app, tab) {
  app.view.tab = tab;
  if (tab === 'today') return showToday(app);
  if (tab === 'library') return showLibrary(app);
  if (tab === 'progress') return showProgress(app);
  return showYou(app);
}

// Verses already met, most recently seen first: fills match-up rounds.
const matchPool = (cards) => cards
  .filter((c) => c.skill === 'ref2text' && c.state !== 'new')
  .sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0))
  .map((c) => c.verseId);

function planFor(app, session, cards = []) {
  const steps = planSteps(session, app.verseById, { matchPool: matchPool(cards).filter((id) => app.verseById.has(id)) });
  return {
    kind: session.kind,
    steps,
    newRefs: steps.filter((s) => s.kind === 'meet').map((s) => app.verseById.get(s.verseId).reference),
    practice: new Set(steps.filter((s) => s.graded && !s.newCard).map((s) => s.verseId)).size,
  };
}

async function showToday(app) {
  const { cards, meta, ctx, settings, sessions, focus } = await loadState(app);
  applyAppearance(settings);
  if (!settings.introDone) { app.welcomed = true; return showIntro(app); }

  const t = now();
  const lastSessionAt = dayKeyToMs(await store.getSetting('lastSessionDate'));
  const seed = `${dayKey(t)}#${sessions.length}`;
  const plan = planFor(app, assembleSession(ctx, t, { lastSessionAt, seed }), ctx.cards.filter((c) => ctx.metaById.get(c.verseId)?.archived !== true && !ctx.metaById.get(c.verseId)?.known));
  const focusSet = new Set(focus.ids);
  plan.focusItems = focus.ids.length ? new Set(plan.steps.filter((s) => focusSet.has(s.verseId) && s.kind !== 'meet').map((s) => s.verseId)).size : 0;
  const active = await store.getSetting('activeSession', null);
  const canResume = !!active && active.format === SESSION_FORMAT && active.date === dayKey(t) && active.index < active.steps.length;
  const metaById = new Map(meta.map((m) => [m.verseId, m]));
  const ref2text = cards.filter((c) => c.skill === 'ref2text' && app.verseById.has(c.verseId) && !metaById.get(c.verseId)?.archived);
  const knownIds = meta.filter((m) => m.known && !m.archived && app.verseById.has(m.verseId)).map((m) => m.verseId);
  const withCard = new Set(ref2text.map((c) => c.verseId));
  const plants = [
    ...ref2text.map((c) => ({ id: c.verseId, at: c.introducedAt ?? 0, stage: stageOf(c), known: metaById.get(c.verseId)?.known })),
    ...knownIds.filter((id) => !withCard.has(id)).map((id) => ({ id, at: metaById.get(id).knownAt ?? 0, stage: 3, known: true })),
  ].sort((a, b) => b.at - a.at).map((p) => {
    const v = app.verseById.get(p.id);
    return { ...p, ref: v.reference, short: shortRef(v.reference), theme: flowerTheme(themesOf(v, metaById.get(p.id))) };
  });
  const st = sessionStreak(sessions, t);

  // The welcome shows once each time the app opens.
  if (!app.welcomed) {
    app.welcomed = true;
    return renderWelcome(root, { now: t, streak: st, plan, plants: plants.slice(0, 9), onContinue: () => showToday(app) });
  }

  renderToday(root, {
    time: timeOfDay(t),
    now: t,
    held: ref2text.filter((c) => isHeld(c) && !metaById.get(c.verseId)?.known).length,
    known: knownIds.length,
    plants,
    streak: st,
    plan,
    focus: { ...focus, learned: cards.some((c) => c.skill === 'ref2text' && focusSet.has(c.verseId) && c.state !== 'new') },
    canResume,
    extraAvailable: assembleExtraPractice(ctx, t).items.length > 0,
    degraded: store.isDegraded(),
    clockNote: CLOCK_OFFSET ? `Simulated time: ${new Date(t).toLocaleString()}` : '',
    onStart: () => begin(app, plan, cards, t),
    onResume: () => play(app, active, st.days),
    onExtra: () => begin(app, planFor(app, assembleExtraPractice(ctx, t, { seed })), cards, t),
    onGraduate: () => begin(app, planFor(app, assembleGraduation(ctx)), cards, t),
    onStopFocus: () => stopFocus(app, focus.ids).then(() => showToday(app)),
    go: (tab) => go(app, tab),
  });
}

async function stopFocus(app, ids) {
  await store.setSetting('subject', null);
  for (const id of ids) await store.updateMeta(id, { focus: false });
}

function showIntro(app) {
  const ref = (id) => app.verseById.get(id)?.reference ?? '';
  renderIntro(root, {
    firsts: { starter: ref(app.library.starter_path[0]), classic: ref(app.library.classic_path[0]) },
    onSkip: async () => { await store.setSetting('introDone', true); showToday(app); },
    onFinish: async () => {
      await store.setSetting('introDone', true);
      const { cards, ctx } = await loadState(app);
      const t = now();
      begin(app, planFor(app, assembleSession(ctx, t, { seed: `${dayKey(t)}#intro` }), cards), cards, t);
    },
  });
}

async function showYou(app) {
  const settings = await readSettings();
  applyAppearance(settings);
  renderSettings(root, {
    settings,
    sample: app.verseById.get(app.library.starter_path[0])?.text,
    degraded: store.isDegraded(),
    onChange: async (name, value) => { await store.setSetting(name, value); showYou(app); },
    onIntro: async () => { await store.setSetting('introDone', false); go(app, 'today'); },
    go: (tab) => go(app, tab),
  });
}

// ---------------------------------------------------------------- library

async function showLibrary(app) {
  const { cards, meta, focus } = await loadState(app);
  app.view.filters ??= emptyFilters();
  const themes = Object.keys(app.library.themes ?? {}).sort();
  const occasions = Object.keys(app.library.occasions ?? {}).sort();
  renderLibrary(root, {
    entries: entriesFor(app, cards, meta),
    themes, occasions,
    filters: app.view.filters,
    focusCount: focus.mode === 'hand' ? focus.ids.length : 0,
    onChange: (filters) => { app.view.filters = filters; showLibrary(app); },
    onOpen: (id) => showDetail(app, id),
    onAdd: (query) => showPicker(app, query),
    onFocusSelected: async (ids) => {
      await store.setSetting('subject', null);
      for (const id of ids) await store.updateMeta(id, { focus: true });
      app.view.filters = { ...app.view.filters, selecting: false, selected: new Set() };
      go(app, 'today');
    },
    onFocusSubject: async (kind, value) => { await store.setSetting('subject', { kind, value }); go(app, 'today'); },
    go: (tab) => go(app, tab),
  });
}

async function showDetail(app, id, { editingTags = false } = {}) {
  const { cards, meta } = await loadState(app);
  const entry = entriesFor(app, cards, meta).find((e) => e.verse.id === id);
  if (!entry) return showLibrary(app);
  const mine = Object.fromEntries(cards.filter((c) => c.verseId === id).map((c) => [c.skill, c]));
  renderVerseDetail(root, {
    entry, cards: mine, now: now(), editingTags,
    allThemes: Object.keys(app.library.themes ?? {}).sort(),
    allOccasions: Object.keys(app.library.occasions ?? {}).sort(),
    onBack: () => showLibrary(app),
    onToggle: async (key, value) => {
      const changes = { [key]: value };
      if (key === 'known' && value) changes.knownAt = now();
      if (key === 'focus' && value) await store.setSetting('subject', null);
      await store.updateMeta(id, changes);
      showDetail(app, id);
    },
    onNote: (text) => store.updateMeta(id, { note: text }),
    onTags: async (key, list) => { await store.updateMeta(id, { [key]: list }); showDetail(app, id, { editingTags: true }); },
    go: (tab) => go(app, tab),
  });
}

async function showPicker(app, query = '') {
  let state = { query, book: null, chapter: null, start: null, end: null, error: null, focus: false };
  const r = parseReference(query);
  if (r) {
    state = { ...state, book: r.book, chapter: r.chapter };
    if (r.segments) state = { ...state, start: r.segments[0].start, end: r.segments[0].end };
  }
  const back = () => showLibrary(app);
  renderPickerLoading(root, { onBack: back });
  let kjv;
  try {
    kjv = await loadKjv();
  } catch (err) {
    return renderPickerLoading(root, { error: err.message, onBack: back, onRetry: () => showPicker(app, query) });
  }
  const draw = (s) => {
    const ch = s.book && s.chapter ? kjv[bookIndex(s.book)]?.chapters[s.chapter - 1] : null;
    if (s.book && s.chapter && !ch) s = { ...s, chapter: null, start: null, end: null };
    else if (ch && s.end && s.end > ch.length) s = { ...s, start: null, end: null };
    renderPicker(root, {
      kjv, library: app.library, state: s,
      onState: draw,
      onBack: back,
      onOpen: async (id) => { await store.updateMeta(id, { archived: false }); showDetail(app, id); },
      onAdd: async (book, chapter, start, end) => {
        const verse = buildUserVerse(kjv, book, chapter, start, end, now());
        await store.putUserVerse(verse);
        await store.updateMeta(verse.id, { addedAt: now(), archived: false });
        await refreshLibrary(app);
        showDetail(app, verse.id);
      },
    });
  };
  draw(state);
}

// ---------------------------------------------------------------- progress

async function showProgress(app) {
  const { cards, meta, sessions } = await loadState(app);
  const entries = entriesFor(app, cards, meta).filter((e) => e.status !== 'archived');
  const done = (e) => e.status === 'held' || e.status === 'known';
  const started = (e) => e.status === 'rooted' || e.status === 'growing';
  const drill = entries.filter((e) => e.verse.track !== 'reflection');
  const books = [];
  for (const e of drill) {
    let b = books.at(-1);
    if (!b || b.book !== e.verse.book) { b = { book: e.verse.book, total: 0, done: 0, started: 0 }; books.push(b); }
    b.total++;
    if (done(e)) b.done++;
    else if (started(e)) b.started++;
  }
  const themes = Object.keys(app.library.themes ?? {}).sort().map((theme) => {
    const inTheme = drill.filter((e) => e.themes.includes(theme));
    return { theme, total: inTheme.length, done: inTheme.filter(done).length };
  });
  renderProgress(root, {
    counts: { held: drill.filter((e) => e.status === 'held').length, known: drill.filter((e) => e.status === 'known').length, growing: drill.filter(started).length },
    streak: sessionStreak(sessions, now()),
    sessions, books, themes, now: now(),
    onBook: (book) => { app.view.filters = { ...emptyFilters(), query: book }; go(app, 'library'); },
    onTheme: (theme) => { app.view.filters = { ...emptyFilters(), theme }; go(app, 'library'); },
    go: (tab) => go(app, tab),
  });
}

// ---------------------------------------------------------------- sessions

async function begin(app, plan, cards, t) {
  if (!plan.steps.length) return showToday(app);
  const verseIds = new Set(plan.steps.map((s) => s.verseId));
  const stagesBefore = {};
  const refs = {};
  for (const c of cards) if (c.skill === 'ref2text' && verseIds.has(c.verseId)) stagesBefore[c.verseId] = stageOf(c);
  for (const id of verseIds) refs[id] = app.verseById.get(id).reference;
  const active = {
    format: SESSION_FORMAT, date: dayKey(t), kind: plan.kind, startedAt: t, realStartedAt: Date.now(),
    steps: plan.steps, index: 0, xp: 0, graded: 0, gradedCorrect: 0, stagesBefore, refs,
  };
  await store.setSetting('activeSession', active);
  play(app, active, sessionStreak(await store.getSessions(), t).days);
}

// "I already know this verse": mark it, then find a verse they don't know to
// take its place, if today's allowance of new verses has room.
async function replaceKnown(app, verse, active) {
  await store.updateMeta(verse.id, { known: true, knownAt: now() });
  if (active.kind !== 'daily') return [];
  const { ctx } = await loadState(app);
  const inSession = new Set(active.steps.map((s) => s.verseId));
  ctx.settings.exclude = [...inSession];
  const pending = active.steps.slice(active.index).filter((s) => s.kind === 'build' && s.newCard && s.verseId !== verse.id).length;
  if (newVerseRoom(ctx, now()) - pending <= 0) return [];
  const [next] = nextNewVerses(ctx, 1);
  if (!next) return [];
  return [...newVerseBlock(createCard(next.id, 'ref2text', now()), next), closingStep(next.id)];
}

function play(app, active, streakDays) {
  runSession(root, {
    library: app.library,
    verseById: app.verseById,
    active,
    now,
    streakDays,
    onSave: (next) => store.setSetting('activeSession', next),
    onExit: () => showToday(app),
    onDone: (done) => finish(app, done),
    onKnown: (verse, current) => replaceKnown(app, verse, current),
  });
}

async function finish(app, done) {
  const t = now();
  await store.addSession({
    date: dayKey(t), items: done.graded, correct: done.gradedCorrect,
    durationMs: Date.now() - done.realStartedAt, xp: done.xp, kind: done.kind,
  });
  if (done.kind === 'daily' || done.kind === 'comeback') await store.setSetting('lastSessionDate', dayKey(t));
  await store.setSetting('activeSession', null);
  if (done.kind === 'graduation') {
    const subject = await store.getSetting('subject', null);
    return renderGraduationDone(root, {
      active: done,
      onGraduate: async (ids) => {
        if (subject) await store.setSetting('subject', null);
        for (const id of ids) await store.updateMeta(id, { focus: false });
        showToday(app);
      },
      onKeep: async (ready) => {
        if (!subject) for (const id of ready) await store.updateMeta(id, { focus: false });
        showToday(app);
      },
    });
  }
  const metaById = new Map((await store.getMeta()).map((m) => [m.verseId, m]));
  const themeOf = (id) => { const v = app.verseById.get(id); return v ? flowerTheme(themesOf(v, metaById.get(id))) : 'none'; };
  renderSessionDone(root, { active: done, themeOf, onHome: () => showToday(app) });
}

async function start() {
  try {
    const res = await fetch('./data/library.json');
    if (!res.ok) throw new Error(`could not load data/library.json (HTTP ${res.status}). Check that the data folder was uploaded next to index.html.`);
    const base = await res.json();
    await store.open();
    const app = { base, baseIds: new Set(base.verses.map((v) => v.id)), normCache: new Map(), view: { tab: 'today' } };
    await refreshLibrary(app);
    await showToday(app);
  } catch (err) {
    console.error(err);
    root.replaceChildren();
    const p = document.createElement('p');
    p.className = 'fatal';
    p.textContent = `The app could not start: ${err.message}`;
    root.append(p);
  }
}

start();
