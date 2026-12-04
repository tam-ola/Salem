// A session: a list of steps, one at a time. The main button sits in the same
// place for every step. Each answer is saved as it is given, so leaving
// mid-session loses nothing. See SPEC.md §4.5, §11.

import { el } from './text.js';
import * as icons from './icons.js';
import * as store from '../store.js';
import { answerCard, retirements } from '../scheduler.js';
import { withRepeat, replaceVerse } from '../sessionplan.js';
import { stageOf, STAGES } from '../progress.js';
import * as meet from '../exercises/meet.js';
import * as phrases from '../exercises/phrases.js';
import * as wordbank from '../exercises/wordbank.js';
import * as blanks from '../exercises/blanks.js';
import * as refchoice from '../exercises/refchoice.js';
import * as typecold from '../exercises/typecold.js';
import * as firstletter from '../exercises/firstletter.js';
import * as reftype from '../exercises/reftype.js';
import * as matchup from '../exercises/matchup.js';
import { flowerSvg, sparrowSvg, leafBurst } from './garden.js';
import { chime } from './sound.js';

const POINTS = { first: 10, practice: 5, hint: 2 };

function mountStep(step, body, opts) {
  if (step.kind === 'meet') return meet.mount(body, opts);
  if (step.kind === 'phrases') return phrases.mount(body, opts);
  if (step.kind === 'build') return wordbank.mount(body, opts);
  if (step.kind === 'blanks') return blanks.mount(body, { ...opts, ratio: step.ratio ?? 0.3 });
  if (step.kind === 'typecold') return typecold.mount(body, opts);
  if (step.kind === 'firstletter') return firstletter.mount(body, opts);
  if (step.kind === 'reftype') return reftype.mount(body, opts);
  if (step.kind === 'matchup') return matchup.mount(body, { ...opts, verses: step.verseIds.map((id) => opts.verseById.get(id)).filter(Boolean) });
  return refchoice.mount(body, { ...opts, mode: step.kind });
}

const hasHint = (kind) => kind === 'build' || kind === 'blanks' || kind === 'reftype';
const hasGiveUp = (kind) => hasHint(kind) || kind === 'typecold' || kind === 'firstletter';

