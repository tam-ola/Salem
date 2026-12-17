// App entry: load data, open storage, route between screens.

import * as store from './store.js';
import {
  makeContext, assembleSession, assembleExtraPractice, assembleGraduation, isHeld, dayKey, DAY, SKILLS,
  nextNewVerses, newVerseRoom, createCard, assembleTest, SNOOZE_DAYS,
} from './scheduler.js';
import { renderRefresh } from './ui/refresh.js';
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
import { runSession, renderSessionDone, renderGraduationDone, renderTestDone } from './ui/session.js';
import { renderWelcome } from './ui/welcome.js';
import { flowerTheme, timeOfDay } from './ui/garden.js';
import { setSound } from './ui/sound.js';
import { renderChooser } from './ui/chooser.js';
import { renderReadThrough, weeklyLongRead } from './ui/readthrough.js';
import { accountCard, renderSignIn } from './ui/account.js';
import { projectSteps } from './sessionplan.js';
import { newVerseOrder } from './scheduler.js';
import { createSync } from './sync.js';
import { firebaseConfig } from './cloud-config.js';
import * as cloud from './cloud.js';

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
  const drillable = (v) => v.track !== 'reflection' && !metaById.get(v.id)?.archived && !metaById.get(v.id)?.known && !metaById.get(v.id)?.shelved;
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
  const ctx = makeContext({ library: app.library, cards, meta, settings: { skills: SKILLS, focusIds: focus.ids, now: now() } });
  return { cards, meta, settings, sessions, ctx, focus };
}

function entriesFor(app, cards, meta) {
  const metaById = new Map(meta.map((m) => [m.verseId, m]));
  const cardByVerse = new Map(cards.filter((c) => c.skill === 'ref2text').map((c) => [c.verseId, c]));
  return app.library.verses.map((verse) => {
    const m = metaById.get(verse.id);
    const card = cardByVerse.get(verse.id);
    const stage = stageOf(card);
    const status = m?.archived ? 'archived' : m?.known ? 'known' : m?.shelved ? 'past' : !card || card.state === 'new' ? 'new' : ['new', 'rooted', 'growing', 'held'][stage];
    let norm = app.normCache.get(verse.id);
    if (norm == null) { norm = normalizeText(verse.text); app.normCache.set(verse.id, norm); }
    return { verse, meta: m, card, stage, status, focus: !!m?.focus, themes: themesOf(verse, m), occasions: occasionsOf(verse, m), addedAt: verse.added_at ?? card?.introducedAt ?? 0, norm };
  });
}

// Extra practice and long-read projects do not count toward the streak (§6.3).
const sessionStreak = (sessions, t) => streak(sessions.filter((s) => s.kind !== 'extra' && s.kind !== 'project').map((s) => s.date), t);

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

  // This week's long read stays the same all week (§6.1).
  const week = Math.floor((t - new Date(2024, 0, 1).getTime()) / (7 * DAY));
  const weekly = await store.getSetting('weeklyRead', null);
  let longRead = weekly?.week === week ? app.verseById.get(weekly.id) : null;
  if (!longRead) {
    longRead = weeklyLongRead(app.library, metaById, t);
    if (longRead) await store.setSetting('weeklyRead', { week, id: longRead.id });
  }
  const weekStart = new Date(2024, 0, 1).getTime() + week * 7 * DAY; // weeks start on Monday
  const readThisWeek = !!longRead && (metaById.get(longRead.id)?.readAt ?? []).some((r) => r >= weekStart);
  const projects = meta.filter((m) => m.project && !m.project.doneAt && app.verseById.has(m.verseId)).map((m) => {
    const v = app.verseById.get(m.verseId);
    return { id: v.id, reference: v.reference, phrase: m.project.phrase, phrases: v.chunks.length };
  });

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
    longRead: longRead ? { reference: longRead.reference, verses: longRead.verse_span, read: readThisWeek } : null,
    projects,
    lessonCount: ref2text.filter((c) => !metaById.get(c.verseId)?.known && !metaById.get(c.verseId)?.shelved).length,
    pastCount: ref2text.filter((c) => metaById.get(c.verseId)?.shelved && c.state !== 'new').length,
    onRefresh: () => showRefresh(app),
    onTest: () => begin(app, planFor(app, assembleTest(ctx)), cards, t),
    onLongRead: () => showRead(app, longRead.id, () => showToday(app)),
    onProject: (id) => beginProject(app, id),
    go: (tab) => go(app, tab),
  });
}

