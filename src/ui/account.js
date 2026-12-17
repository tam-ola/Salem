// Account: sign in with an emailed link, see that progress is saved, sign out.

import { el } from './text.js';
import * as icons from './icons.js';

const STATUS = {
  saving: 'Saving to your account…',
  saved: 'Saved to your account',
  offline: 'Offline. Saved on this device; it goes to your account when you are back online.',
};

function emailForm({ email = '', busy, error, label, onSubmit }) {
  const input = el('input', { type: 'email', class: 'email-in', id: 'account-email', value: email, placeholder: 'you@example.com', autocomplete: 'email', 'aria-label': 'Email address', required: true });
  const form = el('form', { class: 'stack-sm', novalidate: true },
    input,
    error ? el('p', { class: 'warning' }, error) : null,
    el('button', { class: 'ghost', type: 'submit', disabled: busy }, busy ? 'Sending…' : label));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(v)) return onSubmit(null, 'That does not look like an email address.');
    onSubmit(v);
  });
  return form;
}

export function accountCard({ configured, ready, loading, failed, user, status, sentTo, busy, error, onSend, onSignOut }) {
  const card = el('section', { class: 'card account-card' }, el('span', { class: 'eyebrow' }, 'Your account'));
  if (!configured) {
    card.append(el('p', { class: 'muted small' }, 'Accounts are not switched on for this site yet, so progress is saved in this browser only.'));
    return card;
  }
  if (!ready) {
    card.append(el('p', { class: 'muted small' }, loading || !failed
      ? 'Connecting to accounts…'
      : 'Accounts could not load, so progress is being saved in this browser for now. Check your connection, or turn off any ad or tracker blocker for this site, then reload the page.'));
    return card;
  }
  if (user) {
    card.append(
      el('p', {}, 'Signed in as ', el('b', {}, user.email ?? 'you')),
      el('p', { class: 'account-status small' }, el('i', { class: `dot ${status === 'offline' ? 'off' : ''}`, 'aria-hidden': 'true' }), STATUS[status] ?? STATUS.saved),
      el('p', { class: 'muted small' }, 'Your verses, progress and notes are kept in your account and appear wherever you sign in. Only you can see them.'),
      el('button', { class: 'ghost plain', type: 'button', onclick: onSignOut }, 'Sign out'),
      el('p', { class: 'muted small' }, 'Signing out removes your progress from this device. It stays safe in your account.'));
    return card;
  }
  if (sentTo) {
    card.append(el('p', {}, icons.check(16), ` A sign-in link is on its way to `, el('b', {}, sentTo), '.'),
      el('p', { class: 'muted small' }, 'Open the email on this device and tap the link. It can take a minute; check spam if it does not arrive.'));
    return card;
  }
  card.append(
    el('p', {}, 'Save your progress to an account, so it is kept safe and appears on any device you sign in on.'),
    el('p', { class: 'muted small' }, 'No password: we email you a link to sign in.'),
    emailForm({ busy, error, label: 'Email me a sign-in link', onSubmit: onSend }));
  return card;
}

// Full screen: sign in from the intro, or confirm the email when the link was
// opened on a different device or browser.
export function renderSignIn(root, { confirm = false, sentTo, busy, error, onSubmit, onBack }) {
  const body = sentTo
    ? [el('p', {}, 'A sign-in link is on its way to ', el('b', {}, sentTo), '.'), el('p', { class: 'muted' }, 'Open the email on this device and tap the link. Check spam if it does not arrive within a minute or two.')]
    : [el('p', { class: 'muted' }, confirm
      ? 'To finish signing in, type the email address the link was sent to.'
      : 'Type your email and we will send you a link. Tap it to sign in; no password needed.'),
    emailForm({ busy, error, label: confirm ? 'Finish signing in' : 'Email me a sign-in link', onSubmit })];
  root.replaceChildren(el('div', { class: 'screen' }, el('main', { class: 'scroll' },
    el('div', { class: 'row2' }, onBack ? el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: onBack }, icons.back()) : el('span', { class: 'spacer' }), el('h1', { class: 'display' }, 'Sign in'), el('span', { class: 'spacer' })),
    ...body)));
}
