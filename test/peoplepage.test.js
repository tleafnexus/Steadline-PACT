'use strict';
// RM-52: the People page's list shows groups and the roles they give; a person's recent activity.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-peoplepage-'));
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

test('the people list carries groups and group roles; activity filters to one person', async () => {
  await A('POST', '/api/setup', { username: 'admin', name: 'Ada Admin', password: 'longenough1', deptCode: 'TRN', deptName: 'Training' });
  const trn = (await A('GET', '/api/me')).body.depts[0].id;
  const ops = (await A('POST', '/api/admin/depts', { code: 'OPS', name: 'Operations' })).body.id;
  const pat = (await A('POST', '/api/admin/users', { username: 'pat', first_name: 'Pat', last_name: 'Lee', password: 'password123' })).body.id;
  const olga = (await A('POST', '/api/admin/users', { username: 'olga', first_name: 'Olga', last_name: 'Ops', password: 'password123' })).body.id;
  await A('PUT', `/api/admin/depts/${ops}/members/${olga}`, { role: 'admin' });
  await A('PUT', `/api/admin/depts/${trn}/members/${pat}`, { role: 'viewer' });
  const g = (await A('POST', '/api/groups', { name: 'Shift supervisors', dept_id: trn })).body;
  assert.equal((await A('PUT', `/api/groups/${g.id}/roles/${trn}`, { role: 'approver' })).status, 200);
  assert.equal((await A('PUT', `/api/groups/${g.id}`, { add: [pat] })).status, 200);

  const us = (await A('GET', '/api/admin/users')).body, p = us.find(u => u.id === pat);
  assert.deepEqual(p.groups.map(x => x.name), ['Shift supervisors']);
  assert.equal(p.group_roles.length, 1); assert.equal(p.group_roles[0].dept_id, trn); assert.equal(p.group_roles[0].group, 'Shift supervisors');

  // one person's activity: what was done to their account, and nothing about anyone else
  await A('PUT', `/api/admin/users/${pat}`, { email: 'pat@example.org' });
  const log = (await A('GET', `/api/audit?user=${pat}`)).body;
  assert.ok(log.length && log.some(a => a.action === 'user.change'));
  assert.ok(log.every(a => a.user_id === pat || a.target === 'pat' || a.target === `user:${pat}`));
  assert.ok(!log.some(a => a.target === 'olga'));

  // a department admin: same list, activity limited to their departments, still admins only
  const O = client();
  await O('POST', '/api/login', { username: 'olga', password: 'password123' });
  await O('POST', '/api/me/password', { current: 'password123', password: 'password1234' });
  assert.equal((await O('GET', '/api/admin/users')).status, 200);
  const olog = (await O('GET', `/api/audit?user=${pat}`)).body;
  assert.ok(olog.every(a => a.dept_id === ops), 'only Operations entries');
  const P = client();
  await P('POST', '/api/login', { username: 'pat', password: 'password123' });
  assert.equal((await P('GET', `/api/audit?user=${olga}`)).status, 403);
});
