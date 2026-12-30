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
