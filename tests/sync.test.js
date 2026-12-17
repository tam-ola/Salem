import { test, assert, equal } from './assert.js';
import * as store from '../src/store.js';
import { mergeRecords, createSync, keyOf } from '../src/sync.js';

const G = 'account sync';

// A stand-in for Firestore: records kept in memory, per store.
function fakeRemote(initial = {}) {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, new Map(v.map((r) => [keyOf(k, r), r]))]));
  return {
    data,
    async getAll(name) { return [...(data.get(name)?.values() ?? [])]; },
    async putMany(name, records) {
      if (!data.has(name)) data.set(name, new Map());
      for (const r of records) data.get(name).set(keyOf(name, r), structuredClone(r));
    },
  };
}

async function freshDevice() {
  await store.open({ name: 'verses-test' });
  await store.clearAll();
}

test(G, 'merge: newest copy of each record wins, both ways', () => {
  const local = [{ id: 'a', v: 1, _updated: 10 }, { id: 'b', v: 1, _updated: 30 }, { id: 'c', v: 1, _updated: 5 }];
  const remote = [{ id: 'a', v: 2, _updated: 20 }, { id: 'b', v: 2, _updated: 25 }, { id: 'd', v: 2, _updated: 1 }];
  const { toLocal, toRemote } = mergeRecords('cards', local, remote);
  equal(toLocal.map((r) => r.id).sort(), ['a', 'd']);
  equal(toRemote.map((r) => r.id).sort(), ['b', 'c']);
});

test(G, 'device-only settings never go to the account', () => {
  const local = [{ key: 'activeSession', value: {}, _updated: 9 }, { key: 'textScale', value: 1.15, _updated: 9 }, { key: 'accountUid', value: 'x', _updated: 9 }];
  equal(mergeRecords('settings', local, []).toRemote.map((r) => r.key), ['textScale']);
});

test(G, 'first sign-in: progress made before signing in is kept and uploaded', async () => {
  await freshDevice();
  await store.putCards([{ id: 'psa-16-1:ref2text', verseId: 'psa-16-1', skill: 'ref2text', state: 'review', interval: 3 }]);
  await store.updateMeta('psa-16-1', { note: 'private' });
  await store.addSession({ date: '2026-12-01', items: 4, correct: 4 });
  const remote = fakeRemote();
  const sync = createSync(remote, { delayMs: 0 });
  await sync.start();
  equal([...remote.data.get('cards').keys()], ['psa-16-1:ref2text']);
  equal(remote.data.get('verseMeta').get('psa-16-1').note, 'private');
  equal(remote.data.get('sessions').size, 1, 'session uploaded with an id');
  sync.stop();
});

test(G, 'a new device: signing in brings everything down', async () => {
  await freshDevice();
  const remote = fakeRemote({
    cards: [{ id: 'jhn-3-16:ref2text', verseId: 'jhn-3-16', skill: 'ref2text', state: 'review', interval: 35, _updated: 50 }],
    userVerses: [{ id: 'mic-7-18', reference: 'Micah 7:18', _updated: 40 }],
    settings: [{ key: 'introDone', value: true, _updated: 40 }],
  });
  const sync = createSync(remote, { delayMs: 0 });
  await sync.start();
  equal((await store.getCards()).map((c) => c.id), ['jhn-3-16:ref2text']);
  equal((await store.getUserVerses()).map((v) => v.id), ['mic-7-18']);
  equal(await store.getSetting('introDone', false), true);
  sync.stop();
});

test(G, 'after signing in, every change is sent to the account', async () => {
  await freshDevice();
  const remote = fakeRemote();
  const sync = createSync(remote, { delayMs: 0 });
  await sync.start();
  await store.updateMeta('psa-23-1', { known: true });
  await store.setSetting('activeSession', { index: 3 }); // device only
  await sync.flush();
  await new Promise((r) => setTimeout(r, 20));
  await sync.flush();
  assert(remote.data.get('verseMeta')?.get('psa-23-1')?.known, 'known flag reached the account');
  assert(!remote.data.get('settings')?.has('activeSession'), 'session in progress stays on the device');
  sync.stop();
});

test(G, 'two devices: the later change wins, nothing is lost', async () => {
  await freshDevice();
  await store.putAll('verseMeta', [{ verseId: 'a', note: 'old', _updated: 100 }, { verseId: 'b', note: 'mine', _updated: 300 }], { fromSync: true });
  const remote = fakeRemote({ verseMeta: [{ verseId: 'a', note: 'newer', _updated: 200 }, { verseId: 'b', note: 'stale', _updated: 150 }, { verseId: 'c', note: 'only there', _updated: 10 }] });
  const sync = createSync(remote, { delayMs: 0 });
  await sync.start();
  const meta = Object.fromEntries((await store.getMeta()).map((m) => [m.verseId, m.note]));
  equal(meta, { a: 'newer', b: 'mine', c: 'only there' });
  equal(remote.data.get('verseMeta').get('b').note, 'mine');
  sync.stop();
  await store.clearAll();
});
