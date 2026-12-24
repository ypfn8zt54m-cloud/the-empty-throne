import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createGame, advanceTo, COLORS } from '../engine/game.js';
import { lanAddress } from '../server/lan.js';
import { landHash } from '../server/land.js';
import { makeWorld } from '../shared/world.js';
import { matchesLand, packLand } from '../shared/land.js';

const PORT = 4711, SAVES = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-'));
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
  const mapUrl = new URL('/land.json', url);
  assert.equal((await fetch(mapUrl)).status, 404);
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
  table.send({ t: 'host', what: 'addBot' });
  await until(() => a.state.started && b.state.started && table.state.started);
  assert.equal(table.state.seats.length, 2);
  assert.match(table.errors[0], /map is being prepared/);
  assert.equal(table.state.drawing, false);
  const response = await fetch(mapUrl);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const text = await response.text(), land = JSON.parse(text);
  assert.equal(land.seed, a.state.pub.seed);
  assert.equal(land.seed, table.state.pub.seed);
  assert.deepEqual(land.provinces.map(p => p.adj), table.state.pub.provinces.map(p => p.adj));
  assert.ok(!text.includes(a.token) && !text.includes(b.token));
  assert.doesNotMatch(text, /"owner"|"garrison"|"token"|"rng"|"commands"|"players"/);
  assert.ok(!JSON.stringify(a.state).includes(land.height));
  const mapFile = fs.readdirSync(SAVES).find(f => f.endsWith('.land.json'));
  assert.equal(fs.readFileSync(path.join(SAVES, mapFile), 'utf8') === text, true);
  const saved = JSON.parse(fs.readFileSync(path.join(SAVES, mapFile.replace('.land.json', '.json')), 'utf8'));
  assert.equal(landHash(text), saved.landHash);
  assert.ok(matchesLand(land, saved.state));
  const stamp = fs.statSync(path.join(SAVES, mapFile)).mtimeMs;
  assert.ok(a.state.started && a.state.me && b.state.me);
  for (const phone of [a, b]) {
    const { forecast, res } = phone.state.me;
    assert.ok(forecast && Object.hasOwn(forecast, 'hungry'), 'the first phone menu needs a forecast');
    for (const good of Object.keys(res)) assert.ok(Number.isFinite(forecast[good]), good);
  }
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
  assert.equal(fs.statSync(path.join(SAVES, mapFile)).mtimeMs, stamp);
  srv.kill(); await wait(400);
  srv = await boot();
  const table2 = await client('table');
  assert.equal(table2.state.saves.length, 1);
  table2.send({ t: 'host', what: 'load', id: table2.state.saves[0].id });
  await until(() => table2.state.started);
  assert.equal(landHash(await (await fetch(mapUrl)).text()), landHash(text));
  assert.equal((await fetch(mapUrl + '?generation=' + table.state.generation)).status, 404);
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

async function until(predicate) {
  for (let i = 0; i < 120; i++) {
    if (predicate()) return;
    await wait(50);
  }
  assert.fail('Timed out waiting for server state');
}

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
  const terrain = JSON.stringify(packLand(makeWorld(S.landSeed, seats.length)));
  fs.writeFileSync(path.join(dir, 'match.land.json'), terrain);
  fs.writeFileSync(file, JSON.stringify({ format: 3, id: 'match', seats, state: S, landHash: landHash(terrain) }));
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

