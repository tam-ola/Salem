// The welcome shown each time the app opens (after the first-time intro): a
// greeting under the sky for the time of day, a word from the sparrow, and the
// garden. Tap anywhere to go on. Never mentions anything missed.

import { el } from './text.js';
import { gardenScene, timeOfDay } from './garden.js';

const GREETING = { morning: 'Good morning', day: 'Good afternoon', dusk: 'Good evening', night: 'Good evening' };

function sparrowLine({ newCount, comeback, practice, wateredToday }) {
  if (comeback) return 'Welcome back. Let’s see what stuck.';
  if (wateredToday) return 'Already watered today. Come and look round.';
  if (newCount === 2) return 'Two new seeds today.';
  if (newCount === 1) return 'One new seed today.';
  if (practice) return 'A few old friends to visit today.';
  return 'Everything is resting. Come and look round.';
}

export function renderWelcome(root, { now, streak, plan, plants, onContinue }) {
  const time = timeOfDay(now);
  const watered = streak.wateredToday;
  const line = streak.days > 1 ? `${streak.days} days watered${watered ? ', and it’s raining on your garden' : ''}.` : watered ? 'It’s raining on your garden.' : 'Your garden is waiting.';
  const screen = el('div', { class: `screen welcome ${time}`, role: 'button', tabindex: '0', 'aria-label': 'Continue to today' },
    gardenScene({ time, rain: watered, plants, height: 790, plantSize: 50, full: true }),
    el('div', { class: 'welcome-copy' },
      el('h1', { class: 'welcome-title' }, GREETING[time]),
      el('p', { class: 'welcome-line' }, line),
      el('p', { class: 'speech' }, sparrowLine({ newCount: plan.newRefs.length, comeback: plan.kind === 'comeback', practice: plan.practice, wateredToday: watered }))),
    el('p', { class: 'tapnote' }, 'Tap to begin'));
  let done = false;
  const go = () => { if (!done) { done = true; onContinue(); } };
  screen.addEventListener('click', go);
  screen.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  root.replaceChildren(screen);
  screen.focus({ preventScroll: true });
}