async function stopFocus(app, ids) {
  await store.setSetting('subject', null);
  for (const id of ids) await store.updateMeta(id, { focus: false });
}

function showIntro(app) {
  renderIntro(root, {
    canSignIn: cloudReady(app),
    onSignIn: () => showSignIn(app, { back: () => showIntro(app) }),
    onSkip: async () => { await store.setSetting('introDone', true); showToday(app); },
    onPopular: () => startFirstSession(app),
    onChoose: () => showChooser(app, { query: '', selected: [], focus: false }),
  });
}

async function startFirstSession(app) {
  await store.setSetting('introDone', true);
  const { cards, ctx } = await loadState(app);
  const t = now();
  begin(app, planFor(app, assembleSession(ctx, t, { seed: `${dayKey(t)}#intro` }), cards), cards, t);
}

// Choose the verses to start with (§20).
async function showChooser(app, state) {
  // Renders can overlap (typing, tapping); only the latest one may draw.
  const ticket = (app.chooserTicket = (app.chooserTicket ?? 0) + 1);
  app.chooserMeta ??= await store.getMeta();
  if (ticket !== app.chooserTicket) return;
  const meta = app.chooserMeta;
  const metaById = new Map(meta.map((m) => [m.verseId, m]));
  const drillable = app.library.verses.filter((v) => v.track !== 'reflection' && !metaById.get(v.id)?.archived);
  const ok = new Set(drillable.map((v) => v.id));
  const suggested = newVerseOrder(app.library).filter((id) => ok.has(id)).slice(0, 30).map((id) => app.verseById.get(id));
  renderChooser(root, {
    verses: drillable, suggested, state,
    onState: (next) => showChooser(app, next),
    onBack: () => showIntro(app),
    onAddFromBible: (q) => showPicker(app, q, {
      onBack: () => showChooser(app, state),
      onDone: (id) => showChooser(app, { ...state, selected: state.selected.includes(id) ? state.selected : [...state.selected, id] }),
    }),
    onStart: async (ids) => {
      app.chooserMeta = null;
      const t = now();
      for (const [i, id] of ids.entries()) await store.updateMeta(id, { chosen: true, chosenAt: t + i, archived: false });
      startFirstSession(app);
    },
  });
}

async function showYou(app) {
  const settings = await readSettings();
  applyAppearance(settings);
  renderSettings(root, {
    settings: { ...settings, signedIn: !!app.cloud.user },
    sample: app.verseById.get(app.library.starter_path[0])?.text,
    degraded: store.isDegraded(),
    account: accountCard({
      ...app.cloud, configured: !!firebaseConfig, ready: cloudReady(app),
      onSend: (email, error) => sendLink(app, email, error, () => showYou(app)),
      onSignOut: () => signOut(app),
    }),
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
    onRead: () => showRead(app, id, () => showDetail(app, id)),
    onTags: async (key, list) => { await store.updateMeta(id, { [key]: list }); showDetail(app, id, { editingTags: true }); },
    go: (tab) => go(app, tab),
  });
}

