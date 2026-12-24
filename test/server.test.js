import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createGame, advanceTo, COLORS } from '../engine/game.js';
import { lanAddress } from '../server/lan.js';

// Any free port, so that two people, or two AIs, can run the tests at once.
const PORT = await new Promise((resolve) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const SAVES = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function boot(dir = SAVES, flags = []) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [...flags, 'server/index.js'], { env: { ...process.env, PORT, SAVES: dir } });
    p.stdout.on('data', (d) => String(d).includes('Big screen') && resolve(p));
    p.stderr.on('data', (d) => reject(new Error(String(d))));
  });
}
function client(role, token, opts, address = '127.0.0.1') {
  const c = { state: null, errors: [], token: token ?? null };
  c.ws = new WebSocket(`ws://${address}:${PORT}`, opts);
  c.send = (m) => c.ws.send(JSON.stringify(m));
  let seq = 0;
  c.act = (a, n = ++seq) => c.send({ t: 'act', a, n, generation: c.state.generation, client: 'test' });
  c.ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'join') c.join = m; if (m.t === 'state') c.state = m; if (m.t === 'error') c.errors.push(m.text); if (m.t === 'token') c.token = m.token; });
  return new Promise((r, x) => { c.ws.on('open', async () => { c.send({ t: 'hello', role, token }); for (let i = 0; i < 100 && !(c.state && (role !== 'table' || c.join)); i++) await wait(50); await wait(70); r(c); }); c.ws.on('error', x); });
}

test('a table with two phones, a restart and a nosy neighbour', async (t) => {
  let srv = await boot();
  t.after(() => { srv.kill(); fs.rmSync(SAVES, { recursive: true, force: true }); });

  const table = await client('table');
  const url = new URL(table.join.url);
  assert.equal(url.pathname, '/play');
  assert.ok(table.join.qr.includes('<svg'));
  assert.match(await (await fetch(new URL('/health', url))).text(), /The Empty Throne is reachable/);
  const duplicate = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, SAVES } });
  let stderr = '';
  duplicate.stderr.on('data', chunk => { stderr += chunk; });
  await new Promise(resolve => duplicate.on('close', resolve));
  assert.match(stderr, /already in use/);
  assert.doesNotMatch(stderr, /Unhandled 'error'/);
  assert.equal((await fetch(url)).status, 200);
  const a = await client('phone', null, { origin: url.origin }, url.hostname);
  const b = await client('phone');
  a.send({ t: 'join', name: 'Ann', house: '<img src=x>', emblem: 1 });
  b.send({ t: 'join', name: 'Bo', house: 'Blackwater', emblem: 2 });
  await wait(150);
  a.send({ t: 'host', what: 'start' }); // phones cannot run the table
  await wait(100);
  assert.ok(!a.state.started && a.errors.length === 1);
  table.send({ t: 'host', what: 'start' });
  await until(() => a.state.started && a.state.me && b.state.me); // a new land is drawn first
  assert.equal(a.state.me.me, 0);
  assert.equal(table.state.me, undefined, 'the big screen must never see secrets');

  const spy = await client('phone', 'not-a-real-token');
  assert.equal(spy.state.me, null);
  spy.send({ t: 'join', seat: 0 });
  await wait(100);
  assert.match(spy.errors[0], /Ask the host/);

  const now = a, later = b;
  a.act({ type: 'feast' });
  b.act({ type: 'feast' });
  await wait(150);
  assert.ok(a.state.me.decree && b.state.me.decree);
  a.act({ type: 'feast' }, 1);
  b.act({ type: 'end' });
  await wait(100);
  assert.equal(a.errors.length, 1);
  assert.match(b.errors.at(-1), /Unknown action/);
  const host = what => table.send({ t: 'host', what, generation: table.state.generation });
  host('pause');
  await wait(100);
  const frozen = a.state.pub.now;
  assert.equal(a.state.pub.paused, true);
  b.act({ type: 'govern', tax: 3 });
  await wait(100);
  assert.match(b.errors.at(-1), /paused/);
  host('resume');
  await wait(100);
  assert.equal(a.state.pub.now, frozen);
  assert.equal(a.state.pub.paused, false);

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
  table2.send({ t: 'host', what: 'load', id: table2.state.saves[0].id }); await until(() => table2.state.started);
  const again = await client('phone', now.token);
  assert.equal(again.state.me.me, i);
  assert.equal(again.state.pub.turn, turn);
  assert.equal(again.state.pub.paused, true);
  assert.ok(again.state.pub.now > frozen);
  assert.equal(JSON.stringify(again.state.me.res), res);
  for (const c of [table, a, b, spy, table2, again]) c.ws.terminate();
});


