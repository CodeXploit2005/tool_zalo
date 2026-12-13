import assert from 'node:assert/strict';
import test from 'node:test';
import { readCatalog } from './catalog-cache.mjs';

function fixture() {
  const cache = new Map(), calls = [];
  let time = 0;
  const read = (uids, opts = {}) => readCatalog({
    cache, kind: 'groups', merged: uids.length > 1, accounts: uids.map(uid => ({ uid })),
    now: () => time, wait: async () => {},
    fetchRows: async uid => {
      calls.push(uid);
      return { data: [{ grid: '999', ownerUid: uid, isAdmin: uid === '222', total: calls.length }] };
    }, ...opts,
  });
  return { cache, calls, read, advance: ms => { time += ms; } };
}

test('switches and merged views reuse only their own workspace and account snapshots', async () => {
  const { read, calls } = fixture();
  for (const uid of ['111', '222', '111']) assert.equal((await read([uid])).groups[0].ownerUid, uid);
  const merged = await read(['111', '222'], { preferCached: true });
  assert.equal(merged.cached, true);
  assert.equal(merged.needsRefresh, false);
  assert.equal(merged.groups[0].ownerUid, '222');
  assert.deepEqual(merged.groups[0].ownerUids, ['111', '222']);
  assert.equal((await read(['111'])).groups[0].ownerUids, undefined);
  assert.deepEqual(calls, ['111', '222']);
  assert.equal((await read(['111'], { cache: new Map() })).cached, false);
});

test('cold merge shows the first available source, then completes without reading it twice', async () => {
  const { read, calls } = fixture();
  const accounts = Array.from({ length: 100 }, (_, i) => String(100 + i));
  const first = await read(accounts, { preferCached: true });
  assert.equal(first.needsRefresh, true);
  assert.deepEqual(calls, ['100']);
  const full = await read(accounts);
  assert.deepEqual(full.groups[0].ownerUids, accounts);
  assert.equal(full.needsRefresh, false);
  assert.deepEqual(calls, accounts);
});

test('preview returns immediately, only missing or expired accounts refresh, concurrent clicks share work', async () => {
  const { read, calls, advance } = fixture();
  await read(['111']);
  const preview = await read(['111', '222'], { preferCached: true });
  assert.equal(preview.needsRefresh, true);
  assert.deepEqual(preview.failedUids, ['222']);
  assert.deepEqual(calls, ['111']);
  await Promise.all([read(['111', '222']), read(['222'])]);
  assert.deepEqual(calls, ['111', '222']);
  advance(45000);
  const stale = await read(['111'], { preferCached: true });
  assert.equal(stale.needsRefresh, true);
  assert.deepEqual(stale.staleUids, ['111']);
  assert.equal(stale.groups[0].total, 1);
  assert.equal((await read(['111'])).groups[0].total, 3);
  await Promise.all(Array.from({ length: 10 }, () => read(['111'], { force: true })));
  assert.deepEqual(calls, ['111', '222', '111', '111']);
});

test('rate limits pause even forced updates, retain empty results, then allow updates again', async () => {
  const { read, calls, advance } = fixture();
  const limited = { force: true, fetchRows: () => { throw Object.assign(Error('429'), { retryAt: 300000 }); } };
  await read(['111'], { fetchRows: () => ({ data: [] }) });
  const old = await read(['111'], limited);
  assert.deepEqual(old.groups, []);
  assert.deepEqual(old.staleUids, ['111']);
  assert.equal(old.retryAt, 300000);
  await assert.rejects(read(['222'], limited), { status: 429, retryAt: 300000 });
  await read(['111'], { force: true });
  await assert.rejects(read(['222'], { force: true }), { status: 429 });
  assert.deepEqual(calls, []);
  advance(300000);
  await read(['111', '222']);
  assert.deepEqual(calls, ['111', '222']);
});

test('expired snapshots and invalid identities cannot be used for fallback', async () => {
  const { read, cache, advance } = fixture();
  await read(['111']);
  advance(1800000);
  await assert.rejects(read(['111'], { preferCached: true, fetchRows: () => { throw Error('offline'); } }), /offline/);
  await read(['111']);
  await assert.rejects(read(['111'], { force: true, fetchRows: () => ({ data: [{ ownerUid: '222' }] }) }), { reason: 'wrong_account' });
  assert.equal(cache.has('111'), false);
  await read(['111']);
  await assert.rejects(read(['111'], { force: true, fetchRows: () => { throw Object.assign(Error('expired'), { status: 401 }); } }), { status: 401 });
  assert.equal(cache.has('111'), false);
});

test('logout detaches in-flight work even when a different account is loading', async () => {
  const { read, cache } = fixture();
  const gate = Promise.withResolvers();
  const pending = read(['111'], { fetchRows: () => gate.promise });
  await Promise.resolve();
  cache.delete('111');
  gate.resolve({ data: [{ ownerUid: '111', grid: '999' }] });
  await assert.rejects(pending, /tài khoản/);
  assert.equal(cache.has('111'), false);
  await read(['111']);
  const merged = await read(['111', '222'], { fetchRows: uid => {
    cache.delete('111');
    return { data: [{ ownerUid: uid, grid: '999' }] };
  } });
  assert.deepEqual(merged.groups[0].ownerUids, ['222']);
  assert.deepEqual(merged.failedUids, ['111']);
});
