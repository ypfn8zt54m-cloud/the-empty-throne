import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const PORT = 4711, SAVES = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function boot() {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, SAVES } });
    p.stdout.on('data', (d) => String(d).includes('Big screen') && resolve(p));
    p.stderr.on('data', (d) => reject(new Error(String(d))));
  });
}
function client(role, token, opts) {
  const c = { state: null, errors: [], token: token ?? null };
  c.ws = new WebSocket(`ws://127.0.0.1:${PORT}`, opts);
  c.send = (m) => c.ws.send(JSON.stringify(m));
  c.act = (a) => c.send({ t: 'act', a });
  c.ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'state') c.state = m; if (m.t === 'error') c.errors.push(m.text); if (m.t === 'token') c.token = m.token; });
  return new Promise((r, x) => { c.ws.on('open', async () => { c.send({ t: 'hello', role, token }); await wait(120); r(c); }); c.ws.on('error', x); });
}

test('a table with two phones, a restart and a nosy neighbour', async (t) => {
  let srv = await boot();
  t.after(() => { srv.kill(); fs.rmSync(SAVES, { recursive: true, force: true }); });

  const table = await client('table'), a = await client('phone'), b = await client('phone');
  a.send({ t: 'join', name: 'Ann', house: '<img src=x>', emblem: 1 });
  b.send({ t: 'join', name: 'Bo', house: 'Blackwater', emblem: 2 });
  await wait(150);
  a.send({ t: 'host', what: 'start' }); // phones cannot run the table
  await wait(100);
  assert.ok(!a.state.started && a.errors.length === 1);
  table.send({ t: 'host', what: 'start' });
  await wait(250);
  assert.ok(a.state.started && a.state.me && b.state.me);
  assert.equal(a.state.me.me, 0);
  assert.equal(table.state.me, undefined, 'the big screen must never see secrets');

  const spy = await client('phone', 'not-a-real-token');
  assert.equal(spy.state.me, null);
  spy.send({ t: 'join', seat: 0 });
  await wait(100);
  assert.match(spy.errors[0], /Ask the host/);

  // Only the active player can end a turn
  const [now, later] = a.state.me.myTurn ? [a, b] : [b, a];
  later.act({ type: 'end' }); await wait(80);
  assert.match(later.errors.at(-1), /not your turn/);
  now.act({ type: 'feast' }); now.act({ type: 'end' }); await wait(150);
  assert.ok(later.state.me.myTurn);

  // Trading between phones
  const i = now.state.me.me, j = later.state.me.me, gold = later.state.me.res.gold;
  now.act({ type: 'offer', to: j, give: { gold: 20 }, want: { salt: 2 } }); await wait(100);
  later.act({ type: 'accept', id: later.state.me.offers[0].id }); await wait(100);
  assert.equal(later.state.me.res.gold, gold + 20);

  for (const url of ['/saves/x.json', '/../package.json', '/%2e%2e/package.json', '/three/../../package.json', '/engine/game.js']) {
    const r = await fetch(`http://127.0.0.1:${PORT}${url}`); assert.equal(r.status, 404, url);
  }
  await assert.rejects(client('phone', null, { origin: 'http://evil.example' }));

  // Restart, load, and everybody gets their own seat back
  const turn = a.state.pub.turn, res = JSON.stringify(now.state.me.res);
  await wait(1700);
  srv.kill(); await wait(400);
  srv = await boot();
  const table2 = await client('table');
  assert.equal(table2.state.saves.length, 1);
  table2.send({ t: 'host', what: 'load', id: table2.state.saves[0].id }); await wait(250);
  const again = await client('phone', now.token);
  assert.equal(again.state.me.me, i);
  assert.equal(again.state.pub.turn, turn);
  assert.equal(JSON.stringify(again.state.me.res), res);
  for (const c of [table, a, b, spy, table2, again]) c.ws.terminate();
});