test('refresh restores a lone player, longer absence pauses until authenticated return', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-refresh-'));
  const srv = await boot(dir);
  const clients = [];
  t.after(() => {
    for (const c of clients) c.ws.terminate();
    srv.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const table = await client('table'), first = await client('phone');
  clients.push(table, first);
  const host = what => table.send({ t: 'host', what, generation: table.state.generation });
  first.send({ t: 'join', name: 'Ann', house: 'Ash' });
  await until(() => first.token);
  host('addBot');
  host('start');
  await until(() => first.state.started);
  first.ws.terminate();
  await wait(300);
  assert.equal(table.state.seats[0].online, true);
  assert.equal(table.state.pub.paused, false);
  const next = await client('phone', first.token);
  clients.push(next);
  assert.equal(next.state.me.me, 0);
  next.ws.terminate();
  await until(() => table.state.pub.paused);
  assert.equal(table.state.seats[0].online, false);
  const unknown = await client('phone', 'wrong');
  clients.push(unknown);
  assert.equal(unknown.state.pub.paused, true);
  const back = await client('phone', first.token);
  clients.push(back);
  assert.equal(back.state.pub.paused, false);
  host('pause');
  await until(() => back.state.pub.paused);
  back.ws.terminate();
  const paused = await client('phone', first.token);
  clients.push(paused);
  assert.equal(paused.state.pub.pauseReason, 'Host paused');
});

test('old saves stay hidden, missing maps recover and mismatched saves never replace a running game', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-land-'));
  const seats = [0, 1].map(i => ({ name: 'P' + i, house: 'House' + i, color: COLORS[i], emblem: i, token: 'seat' + i }));
  const land = packLand(makeWorld(121, 2)), state = createGame({ seed: 98765, players: seats, land });
  const save = { id: 'keep', format: 3, savedAt: Date.now(), seats, state, landHash: landHash(JSON.stringify(land)) };
  const put = (id, data) => fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(data));
  put('old', { id: 'old', seats, state });
  put('keep', save); // Missing companion must be regenerated and persisted.
  const wrong = structuredClone(save);
  wrong.id = 'wrong';
  wrong.state.provinces[0].x++;
  put('wrong', wrong);
  put('wrong.land', land);
  const srv = await boot(dir);
  const table = await client('table');
  t.after(() => { table.ws.terminate(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const load = id => table.send({ t: 'host', what: 'load', id, generation: table.state.generation });
  assert.deepEqual(table.state.saves.map(s => s.id).sort(), ['keep', 'wrong']);
  load('old');
  await until(() => table.errors.length === 1);
  assert.match(table.errors[0], /Unsupported save/);
  assert.equal(table.state.started, false);
  load('keep');
  await until(() => table.state.started);
  assert.equal(table.state.pub.seed, land.seed);
  assert.notEqual(table.state.pub.seed, state.seed);
  assert.equal(landHash(fs.readFileSync(path.join(dir, 'keep.land.json'))), save.landHash);
  const generation = table.state.generation;
  load('wrong');
  await until(() => table.errors.length === 2);
  assert.match(table.errors[1], /does not match/);
  assert.equal(table.state.generation, generation);
  assert.equal(table.state.drawing, false);
  assert.equal(table.state.started, true);
  assert.equal(table.state.pub.paused, true);
});

test('a locked terrain file blocks leaving until the map and first checkpoint are saved', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'throne-first-save-'));
  const lock = path.join(dir, 'locked');
  fs.writeFileSync(lock, '');
  const preload = `
    import fs from 'node:fs';
    import path from 'node:path';
    const rename = fs.renameSync;
    fs.renameSync = (src, dest) => {
      if (dest.endsWith('.land.json') && fs.existsSync(path.join(process.env.SAVES, 'locked'))) {
        throw Object.assign(new Error('File locked'), { code: 'EPERM' });
      }
      return rename(src, dest);
    };
  `;
  const srv = await boot(dir, ['--import', 'data:text/javascript,' + encodeURIComponent(preload)]);
  const table = await client('table'), phone = await client('phone');
  t.after(() => {
    table.ws.terminate(); phone.ws.terminate(); srv.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const host = what => table.send({ t: 'host', what, generation: table.state.generation });
  phone.send({ t: 'join', name: 'Ann', house: 'Ash' });
  await until(() => phone.token);
  host('addBot');
  host('start');
  await until(() => table.state.started && table.state.saveFailed);
  assert.ok(!fs.readdirSync(dir).some(f => f.endsWith('.json')));
  host('quit');
  await until(() => table.errors.length > 0);
  assert.match(table.errors[0], /Save failed/);
  assert.ok(table.state.started);
  fs.unlinkSync(lock);
  await until(() => !table.state.saveFailed);
  const file = fs.readdirSync(dir).find(f => /^[a-z0-9-]+\.json$/.test(f));
  const save = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  assert.equal(landHash(fs.readFileSync(path.join(dir, save.id + '.land.json'))), save.landHash);
  host('quit');
  await until(() => !table.state.started);
  assert.equal(table.state.saves.length, 1);
  assert.equal((await fetch(new URL('/land.json', table.join.url))).status, 404);
});