test('phone URL prefers Wi-Fi over host-only Ethernet on another private subnet', () => {
  const adapter = address => [{ address, family: 'IPv4', internal: false }];
  const interfaces = { 'Ethernet 3': adapter('192.168.56.1'), 'Wi-Fi': adapter('10.0.0.155'), 'vEthernet': adapter('172.17.208.1') };
  assert.equal(lanAddress(interfaces, ''), '10.0.0.155');
  assert.equal(lanAddress(interfaces, '192.168.56.1'), '192.168.56.1');
  assert.equal(lanAddress(interfaces, 'example.com'), '10.0.0.155');
});

async function until(predicate, seconds = 30) {
  for (let i = 0; i < seconds * 20; i++) {
    if (predicate()) return;
    await wait(50);
  }
  assert.fail('Timed out waiting for server state');
}
const landNow = async () => { const r = await fetch(`http://127.0.0.1:${PORT}/land.json`); return { status: r.status, text: await r.text() }; };

test('a land is drawn, kept, found again and never mixed up', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-land-'));
  const quiet = (p) => { p.stderr.removeAllListeners('data'); return p; }; // this test breaks files on purpose
  const srv = quiet(await boot(dir)), clients = [];
  t.after(() => { for (const c of clients) c.ws.terminate(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const join = async (...args) => { const c = await client(...args); clients.push(c); return c; };
  const table = await join('table'), a = await join('phone'), late = await join('phone');
  const host = (what, more) => table.send({ t: 'host', what, generation: table.state.generation, ...more });
  assert.equal((await landNow()).status, 404);

  // An old save has no land, and must not get one.
  const seats = [0, 1].map((i) => ({ name: 'P' + i, house: 'House' + i, color: COLORS[i], emblem: i, token: 'seat' + i }));
  fs.writeFileSync(path.join(dir, 'old.json'), JSON.stringify({ id: 'old', savedAt: 1, seats, state: createGame({ seed: 5, players: seats }) }));
  host('load', { id: 'old' });
  await until(() => table.state.started);
  assert.equal(table.state.pub.land, undefined);
  assert.equal((await landNow()).status, 404);
  host('quit');
  await until(() => !table.state.started);

  a.send({ t: 'join', name: 'Ann', house: 'Ash', emblem: 1 });
  host('addBot');
  await until(() => table.state.seats.length === 2);
  host('start');
  await until(() => table.state.drawing && a.state.drawing);
  // Nobody comes or goes, and nothing else begins, until the land is there.
  host('start'); host('addBot'); host('removeSeat', { seat: 1 }); host('quit'); host('load', { id: 'old' });
  a.send({ t: 'leave' });
  late.send({ t: 'join', name: 'Late', house: 'Lark', emblem: 2 });
  await until(() => table.errors.length >= 4 && a.errors.length && late.errors.length);
  for (const text of [...table.errors, ...a.errors, ...late.errors]) assert.match(text, /The land is being drawn/);
  assert.equal(table.state.seats.length, 2);
  assert.equal((await landNow()).status, 404);
  a.ws.terminate(); // a lost phone does not stop it
  await until(() => table.state.started);
  assert.equal(table.state.drawing, false);
  assert.equal(table.state.pub.paused, true, 'the game waits for the lost player');

  const land = await landNow(), shown = JSON.parse(land.text), id = fs.readdirSync(dir).find((f) => f.endsWith('.land.json')).replace('.land.json', '');
  assert.equal(land.status, 200);
  assert.equal(shown.seed, table.state.pub.land.seed);
  assert.deepEqual(shown.provinces.map((p) => p.name), table.state.pub.provinces.map((p) => p.name));
  assert.deepEqual(Object.keys(shown).sort(), ['coast', 'high', 'n', 'own', 'provinces', 'rivers', 'roads', 'seed', 'shape', 'title', 'tracks', 'v', 'villages']);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8'));
  assert.notEqual(saved.state.seed, shown.seed);
  for (const c of [table, late]) assert.ok(!JSON.stringify(c.state).includes(String(saved.state.seed)), 'the seed of the game is a secret');

  const back = await join('phone', a.token);
  assert.equal(back.state.me.me, 0);
  host('quit');
  await until(() => !table.state.started);
  assert.equal((await landNow()).status, 404);
  assert.ok(!table.state.saves.some((s) => s.id.includes('land')), 'a land is not a save');

  // The same land every time: from its file, and drawn again when the file is missing, damaged or of another game.
  const file = path.join(dir, id + '.land.json');
  const breakIt = [() => {}, () => fs.unlinkSync(file), () => fs.writeFileSync(file, land.text.slice(0, 5000)), () => fs.writeFileSync(file, JSON.stringify({ ...shown, seed: 1 }))];
  for (const change of breakIt) {
    change();
    host('load', { id });
    await until(() => table.state.started);
    assert.equal((await landNow()).text, land.text);
    assert.equal(fs.readFileSync(file, 'utf8'), land.text);
    host('quit');
    await until(() => !table.state.started);
  }

  // A save whose land cannot be found leaves the table as it was.
  const lost = structuredClone(saved);
  Object.assign(lost, { id: 'lost' }); lost.state.provinces[1].name = 'Nowhere';
  fs.writeFileSync(path.join(dir, 'lost.json'), JSON.stringify(lost));
  const errors = table.errors.length;
  host('load', { id: 'lost' });
  await until(() => table.errors.length > errors);
  assert.match(table.errors.at(-1), /The map of this save is lost/);
  await until(() => !table.state.drawing);
  assert.equal(table.state.started, false);
});

test('when no land can be drawn, the lobby stays open', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-fail-'));
  // The background worker of this child stops at once, without an answer.
  const preload = `
    import threads from 'node:worker_threads';
    import { syncBuiltinESMExports } from 'node:module';
    import { EventEmitter } from 'node:events';
    threads.Worker = class extends EventEmitter { constructor() { super(); setTimeout(() => this.emit('exit', 0), 50); } };
    syncBuiltinESMExports();
  `;
  const srv = await boot(dir, ['--import', 'data:text/javascript,' + encodeURIComponent(preload)]);
  const table = await client('table'), a = await client('phone');
  t.after(() => { for (const c of [table, a]) c.ws.terminate(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  a.send({ t: 'join', name: 'Ann', house: 'Ash', emblem: 1 });
  table.send({ t: 'host', what: 'addBot' });
  await until(() => table.state.seats.length === 2);
  table.send({ t: 'host', what: 'start' });
  await until(() => table.errors.length);
  assert.match(table.errors[0], /No land could be drawn/);
  await until(() => !table.state.drawing);
  assert.equal(table.state.started, false);
  a.send({ t: 'leave' });
  await until(() => table.state.seats.length === 1);
});

test('overlapping battles finish across a season with a lost phone and EPERM on autosave rename', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-battle-'));
  const seats = [0, 1].map(i => ({ name: 'P' + i, house: 'House' + i, color: COLORS[i], emblem: i, token: 'seat' + i }));
  const S = createGame({ seed: 43, players: seats, minutes: 1 });
  const sites = S.provinces.filter(v => v.kind === 'wild');
  for (const [i, a] of S.armies.entries()) {
    Object.assign(a, { status: 'march', path: [sites[i].id], target: sites[i].id, due: 39400 + i * 1200 });
  }
  advanceTo(S, 58000);
  assert.equal(S.battles.length, 2);
  const file = path.join(dir, 'match.json');
  fs.writeFileSync(file, JSON.stringify({ id: 'match', seats, state: S }));
  // Inject the Windows rename error in this child only, after the temp write.
  const lock = path.join(dir, 'locked');
  const preload = `
    import fs from 'node:fs';
    import path from 'node:path';
    const rename = fs.renameSync;
    fs.renameSync = (src, dest) => {
      if (dest === path.join(process.env.SAVES, 'match.json') &&
          fs.existsSync(path.join(process.env.SAVES, 'locked'))) {
        throw Object.assign(new Error('Operation not permitted'), { code: 'EPERM', syscall: 'rename' });
      }
      return rename(src, dest);
    };
  `;
  const srv = await boot(dir, ['--import', 'data:text/javascript,' + encodeURIComponent(preload)]);
  const clients = [];
  t.after(() => {
    for (const c of clients) c.ws.terminate();
    srv.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const table = await client('table');
  clients.push(table);
  table.send({ t: 'host', what: 'load', id: 'match' });
  await until(() => table.state.started);
  const a = await client('phone', seats[0].token), b = await client('phone', seats[1].token);
  clients.push(a, b);
  assert.equal(table.state.pub.battles.length, 2);
  const host = what => table.send({ t: 'host', what, generation: table.state.generation });
  host('resume');
  await until(() => !a.state.pub.paused);
  const q = a.state.me.prompts.find(q => q.kind === 'battle');
  a.act({ type: 'answer', id: q.id, option: 'charge' });
  await until(() => !a.state.me.prompts.some(x => x.id === q.id));
  b.ws.terminate();
  fs.writeFileSync(lock, '');
  await until(() => table.state.saveFailed);
  await until(() => table.state.pub.turn === 1 && table.state.pub.battles.length === 0);
  assert.ok(table.state.pub.log.filter(l => l.type === 'battle').length >= 2);
  assert.equal(table.state.pub.paused, false);
  assert.equal(JSON.parse(fs.readFileSync(file)).state.turn, 0);
  assert.equal(JSON.parse(fs.readFileSync(file + '.tmp')).state.turn, 1);
  fs.unlinkSync(lock);
  // No action should be needed to trigger recovery.
  await until(() => !table.state.saveFailed);
  assert.equal(JSON.parse(fs.readFileSync(file)).state.turn, 1);
  assert.equal(fs.existsSync(file + '.tmp'), false);
  const back = await client('phone', seats[1].token);
  clients.push(back);
  assert.equal(back.state.me.me, 1);
  back.act({ type: 'govern', tax: 3 });
  await until(() => back.state.me.tax === 3 && !table.state.saveFailed);
  assert.equal(JSON.parse(fs.readFileSync(file)).state.turn, 1);
  assert.deepEqual(back.errors, []);
});
