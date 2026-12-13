import test from 'node:test';
import assert from 'node:assert/strict';
import {readApiJson} from './dashboard/src/lib/api-response.mjs';

test('API reader preserves valid success and error JSON', async () => {
  assert.deepEqual(await readApiJson(new Response('{"accounts":[]}')), {accounts:[]});
  assert.deepEqual(await readApiJson(new Response('{"error":"Hết phiên"}', {status:401})), {error:'Hết phiên'});
});

test('proxy HTML and empty errors give actionable messages instead of Safari parse errors', async () => {
  for (const status of [502,503,504]) {
    await assert.rejects(readApiJson(new Response('<html>Unavailable</html>', {status})), new RegExp(`API chưa sẵn sàng.*${status}`));
  }
  await assert.rejects(readApiJson(new Response('', {status:404})), /Không tìm thấy API/);
  for (const body of ['<html>Dashboard</html>', '', 'null', '123']) {
    await assert.rejects(readApiJson(new Response(body)), /không đúng định dạng JSON/);
  }
});
