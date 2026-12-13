import { setTimeout as sleep } from 'node:timers/promises';

const FRESH_MS = 45_000;
const MAX_AGE_MS = 30 * 60_000;

export function invalidateCatalog(cache, uid) {
  clearTimeout(cache.get(uid)?.expiry);
  cache.delete(uid);
}

function snapshot(entry, now) {
  return entry?.data && now - entry.ts < MAX_AGE_MS ? entry.data : undefined;
}

function refresh(cache, uid, fetchRows, now) {
  let entry = cache.get(uid);
  if (!entry) {
    entry = {};
    cache.set(uid, entry);
  }
  if (entry.pending) return entry.pending;
  // Deleting an entry on logout detaches it, so a late response cannot repopulate the map.
  entry.pending = Promise.resolve().then(() => fetchRows(uid, snapshot(entry, now()) || []))
    .then(({ data, retryAt, partial }) => {
      if (cache.get(uid) !== entry) return;
      if (data.some(row => row.ownerUid !== uid)) {
        throw Object.assign(Error('Dữ liệu sai tài khoản nguồn.'), { reason: 'wrong_account' });
      }
      Object.assign(entry, { data, ts: now(), retryAt, partial, failed: false });
      clearTimeout(entry.expiry);
      entry.expiry = setTimeout(() => {
        if (cache.get(uid) !== entry) return;
        delete entry.data;
        if (!entry.pending && !(entry.retryAt > now())) cache.delete(uid);
      }, MAX_AGE_MS).unref();
    }).catch(error => {
      entry.failed = true;
      if (error.retryAt) entry.retryAt = error.retryAt;
      if (error.code) entry.code = error.code;
      if (error.status === 401 || error.response?.status === 401 || error.reason === 'wrong_account') {
        if (cache.get(uid) === entry) invalidateCatalog(cache, uid);
      }
      throw error;
    }).finally(() => { delete entry.pending; });
  return entry.pending;
}

// The private and merged views share rows, never a precomputed cross-account result.
export async function readCatalog({ cache, accounts, kind, merged, fetchRows, force = false,
  preferCached = false, now = Date.now, wait = sleep }) {
  let hasPreview = preferCached && !force && accounts.some(({ uid }) => snapshot(cache.get(uid), now()));
  const failedUids = [], staleUids = [], partialUids = [];
  let retryAt = 0, code, lastError, needsRefresh = false, fetched = false, sources = 0;
  const rows = new Map();
  const shouldFetch = entry => !(entry?.retryAt > now()) &&
    (force || !entry?.data || now() - entry.ts >= FRESH_MS || Boolean(entry.retryAt));
  for (const { uid } of accounts) {
    let entry = cache.get(uid);
    if (shouldFetch(entry)) {
      if (hasPreview) needsRefresh = true;
      else {
        if (fetched && !entry?.pending) await wait(350);
        entry = cache.get(uid);
        if (shouldFetch(entry)) {
          fetched = true;
          try {
            await refresh(cache, uid, fetchRows, now);
            // On a cold merged view, render the first available list before the remaining reads.
            if (preferCached && !force && snapshot(cache.get(uid), now())) hasPreview = true;
          }
          catch (error) { lastError = error; }
        }
      }
    }
  }
  // Re-read after all awaits so a logout during another account's load takes effect.
  for (const { uid, name } of accounts) {
    const entry = cache.get(uid);
    if (entry?.retryAt > now() && entry.retryAt > retryAt) {
      retryAt = entry.retryAt;
      code = entry.code;
    }
    const data = snapshot(entry, now());
    if (!data) { failedUids.push(uid); continue; }
    sources++;
    if (entry.partial) partialUids.push(uid);
    if (entry.retryAt > now() || now() - entry.ts >= FRESH_MS || entry.failed) staleUids.push(uid);
    for (const row of data) {
      const id = kind === 'groups' ? row.grid : row.uid;
      if (!merged) { rows.set(id, row); continue; }
      const old = rows.get(id);
      const primary = !old || (!old.isAdmin && row.isAdmin) ? { ...row, ownerName: name || uid } : old;
      rows.set(id, { ...primary, ownerUids: [...new Set([...(old?.ownerUids || []), uid])] });
    }
  }
  if (!sources) {
    if (retryAt) throw Object.assign(Error('Tạm dừng cập nhật'), { status: 429, retryAt, code });
    throw lastError || Error('Danh sách tài khoản đã thay đổi. Vui lòng tải lại.');
  }
  const data = [...rows.values()];
  if (kind === 'groups') data.sort((a, b) => b.total - a.total);
  return { [kind]: data, cached: !fetched, stale: staleUids.length > 0, needsRefresh,
    failedUids, staleUids, partialUids, retryAt: retryAt || undefined };
}
