'use strict';
// RM-56: a calmer dashboard. Action cards first; each person's layout kept with their account.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-dash-'));
const { app, migrate } = require('../server/index.js');
const { db } = require('../server/db.js');
let server, base;
before(async () => { await migrate(); server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { server.closeAllConnections(); server.close(); await db.destroy(); });
const client = () => { let cookie = ''; return async (method, url, body) => {
  const r = await fetch(base + url, { method, headers: { 'X-PACT': '1', cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, body: await r.json() };
}; };
const A = client();
const content = t => ({ meta: {}, refs: [], secs: [{ id: 's1', title: 'Rules', subs: [{ id: 'u1', title: 'Conduct', by: 'Director', date: '2020-01-01', blocks: [{ id: 'b1', type: 'p', text: t, items: [] }] }] }] });

test('cards that ask for action come first, whatever order they were added in', async () => {
  await A('POST', '/api/setup', { username: 'admin', first_name: 'Ada', last_name: 'Admin', password: 'longenough1', deptCode: 'HR', deptName: 'Human Resources', sample: { title: 'Personnel Rules', content: content('Be on time.') } });
  const id = (await A('GET', '/api/docs')).body[0].id;
  await A('POST', `/api/docs/${id}/publish`, { baseline: true, ignore_open_reviews: true });
  await A('PUT', `/api/docs/${id}/pin`, { on: true });
  // a draft (reference) and a read to confirm (action)
  const d = (await A('GET', `/api/docs/${id}`)).body; d.content.secs[0].subs[0].blocks[0].text = 'Be early.';
  await A('PUT', `/api/docs/${id}/draft`, { content: d.content, rev: d.rev });
  const cards = (await A('GET', '/api/dashboard')).body.cards;
  const firstRef = cards.findIndex(c => !c.action), lastAct = cards.map(c => !!c.action).lastIndexOf(true);
  assert.ok(cards.length >= 2);
  assert.ok(lastAct < firstRef || lastAct === -1 || firstRef === -1, `action first: ${cards.map(c => c.key + (c.action ? '!' : '')).join(' ')}`);
});

test('each person’s layout: kept, cleaned, and reset', async () => {
  assert.equal((await A('GET', '/api/me')).body.user.dash, null, 'the default to start');
  const r = await A('PUT', '/api/me/prefs', { dash: { order: ['pinned', 'drafts', 'pinned', 'Bad Key!', 5], hide: ['changed'], fold: { pinned: false, drafts: 'yes', memos: true } } });
  assert.equal(r.status, 200);
  assert.deepEqual((await A('GET', '/api/me')).body.user.dash, { order: ['pinned', 'drafts'], hide: ['changed'], fold: { pinned: false, memos: true } });
  assert.equal((await A('PUT', '/api/me/prefs', { dash: [1, 2] })).status, 400);
  await A('PUT', '/api/me/prefs', { dash: null });
  assert.equal((await A('GET', '/api/me')).body.user.dash, null, 'reset');
  // someone else's layout is their own
  await A('PUT', '/api/me/prefs', { dash: { order: ['memos'], hide: [], fold: {} } });
  const bid = (await A('POST', '/api/admin/users', { username: 'bo', first_name: 'Bo', last_name: 'Test', password: 'password123' })).body.id;
  const B = client(); await B('POST', '/api/login', { username: 'bo', password: 'password123' });
  assert.ok(bid); assert.equal((await B('GET', '/api/me')).body.user.dash, null);
});
