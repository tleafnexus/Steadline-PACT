'use strict';
// RM-57.1: tables live in the text as [tbl:H:rows]; search reads their cells as text
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-tables-'));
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
const enc = t => encodeURIComponent(t).replace(/[*_!'()~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const tbl = (h, rows) => `[tbl:${h ? 1 : 0}:${rows.map(r => r.map(enc).join(',')).join(';')}]`;

test('a table is kept as written, published like any text, and its cells are searchable', async () => {
  const T = tbl(true, [['Hours worked', 'Rate'], ['Over 40, a week', '1.5 times; paid next payday'], ['Holidays: observed', '**2** times']]);
  const content = { meta: {}, refs: [], secs: [{ id: 's1', title: 'Pay', subs: [{ id: 'u1', title: 'Overtime', by: 'Director', date: '2020-01-01', blocks: [{ id: 'b1', type: 'p', text: `Rates are:${T}Supervisors approve it.`, items: [] }] }] }] };
  await A('POST', '/api/setup', { username: 'admin', first_name: 'Ada', last_name: 'Admin', password: 'longenough1', deptCode: 'HR', deptName: 'Human Resources', sample: { title: 'Pay Rules', content } });
  const id = (await A('GET', '/api/docs')).body[0].id;
  assert.equal((await A('POST', `/api/docs/${id}/publish`, { baseline: true, ignore_open_reviews: true })).status, 200);
  const d = (await A('GET', `/api/docs/${id}?view=published`)).body;
  assert.ok(d.content.secs[0].subs[0].blocks[0].text.includes(T), 'kept exactly');
  assert.ok(!/[,;:\]]/.test(T.slice(7, -1).replace(/[,;]/g, '')), 'cells hold no separators');
  // search: a phrase inside one cell, shown as words, not as the stored form
  for (const q of ['1.5 times', 'over 40, a week', 'holidays: observed']) {
    const hits = (await A('GET', `/api/search?q=${encodeURIComponent(q)}`)).body.hits;
    assert.ok(hits.length, q); assert.ok(!/%20|\[tbl:/.test(hits[0].text), hits[0].text);
  }
});

test('RM-57.2: widths and merged cells ride in the token; comments can be about the table or a row', async () => {
  const T = `[tbl:1w40.0.60m1.0.2.1:${['Grade,Step', 'Dispatcher,A%20one', ',B%20two'].join(';')}]`;
  const id = (await A('GET', '/api/docs')).body[0].id;
  let d = (await A('GET', `/api/docs/${id}`)).body;
  d.content.secs[0].subs[0].blocks.push({ id: 'b2', type: 'p', text: T, items: [] }, { id: 'b3', type: 'p', text: 'Plain words only.', items: [] });
  assert.equal((await A('PUT', `/api/docs/${id}/draft`, { content: d.content, rev: d.rev })).status, 200);
  assert.equal((await A('POST', `/api/docs/${id}/publish`, { ignore_open_reviews: true, approve_rest: true })).status, 200);
  d = (await A('GET', `/api/docs/${id}?view=published`)).body;
  assert.equal(d.content.secs[0].subs[0].blocks[1].text, T, 'kept exactly');
  const hits = (await A('GET', '/api/search?q=b%20two')).body.hits;
  assert.ok(hits.length && !/%20|\[tbl:/.test(hits[0].text), 'search reads it');
  // a reader comments on a row, and on the table; a part needs a table to be about
  const uid = (await A('POST', '/api/admin/users', { username: 'rae', first_name: 'Rae', last_name: 'Reader', password: 'password123' })).body.id;
  const viewer = (await A('GET', `/api/roles?dept=${d.doc.dept_id}`)).body.roles.find(r => r.key === 'viewer').id;
  await A('PUT', `/api/admin/depts/${d.doc.dept_id}/members/${uid}/roles`, { role_ids: [viewer] });
  const R = client(); await R('POST', '/api/login', { username: 'rae', password: 'password123' }); await R('POST', '/api/me/password', { current: 'password123', password: 'password1234' });
  assert.equal((await R('POST', `/api/docs/${id}/suggestions`, { block: 'b2', part: 'row:2', why: 'Step B is out of date', text: T.replace('B%20two', 'B%20three') })).status, 200);
  assert.equal((await R('POST', `/api/docs/${id}/suggestions`, { block: 'b2', part: 'table', why: 'Add a Step C column' })).status, 200);
  assert.equal((await R('POST', `/api/docs/${id}/suggestions`, { block: 'b3', part: 'row:0', why: 'No table here though' })).status, 400);
  const mine = (await R('GET', `/api/docs/${id}`)).body.suggestions;
  assert.deepEqual(mine.map(x => x.part).sort(), ['row:2', 'table']);
  const bad = await R('POST', `/api/docs/${id}/suggestions`, { block: 'b2', part: 'cell:9', why: 'Not a part' });
  assert.equal(bad.status, 200); assert.equal((await db('suggestions').where({ id: (await db('suggestions').max({ m: 'id' }).first()).m }).first()).part, null, 'an unknown part is just the paragraph');
});