export async function runSession(root, ctx) {
  const { library, verseById, now, onSave, onExit, onDone, onKnown, streakDays } = ctx;
  let active = ctx.active;
  const step = active.steps[active.index];
  if (!step) return onDone(active);

  const verse = verseById.get(step.verseId);
  const card = step.graded ? step.newCard ?? (await store.get('cards', step.cardId)) : null;
  if (!verse || (step.graded && !card)) {
    active = { ...active, index: active.index + 1 };
    await onSave(active);
    return runSession(root, { ...ctx, active });
  }

  const done = active.index;
  const total = active.steps.length;
  const bar = el('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Session progress', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(done) },
    el('i', { style: `width:${Math.round((done / total) * 100)}%` }));
  const leave = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Leave session (progress is kept)', onclick: onExit }, icons.close());
  const topbar = el('header', { class: 'topbar' }, leave, bar, streakDays ? el('span', { class: 'mini', title: 'Days watered' }, icons.drop(14), String(streakDays)) : null);

  const body = el('section', { class: 'exercise', 'aria-live': 'polite' });
  const sheet = el('div', { class: 'sheet', role: 'status' });
  const hintBtn = step.kind === 'reftype'
    ? el('button', { class: 'ghost', type: 'button' }, icons.bulb(), 'Clue ', el('span', { class: 'cost' }, `−${POINTS.hint}`))
    : el('button', { class: 'ghost', type: 'button' }, icons.bulb(), 'Hint ', el('span', { class: 'cost' }, 'the sparrow brings it'));
  const idkBtn = el('button', { class: 'ghost plain', type: 'button' }, 'I don’t know it yet');
  const cancelBtn = el('button', { class: 'ghost', type: 'button', hidden: true }, 'Not yet, keep practising');
  const helpers = el('div', { class: 'helpers' }, hintBtn, idkBtn, cancelBtn);
  const primary = el('button', { class: 'btn', type: 'button', disabled: true }, 'Check');
  // "I already know this verse": takes it out of practice; a new verse takes
  // its place when today's allowance has room. Not offered in a graduation check.
  const knownBtn = active.kind === 'graduation' || active.kind === 'extra' || step.kind === 'matchup' ? null
    : el('button', { class: 'known-link', type: 'button' }, icons.check(16), 'I already know this verse');
  root.replaceChildren(el('div', { class: 'screen session' }, topbar, el('main', { class: 'scroll' }, body, knownBtn), sheet, el('footer', { class: 'actions' }, helpers, primary)));

  let mode = 'check'; // 'check' | 'continue' | 'meet'
  let finished = null;
  const startedAt = performance.now();
  const ex = mountStep(step, body, {
    verse, library, verseById, seed: `${verse.id}:${card?.reps ?? 0}:${step.id}`,
    onReady: (ready) => { if (mode === 'check') primary.disabled = !ready; },
  });

  const showHelpers = () => {
    hintBtn.hidden = !hasHint(step.kind);
    idkBtn.hidden = !hasGiveUp(step.kind);
    cancelBtn.hidden = true;
    helpers.classList.toggle('hidden', !hasGiveUp(step.kind));
  };
  showHelpers();
  if (step.kind === 'meet') { mode = 'meet'; primary.disabled = false; primary.textContent = ex.label(); }

  function showSheet({ kind, title, body: content }) {
    sheet.className = `sheet ${kind}`;
    root.firstChild.classList.add('sheet-open');
    sheet.replaceChildren(el('h3', {}, title), typeof content === 'string' ? el('p', {}, content) : content);
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('show')));
    if (kind === 'ok') {
      try { navigator.vibrate?.(12); } catch { /* not supported */ }
      leafBurst(body.querySelector('.answer, .blanks-text, .cue, .match, .verse') ?? body);
      chime('correct');
    }
  }
  function hideSheet() { sheet.className = 'sheet'; sheet.replaceChildren(); root.firstChild.classList.remove('sheet-open'); }

  async function settle(result, gaveUp = false) {
    showSheet(result.sheet);
    mode = 'continue';
    helpers.classList.add('hidden');
    primary.textContent = 'Continue';
    primary.disabled = true; // until the answer is saved
    if (result.final) finished = await record(result.correct, gaveUp);
    primary.disabled = false;
    primary.focus({ preventScroll: true });
  }

  hintBtn.onclick = () => { if (mode === 'check') { ex.hint?.(); chime('hint'); } };
  idkBtn.onclick = () => { if (mode === 'check' && ex.giveUp) settle(ex.giveUp(), true); };

  let before = null; // what to restore if the known confirmation is cancelled
  if (knownBtn) knownBtn.onclick = () => {
    if (mode === 'confirm' || (mode === 'continue' && !finished)) return;
    before = { mode, label: primary.textContent, disabled: primary.disabled };
    mode = 'confirm';
    showSheet({ kind: 'info', title: `Mark ${verse.reference} as known?`, body: 'It leaves your practice, and a verse you don’t know yet takes its place. You can put it back from the library at any time.' });
    hintBtn.hidden = true; idkBtn.hidden = true; cancelBtn.hidden = false;
    helpers.classList.remove('hidden');
    primary.textContent = 'Yes, I know it';
    primary.disabled = false;
  };
  cancelBtn.onclick = () => {
    hideSheet();
    mode = before.mode;
    primary.textContent = before.label;
    primary.disabled = before.disabled;
    showHelpers();
  };

  primary.onclick = async () => {
    if (mode === 'confirm') {
      primary.disabled = true;
      const replacement = await onKnown(verse, active);
      const base = finished ?? active;
      const index = finished ? finished.index : active.index;
      const refs = { ...base.refs };
      for (const r of replacement) refs[r.verseId] = verseById.get(r.verseId)?.reference ?? r.verseId;
      const next = { ...base, index, refs, steps: replaceVerse(base.steps, index, verse.id, replacement), known: [...(base.known ?? []), verse.id] };
      await onSave(next);
      return runSession(root, { ...ctx, active: next });
    }
    if (mode === 'meet') {
      if (!ex.press()) { primary.textContent = ex.label(); return; }
      finished = await record(true, false);
      return runSession(root, { ...ctx, active: finished });
    }
    if (mode === 'check') return settle(ex.check());
    if (!finished && ex.next()) {
      hideSheet();
      mode = 'check';
      primary.textContent = 'Check';
      primary.disabled = true;
      showHelpers();
      return;
    }
    runSession(root, { ...ctx, active: finished });
  };

  async function record(correct, gaveUp) {
    const hints = ex.hints ?? 0;
    // Help with more than half the words is not recall yet.
    const recalled = correct && !gaveUp && hints * 2 <= (ex.wordCount ?? Infinity);
    let next = { ...active, index: active.index + 1 };
    if (step.kind !== 'meet') {
      const base = step.graded && step.repeatOf == null ? POINTS.first : POINTS.practice;
      next.xp += recalled ? Math.max(0, base - hints * POINTS.hint) : 0;
    }
    if (step.graduation) {
      // A graduation check only ever helps: a pass sets the interval properly,
      // a miss leaves the schedule as it was.
      next.results = { ...(next.results ?? {}), [verse.id]: recalled };
      next.graded += 1;
      next.gradedCorrect += recalled ? 1 : 0;
      if (recalled) await store.putCards([answerCard(card, { correct: true, span: verse.verse_span }, now())]);
      active = next;
      await onSave(next);
      return next;
    }
    if (step.graded) {
      const updated = answerCard(card, {
        correct: recalled,
        durationMs: hints ? Infinity : performance.now() - startedAt,
        span: verse.verse_span,
      }, now());
      await store.putCards([updated]);
      const retire = retirements(await store.getCards());
      if (retire.length) await store.putCards(retire);
      next.graded += 1;
      next.gradedCorrect += recalled ? 1 : 0;
    }
    if (!recalled && step.kind !== 'meet' && step.kind !== 'phrases') next.steps = withRepeat(next.steps, step);
    active = next;
    await onSave(next);
    return next;
  }
}

