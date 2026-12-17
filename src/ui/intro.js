// The first-time introduction (SPEC.md §20): a welcome, how it works, then
// "Do you have verses you'd like to learn?" Yes leads to the chooser; no
// starts with well-loved verses chosen for them.

import { el } from './text.js';
import * as icons from './icons.js';
import { flowerSvg, sparrowSvg } from './garden.js';

export function renderIntro(root, { canSignIn, onSignIn, onSkip, onChoose, onPopular }) {
  let page = 0;
  let choice = null;

  const dots = () => el('div', { class: 'dots', 'aria-hidden': 'true' }, ...[0, 1, 2].map((i) => el('i', { class: i === page ? 'on' : '' })));

  function draw() {
    let content;
    let primary;
    let secondary = null;
    if (page === 0) {
      content = el('div', { class: 'intro-hero' },
        el('div', { class: 'intro-art' }, flowerSvg('trust', 3, 64), flowerSvg('praise', 3, 74), sparrowSvg(70), flowerSvg('peace', 3, 60)),
        el('h1', { class: 'wordmark' }, 'Welcome'),
        el('p', { class: 'muted intro-lead' }, 'Verses helps you learn the King James Bible by heart, a few minutes a day, and keep what you learn.'));
      primary = el('button', { class: 'btn', type: 'button', onclick: () => { page = 1; draw(); } }, 'Get started');
      secondary = canSignIn
        ? el('button', { class: 'ghost plain', type: 'button', onclick: onSignIn }, 'I already have an account')
        : el('button', { class: 'ghost plain', type: 'button', onclick: onSkip }, 'Skip the introduction');
    } else if (page === 1) {
      const item = (icon, title, text) => el('div', {}, el('span', { class: 'ic' }, icon), el('div', {}, el('h3', {}, title), el('p', {}, text)));
      content = el('div', { class: 'stack' },
        el('span', { class: 'eyebrow' }, 'How it works'),
        el('h1', { class: 'display' }, 'Short sessions. Verses that stay.'),
        el('div', { class: 'steps3' },
          item(icons.eye(), 'Meet a verse', 'Read it phrase by phrase, see what it means and where it sits in the Bible.'),
          item(icons.puzzle(), 'Build it', 'Put the words back together. Stuck? The sparrow brings a hint.'),
          item(flowerSvg('trust', 2, 22, { sway: false }), 'Watch it grow', 'Each verse comes back just before you would forget it, and grows from seed to flower.')),
        el('p', { class: 'muted small' }, 'At most two new verses a day, so it never piles up.'));
      primary = el('button', { class: 'btn', type: 'button', onclick: () => { page = 2; draw(); } }, 'Next');
    } else {
      const option = (id, title, text) => el('button', {
        class: `path ${choice === id ? 'sel' : ''}`, type: 'button', 'aria-pressed': String(choice === id),
        onclick: () => { choice = id; draw(); },
      }, el('b', {}, title), el('span', {}, text));
      content = el('div', { class: 'stack' },
        el('span', { class: 'eyebrow' }, 'Your first verses'),
        el('h1', { class: 'display' }, 'Do you have verses you’d like to learn?'),
        el('div', { class: 'paths' },
          option('choose', 'Yes, I have verses in mind', 'Choose them from the library, or find any verse in the Bible.'),
          option('popular', 'No, choose for me', 'Start with well-loved verses: a classic memory verse, then one from a hand-picked collection, in turn.')),
        el('p', { class: 'muted small' }, 'Either way, you can add or choose more verses later from the library.'));
      primary = el('button', { class: 'btn', type: 'button', disabled: !choice, onclick: () => (choice === 'choose' ? onChoose() : onPopular()) },
        choice === 'choose' ? 'Choose my verses' : 'Start my first session');
    }
    root.replaceChildren(el('div', { class: 'screen' },
      el('main', { class: 'scroll intro' }, content, dots()),
      el('footer', { class: 'actions' }, el('div', { class: `helpers ${secondary ? '' : 'hidden'}` }, secondary), primary)));
  }
  draw();
}