async function showPicker(app, query = '', { onBack = null, onDone = null } = {}) {
  let state = { query, book: null, chapter: null, start: null, end: null, error: null, focus: false };
  const r = parseReference(query);
  if (r) {
    state = { ...state, book: r.book, chapter: r.chapter };
    if (r.segments) state = { ...state, start: r.segments[0].start, end: r.segments[0].end };
  }
  const back = onBack ?? (() => showLibrary(app));
  const done = onDone ?? ((id) => showDetail(app, id));
  renderPickerLoading(root, { onBack: back });
  let kjv;
  try {
    kjv = await loadKjv();
  } catch (err) {
    return renderPickerLoading(root, { error: err.message, onBack: back, onRetry: () => showPicker(app, query, { onBack, onDone }) });
  }
  const draw = (s) => {
    const ch = s.book && s.chapter ? kjv[bookIndex(s.book)]?.chapters[s.chapter - 1] : null;
    if (s.book && s.chapter && !ch) s = { ...s, chapter: null, start: null, end: null };
    else if (ch && s.end && s.end > ch.length) s = { ...s, start: null, end: null };
    renderPicker(root, {
      kjv, library: app.library, state: s,
      onState: draw,
      onBack: back,
      onOpen: async (id) => { await store.updateMeta(id, { archived: false }); done(id); },
      onAdd: async (book, chapter, start, end) => {
        const verse = buildUserVerse(kjv, book, chapter, start, end, now());
        await store.putUserVerse(verse);
        await store.updateMeta(verse.id, { addedAt: now(), archived: false });
        await refreshLibrary(app);
        done(verse.id);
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
  const reads = meta.filter((m) => m.readAt?.length && app.verseById.get(m.verseId)?.track === 'reflection').length;
  const learningProjects = meta.filter((m) => m.project && !m.project.doneAt).length;
  renderProgress(root, {
    longReads: { read: reads, learning: learningProjects, total: app.library.verses.filter((v) => v.track === 'reflection').length },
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
  for (const st of plan.steps) refs[st.verseId] ??= (app.verseById.get(st.verseId) ?? st.verse)?.reference ?? st.verseId;
  const active = {
    format: SESSION_FORMAT, date: dayKey(t), kind: plan.kind, startedAt: t, realStartedAt: Date.now(),
    steps: plan.steps, index: 0, xp: 0, graded: 0, gradedCorrect: 0, stagesBefore, refs, projectId: plan.projectId ?? null,
  };
  await store.setSetting('activeSession', active);
  play(app, active, sessionStreak(await store.getSessions(), t).days);
}

// "I already know this verse": mark it, then find a verse they don't know to
// take its place, if today's allowance of new verses has room.
async function replaceKnown(app, verse, active, swap = 'known') {
  if (swap === 'later') await store.updateMeta(verse.id, { snoozedUntil: now() + SNOOZE_DAYS * DAY });
  else await store.updateMeta(verse.id, { known: true, knownAt: now() });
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
    onKnown: (verse, current, swap) => replaceKnown(app, verse, current, swap),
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
  if (done.kind === 'project') {
    const m = (await store.getMeta()).find((x) => x.verseId === done.projectId);
    const v = app.verseById.get(done.projectId);
    let lead = 'Practice saved. The same phrase comes up next time.';
    if (m?.project && v && done.projectOk) {
      const phrase = m.project.phrase + 1;
      const finished = phrase >= v.chunks.length;
      await store.updateMeta(v.id, { project: { ...m.project, phrase: Math.min(phrase, v.chunks.length), lastAt: t, ...(finished ? { doneAt: t } : {}) } });
      lead = finished ? `You have learned all of ${v.reference}. A remarkable thing.` : `Phrase ${phrase} of ${v.chunks.length} is learned. Phrase ${phrase + 1} is next time.`;
    }
    return renderSessionDone(root, { active: done, themeOf: () => 'peace', lead, onHome: () => showToday(app) });
  }
  if (done.kind === 'test') {
    for (const [id, ok] of Object.entries(done.results ?? {})) await store.updateMeta(id, { testedAt: t, lastTestOk: ok });
    return renderTestDone(root, {
      active: done,
      onBringBack: async (ids) => { for (const id of ids) await store.updateMeta(id, { shelved: false }); showToday(app); },
      onHome: () => showToday(app),
    });
  }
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

// ---------------------------------------------------------------- refresh my lesson

async function showRefresh(app) {
  const { cards, meta } = await loadState(app);
  const metaById = new Map(meta.map((m) => [m.verseId, m]));
  const current = [...new Set(cards.filter((c) => c.skill === 'ref2text' && app.verseById.has(c.verseId)).map((c) => c.verseId))]
    .filter((id) => { const m = metaById.get(id); return !m?.known && !m?.archived && !m?.shelved; });
  renderRefresh(root, {
    count: current.length,
    onCancel: () => showToday(app),
    onConfirm: async () => {
      const t = now();
      for (const id of current) await store.updateMeta(id, { shelved: true, shelvedAt: t, focus: false });
      await store.setSetting('activeSession', null);
      await store.setSetting('subject', null);
      showToday(app);
    },
  });
}

// ---------------------------------------------------------------- long reads

async function showRead(app, id, back) {
  const meta = await store.getMeta();
  const m = meta.find((x) => x.verseId === id);
  renderReadThrough(root, {
    verse: app.verseById.get(id), meta: m,
    activeProjects: meta.filter((x) => x.project && !x.project.doneAt).length,
    onBack: back,
    onRead: async () => { await store.updateMeta(id, { readAt: [...(m?.readAt ?? []), now()] }); back(); },
    onStartProject: async () => { await store.updateMeta(id, { project: { phrase: 0, startedAt: now() } }); beginProject(app, id); },
  });
}

async function beginProject(app, id) {
  const m = (await store.getMeta()).find((x) => x.verseId === id);
  const v = app.verseById.get(id);
  if (!m?.project || !v) return showToday(app);
  const steps = projectSteps(v, m.project.phrase);
  begin(app, { kind: 'project', steps, newRefs: [], practice: 0, projectId: id }, [], now());
}

// ---------------------------------------------------------------- account

const cloudReady = (app) => !!firebaseConfig && app.cloud.ready;

async function sendLink(app, email, error, redraw) {
  if (!email) { app.cloud.error = error; return redraw(); }
  app.cloud = { ...app.cloud, busy: true, error: null };
  redraw();
  try {
    await cloud.sendSignInLink(email);
    app.cloud = { ...app.cloud, busy: false, sentTo: email };
  } catch (err) {
    console.warn(err);
    app.cloud = { ...app.cloud, busy: false, error: 'The link could not be sent. Check the address and your connection, then try again.' };
  }
  redraw();
}

function showSignIn(app, { confirm = false, back = null } = {}) {
  const redraw = () => showSignIn(app, { confirm, back });
  renderSignIn(root, {
    confirm, sentTo: confirm ? null : app.cloud.sentTo, busy: app.cloud.busy, error: app.cloud.error, onBack: back,
    onSubmit: async (email, error) => {
      if (!confirm) return sendLink(app, email, error, redraw);
      if (!email) { app.cloud.error = error; return redraw(); }
      try { await cloud.completeSignIn(email); } catch (err) {
        console.warn(err);
        app.cloud.error = 'That link has expired or was already used. Ask for a new one.';
        return showSignIn(app, { back: () => showToday(app) });
      }
    },
  });
}

async function signOut(app) {
  await app.sync?.flush();
  app.sync?.stop();
  app.sync = null;
  await cloud.signOutCloud();
  await store.clearAll(); // the account keeps everything; this device forgets it
  app.cloud = { ...app.cloud, user: null, sentTo: null };
  app.welcomed = true;
  await refreshLibrary(app);
  go(app, 'today');
}

const inSession = () => !!root.querySelector('.session');

async function onSignedIn(app, user) {
  app.cloud = { ...app.cloud, user, sentTo: null, error: null, status: 'saving' };
  const previous = await store.getSetting('accountUid', null);
  // A different person signed in on this device: start from their account.
  if (previous && previous !== user.uid) await store.clearAll();
  await store.setLocal('accountUid', user.uid);
  app.sync?.stop();
  app.sync = createSync(cloud.remoteFor(user.uid), {
    onStatus: (status) => {
      app.cloud.status = navigator.onLine === false ? 'offline' : status;
      if (app.view.tab === 'you' && !inSession() && root.querySelector('.email-in, .account-status')) showYou(app);
    },
  });
  try { await app.sync.start(); } catch (err) { console.warn('Sync could not start', err); app.cloud.status = 'offline'; }
  await refreshLibrary(app);
  if (!inSession()) go(app, app.view.tab ?? 'today');
}

// Redraw whatever shows the account state once accounts have loaded (or not).
function redrawAccount(app) {
  if (inSession()) return;
  if (app.view.tab === 'you' && root.querySelector('.account-card')) showYou(app);
  else if (root.querySelector('.intro .intro-hero')) showIntro(app);
}

async function startCloud(app) {
  app.cloud.loading = true;
  try {
    await cloud.initCloud(firebaseConfig);
    app.cloud.ready = true;
  } catch (err) {
    console.warn('Accounts unavailable; carrying on with this device only', err);
    app.cloud.failed = true;
    return;
  } finally {
    app.cloud.loading = false;
    redrawAccount(app);
  }
  if (cloud.isSignInLink()) {
    const email = cloud.rememberedEmail();
    if (email) { try { await cloud.completeSignIn(email); } catch (err) { console.warn(err); } } else showSignIn(app, { confirm: true });
  }
  cloud.onUser((user) => {
    if (user) onSignedIn(app, user);
    else { app.sync?.stop(); app.sync = null; app.cloud.user = null; }
  });
}

async function start() {
  try {
    const res = await fetch('./data/library.json');
    if (!res.ok) throw new Error(`could not load data/library.json (HTTP ${res.status}). Check that the data folder was uploaded next to index.html.`);
    const base = await res.json();
    await store.open();
    const app = { base, baseIds: new Set(base.verses.map((v) => v.id)), normCache: new Map(), view: { tab: 'today' }, cloud: { ready: false, user: null, status: 'saved' } };
    await refreshLibrary(app);
    await showToday(app);
    // Accounts load after the first screen, so a slow or blocked connection
    // never stops the app from opening.
    if (firebaseConfig) startCloud(app);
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