const STAGE_WORDS = ['planted', 'put down roots', 'is growing', 'is in flower'];

export async function renderSessionDone(root, { active, themeOf, onHome }) {
  const cards = await store.getCards();
  const byVerse = new Map(cards.filter((c) => c.skill === 'ref2text').map((c) => [c.verseId, c]));
  const grew = [...new Set(active.steps.flatMap((s) => s.verseIds ?? [s.verseId]))]
    .map((id) => ({ id, before: active.stagesBefore?.[id] ?? -1, after: stageOf(byVerse.get(id)), card: byVerse.get(id) }))
    .filter((g) => g.card && g.after > g.before)
    .sort((a, b) => b.after - a.after)
    .slice(0, 4);
  const minutes = Math.max(1, Math.round((Date.now() - active.realStartedAt) / 60000));
  const petals = el('div', { class: 'petals', 'aria-hidden': 'true' });
  for (let i = 0; i < 14; i++) petals.append(el('i', { class: `petal t${i % 4}`, style: `left:${(i * 29) % 100}%;animation-delay:${((i * 0.31) % 4).toFixed(2)}s;animation-duration:${(3.5 + (i % 4) * 0.6).toFixed(1)}s` }));
  const hero = grew[0];
  const heroTheme = hero ? themeOf(hero.id) : 'none';
  const title = active.kind === 'comeback' ? 'Check-in complete' : 'Session complete';
  const lead = active.kind === 'extra'
    ? 'Practice only. Your schedule is unchanged.'
    : hero ? `${verseRef(active, hero.id)} ${STAGE_WORDS[hero.after]}.` : 'Your garden is watered for today.';
  const singer = sparrowSvg(68);
  singer.append(el('span', { class: 'note n1', 'aria-hidden': 'true' }, '♪'), el('span', { class: 'note n2', 'aria-hidden': 'true' }, '♫'));
  const main = el('main', { class: 'scroll done' }, petals,
    el('div', { class: 'done-hero' }, flowerSvg(heroTheme, hero ? Math.max(1, hero.after) : 3, 84, { sway: false, grow: true }), singer),
    el('h1', { class: 'display' }, title),
    el('p', { class: 'muted' }, lead),
    el('div', { class: 'stats' },
      stat(active.graded ? `${active.gradedCorrect}/${active.graded}` : '—', 'first try'),
      stat(`+${active.xp}`, 'points'),
      stat(`${minutes} min`, 'time')),
    grew.length ? el('div', { class: 'grew' }, ...grew.map((g) => el('div', {}, flowerSvg(themeOf(g.id), g.after, 22, { sway: false }), el('b', { class: 'serif' }, verseRef(active, g.id)), el('span', { class: 'muted' }, STAGES[g.after])))) : null,
    el('p', { class: 'speech' }, active.kind === 'extra' ? 'Nice to see you again.' : 'Same time tomorrow? I’ll be on the fence.'));
  root.replaceChildren(el('div', { class: 'screen' }, main, el('footer', { class: 'actions' }, el('div', { class: 'helpers hidden' }), el('button', { class: 'btn', type: 'button', onclick: onHome }, 'Done'))));
  chime('done');
}

const verseRef = (active, id) => active.refs?.[id] ?? id;
const stat = (value, label) => el('div', {}, el('b', {}, value), el('span', {}, label));


// After a focus graduation check: who is ready, who is not, and a choice.
export function renderGraduationDone(root, { active, onGraduate, onKeep }) {
  const results = Object.entries(active.results ?? {});
  const ready = results.filter(([, ok]) => ok).map(([id]) => id);
  const notReady = results.filter(([, ok]) => !ok).map(([id]) => id);
  const row = (id, ok) => el('div', {}, ok ? icons.plant(3, 30) : icons.plant(1, 30), el('b', { class: 'serif' }, verseRef(active, id)), el('span', { class: 'muted' }, ok ? 'ready' : 'not yet'));
  const lead = !notReady.length ? 'Every focused verse is ready. They go back into your normal practice.'
    : ready.length ? `${ready.length} ready, ${notReady.length} not yet. The ready ones leave focus now.`
      : 'None of these are ready yet. Keep focusing, or graduate them anyway.';
  const main = el('main', { class: 'scroll done' },
    icons.plant(notReady.length ? 2 : 3, 110),
    el('h1', { class: 'display' }, 'Focus check'),
    el('p', { class: 'muted' }, lead),
    el('div', { class: 'grew' }, ...ready.map((id) => row(id, true)), ...notReady.map((id) => row(id, false))));
  const helpers = el('div', { class: `helpers ${notReady.length ? '' : 'hidden'}` },
    el('button', { class: 'ghost', type: 'button', onclick: () => onGraduate([...ready, ...notReady]) }, 'Graduate them all anyway'));
  const primary = notReady.length
    ? el('button', { class: 'btn', type: 'button', onclick: () => onKeep(ready) }, 'Keep focusing on the rest')
    : el('button', { class: 'btn', type: 'button', onclick: () => onGraduate(ready) }, 'Done');
  root.replaceChildren(el('div', { class: 'screen' }, main, el('footer', { class: 'actions' }, helpers, primary)));
}
