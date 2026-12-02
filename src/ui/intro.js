// The three-screen introduction, shown once on first visit.

import { el } from './text.js';
import * as icons from './icons.js';

export function renderIntro(root, { firsts, onFinish, onSkip }) {
  let page = 0;

  const dots = () => el('div', { class: 'dots', 'aria-hidden': 'true' }, ...[0, 1, 2].map((i) => el('i', { class: i === page ? 'on' : '' })));

  function draw() {
    let content;
    let label;
    let secondary = null;
    if (page === 0) {
      content = el('div', { class: 'intro-hero' }, icons.plant(3, 132), el('h1', { class: 'wordmark' }, 'Verses'),
        el('p', { class: 'muted intro-lead' }, 'Learn the King James Bible by heart, a few minutes a day.'));
      label = 'Get started';
      secondary = el('button', { class: 'ghost plain', type: 'button', onclick: onSkip }, 'Skip the introduction');
    } else if (page === 1) {
      const item = (icon, title, text) => el('div', {}, el('span', { class: 'ic' }, icon), el('div', {}, el('h3', {}, title), el('p', {}, text)));
      content = el('div', { class: 'stack' },
        el('span', { class: 'eyebrow' }, 'How it works'),
        el('h1', { class: 'display' }, 'Short sessions. Verses that stay.'),
        el('div', { class: 'steps3' },
          item(icons.eye(), 'Meet a verse', 'Read it phrase by phrase, see what it means and where it sits in the Bible.'),
          item(icons.puzzle(), 'Build it', 'Put the words back together. Stuck? Take a hint, or say you don’t know it yet.'),
          item(icons.plant(2, 30), 'Watch it grow', 'Each verse comes back just before you would forget it, and grows from seed to flower.')),
        el('p', { class: 'muted small' }, 'At most two new verses a day, so it never piles up.'));
      label = 'Next';
    } else {
      const item = (icon, title, text) => el('div', {}, el('span', { class: 'ic' }, icon), el('div', {}, el('h3', {}, title), el('p', {}, text)));
      content = el('div', { class: 'stack' },
        el('span', { class: 'eyebrow' }, 'Your first verses'),
        el('h1', { class: 'display' }, 'Your verses and the classics, together'),
        el('div', { class: 'steps3' },
          item(icons.book(), 'Mixed as you go', `New verses take turns: one from your own lists, then one of the verses most Christians learn first. You start with ${firsts.starter} and ${firsts.classic}.`),
          item(icons.check(22), 'Already know one?', 'Tap “I already know this verse” and a verse you don’t know takes its place.'),
          item(icons.plus(22), 'Add your own', 'Any verse in the Bible can be added from the library.')));
      label = 'Start my first session';
    }
    const primary = el('button', { class: 'btn', type: 'button', onclick: () => (page < 2 ? (page++, draw()) : onFinish()) }, label);
    root.replaceChildren(el('div', { class: 'screen' },
      el('main', { class: 'scroll intro' }, content, dots()),
      el('footer', { class: 'actions' }, el('div', { class: `helpers ${secondary ? '' : 'hidden'}` }, secondary), primary)));
  }
  draw();
}
