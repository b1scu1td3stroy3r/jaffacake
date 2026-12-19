const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const sqlite3 = require('sqlite3');
const { Store } = require('../lib/db');
const { createApp } = require('../lib/app');
const { redact } = require('../lib/writeup');

const EVIL = '<img src=x onerror=alert(1)>"\'';

async function start(t) {
  const store = await Store.open(':memory:');
  const server = await new Promise((resolve) => { const s = createApp(store).listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(async () => { await new Promise((r) => { server.close(r); server.closeAllConnections(); }); await store.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (url) => fetch(base + url);
  const post = (url, data = {}, headers = {}) => fetch(base + url, { method: 'POST', body: new URLSearchParams(data), headers, redirect: 'manual' });
  return { store, base, get, post, port: server.address().port };
}

test('a box goes from new to exported write-up', async (t) => {
  const { get, post } = await start(t);
  const made = await post('/boxes', { name: 'Test Box', platform: 'Lab', status: 'Rooted', retired: '1', skills: 'nmap\nsudo', notes: 'PRIVATE-NOTE', secrets: 'hunter2' });
  assert.equal(made.status, 303);
  const url = made.headers.get('location');
  await post(`${url}/steps`, { title: 'Log in', body: 'Used `hunter2` over SSH.', commands: `cat user.txt\n${'a1'.repeat(16)}\nHTB{n0t_this}` });
  const res = await get(`${url}/writeup?download=1`);
  assert.match(res.headers.get('content-disposition'), /attachment.*test-box\.html/);
  const html = await res.text();
  for (const wanted of ['Test Box', 'Log in', '<li>nmap</li>', '[REDACTED]', '[REDACTED_FLAG]']) assert.ok(html.includes(wanted), wanted);
  for (const leaked of ['hunter2', 'a1a1a1', 'n0t_this', 'PRIVATE-NOTE']) assert.ok(!html.includes(leaked), leaked);
});

test('a box that cannot be published is not exported', async (t) => {
  const { get, post } = await start(t);
  const url = (await post('/boxes', { name: 'Active' })).headers.get('location');
  await post(`${url}/steps`, { title: 'Secret route' });
  const res = await get(`${url}/writeup`);
  assert.equal(res.status, 403);
  assert.ok(!(await res.text()).includes('Secret route'));
});

test('input is escaped on every page', async (t) => {
  const { get, post } = await start(t);
  const all = { name: EVIL, platform: EVIL, os: EVIL, ip: EVIL, skills: EVIL, notes: EVIL, secrets: 'zzz', retired: '1' };
  const url = (await post('/boxes', all)).headers.get('location');
  await post(`${url}/steps`, { title: EVIL, body: `\`${EVIL}\``, commands: EVIL });
  for (const page of ['/', url, `${url}/edit`, `${url}/steps/1`, `${url}/writeup`]) {
    const html = await (await get(page)).text();
    assert.ok(html.includes('&lt;img'), page);
    assert.ok(!html.includes('<img'), page);
  }
});

test('editing and deleting', async (t) => {
  const { store, get, post } = await start(t);
  const url = (await post('/boxes', { name: 'One' })).headers.get('location');
  await post(url, { name: 'Two', status: 'User' });
  await post(`${url}/steps`, { title: 'First' });
  await post(`${url}/steps/1`, { title: 'Changed' });
  const box = await store.getBox(1);
  assert.deepEqual([box.name, box.status, box.steps[0].title], ['Two', 'User', 'Changed']);
  await post(`${url}/delete`);
  assert.equal((await get(url)).status, 404);
  assert.equal((await store.all('SELECT * FROM steps')).length, 0);
});

test('a step can only be reached through its own box', async (t) => {
  const { get, post } = await start(t);
  await post('/boxes', { name: 'A' });
  await post('/boxes', { name: 'B' });
  await post('/boxes/1/steps', { title: 'Step' });
  assert.equal((await get('/boxes/2/steps/1')).status, 404);
  assert.equal((await post('/boxes/2/steps/1/delete')).status, 404);
});

test('missing names keep what was typed', async (t) => {
  const { post } = await start(t);
  const res = await post('/boxes', { name: ' ', notes: 'keep me' });
  assert.equal(res.status, 400);
  assert.ok((await res.text()).includes('keep me'));
});

test('other websites cannot read or change anything', async (t) => {
  const { store, post, port } = await start(t);
  assert.equal((await post('/boxes', { name: 'X' }, { origin: 'https://example.com' })).status, 403);
  assert.equal((await store.listBoxes()).length, 0);
  const status = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: '/', headers: { host: 'rebind.example.com' } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(status, 403);
});

test('unknown pages and odd ids are 404s', async (t) => {
  const { get } = await start(t);
  for (const url of ['/nope', '/boxes/abc', '/boxes/99', '/boxes/1%20OR%201=1']) assert.equal((await get(url)).status, 404, url);
});

test('longer secrets are removed whole', () => {
  assert.equal(redact('pass: abc123', ['abc', 'abc123']), 'pass: [REDACTED]');
});

test('a database from the first prototype still opens', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaffa-'));
  const file = path.join(dir, 'old.db');
  await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(file);
    db.exec(`CREATE TABLE boxes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, platform TEXT, difficulty TEXT, ip TEXT,
      os TEXT, status TEXT DEFAULT 'In Progress', notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO boxes (name) VALUES ('Old box');`, (err) => db.close(() => (err ? reject(err) : resolve())));
  });
  const store = await Store.open(file);
  assert.equal((await store.getBox(1)).name, 'Old box');
  await store.close();
  fs.rmSync(dir, { recursive: true });
});
