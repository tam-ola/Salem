// Keeps this device and the user's account in step (SPEC.md §20). The device
// stays the working copy, so the app is as fast and as offline-capable as
// before; the account receives every change and fills in a new device.
//
// The remote is anything with:
//   getAll(storeName) -> Promise<record[]>
//   putMany(storeName, records) -> Promise<void>
// so the merge logic can be tested without a network (see tests/sync.test.js).

import * as store from './store.js';

export const SYNCED = ['cards', 'verseMeta', 'sessions', 'userVerses', 'settings'];
// Settings that belong to this device, not the account.
const LOCAL_SETTINGS = new Set(['activeSession', 'accountUid', 'lastSyncAt']);

export function keyOf(storeName, r) {
  if (storeName === 'cards' || storeName === 'userVerses') return r.id;
  if (storeName === 'verseMeta') return r.verseId;
  if (storeName === 'sessions') return r.uid;
  return r.key;
}

export const syncable = (storeName, r) => !(storeName === 'settings' && LOCAL_SETTINGS.has(r.key)) && keyOf(storeName, r) != null;

// Record by record, the copy changed most recently wins.
export function mergeRecords(storeName, local, remote) {
  const mine = new Map(local.filter((r) => syncable(storeName, r)).map((r) => [keyOf(storeName, r), r]));
  const theirs = new Map(remote.map((r) => [keyOf(storeName, r), r]));
  const toLocal = [];
  const toRemote = [];
  for (const [k, r] of theirs) {
    const l = mine.get(k);
    if (!l || (r._updated ?? 0) > (l._updated ?? 0)) toLocal.push(r);
  }
  for (const [k, l] of mine) {
    const r = theirs.get(k);
    if (!r || (l._updated ?? 0) > (r._updated ?? 0)) toRemote.push(l);
  }
  return { toLocal, toRemote };
}

// Local sessions stored before they had ids get one, once.
async function giveSessionsIds() {
  const sessions = await store.getAll('sessions');
  const missing = sessions.filter((s) => !s.uid);
  if (missing.length) await store.putAll('sessions', missing.map((s) => ({ ...s, uid: `local-${s.id}-${s.date}` })), { fromSync: true });
}

export function createSync(remote, { onStatus = () => {}, delayMs = 1500 } = {}) {
  let pending = new Map(); // storeName -> Map(key -> record)
  let timer = null;
  let stopListening = null;

  async function flush() {
    timer = null;
    const batch = pending;
    pending = new Map();
    if (!batch.size) return;
    onStatus('saving');
    try {
      for (const [name, recs] of batch) await remote.putMany(name, [...recs.values()]);
      await store.setLocal('lastSyncAt', Date.now());
      onStatus('saved');
    } catch (err) {
      console.warn('Sync failed; will retry', err);
      for (const [name, recs] of batch) for (const [k, r] of recs) {
        if (!pending.has(name)) pending.set(name, new Map());
        if (!pending.get(name).has(k)) pending.get(name).set(k, r);
      }
      onStatus('offline');
      timer = setTimeout(flush, 15000);
    }
  }

  function queue(storeName, records) {
    if (!SYNCED.includes(storeName)) return;
    for (const r of records) {
      if (!syncable(storeName, r)) continue;
      if (!pending.has(storeName)) pending.set(storeName, new Map());
      pending.get(storeName).set(keyOf(storeName, r), r);
    }
    if (pending.size && !timer) timer = setTimeout(flush, delayMs);
  }

  return {
    // Bring the account and this device together, then keep pushing changes.
    async start() {
      onStatus('saving');
      await giveSessionsIds();
      for (const name of SYNCED) {
        const [local, remoteRecs] = await Promise.all([store.getAll(name), remote.getAll(name)]);
        const { toLocal, toRemote } = mergeRecords(name, local, remoteRecs);
        if (toLocal.length) await store.putAll(name, toLocal, { fromSync: true });
        if (toRemote.length) await remote.putMany(name, toRemote);
      }
      await store.setLocal('lastSyncAt', Date.now());
      stopListening = store.onChange(queue);
      onStatus('saved');
    },
    flush,
    stop() {
      stopListening?.();
      stopListening = null;
      clearTimeout(timer);
      timer = null;
    },
  };
}
