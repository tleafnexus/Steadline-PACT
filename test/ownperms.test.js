'use strict';
// RM-53: Decide read-access requests as its own permission, and permissions given straight to a
// person or a group. The case it's for: supervisors who decide read requests but can't edit
// documents or add and change people.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-ownperms-'));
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
let ecc, ids = {};
const user = async (u) => (ids[u] = (await A('POST', '/api/admin/users', { username: u, first_name: u, last_name: 'Test', password: 'password123' })).body.id);
const login = async u => { const C = client(); await C('POST', '/api/login', { username: u, password: 'password123' }); await C('POST', '/api/me/password', { current: 'password123', password: 'password1234' }); return C; };
const deptOf = async C => (await C('GET', '/api/me')).body.depts.find(d => d.id === ecc);
const ask = async who => { const C = await login(who); assert.equal((await C('POST', '/api/requests', { dept_id: ecc, reason: 'I cover the front desk' })).status, 200); return (await db('access_requests').where({ status: 'pending' }).orderBy('id', 'desc').first()).id; };

test('a supervisor role: decides read requests, but can’t edit or manage people', async () => {
  await A('POST', '/api/setup', { username: 'admin', first_name: 'Ada', last_name: 'Admin', password: 'longenough1', deptCode: 'ECC', deptName: 'Emergency Communications' });
  ecc = (await A('GET', '/api/me')).body.depts[0].id;
  // the migration and presets: People and access always comes with Decide read-access requests
  const roles = (await A('GET', `/api/roles?dept=${ecc}`)).body;
  assert.ok(roles.perms.some(p => p.key === 'requests' && p.short));
  for (const r of roles.roles.filter(r => r.perms.includes('people'))) assert.ok(r.perms.includes('requests'), r.name);

  const sup = (await A('POST', '/api/roles', { dept_id: ecc, name: 'Supervisor', perms: ['read', 'read_restricted', 'requests'] })).body.id;
  await user('sam'); await user('rita'); await user('newbie');
  assert.equal((await A('PUT', `/api/admin/depts/${ecc}/members/${ids.sam}/roles`, { role_ids: [sup] })).status, 200);
  const S = await login('sam'), d = await deptOf(S);
  assert.equal(d.can_grant, true); assert.ok(!d.perms.includes('edit')); assert.ok(!d.perms.includes('people'));
  const rid = await ask('rita');
  assert.ok((await S('GET', '/api/requests')).body.some(r => r.id === rid));
  assert.equal((await S('POST', `/api/requests/${rid}/decide`, { approve: true })).status, 200);
  // but no people management
  assert.equal((await S('PUT', `/api/admin/depts/${ecc}/members/${ids.newbie}/roles`, { role_ids: [sup] })).status, 403);
  assert.equal((await S('POST', `/api/admin/depts/${ecc}/bulk`, { text: 'Pat Doe, pat@example.org', preview: true })).status, 403);
  // and no editing: a document can't be started
  assert.equal((await S('POST', '/api/docs', { dept_id: ecc, title: 'Try', type: 'sop', content: { meta: {}, secs: [] } })).status, 403);
  // and they're told about new requests
  const n0 = (await db('notifications').where({ user_id: ids.sam, kind: 'access.requested' })).length;
  await user('ned'); await ask('ned');
  assert.equal((await db('notifications').where({ user_id: ids.sam, kind: 'access.requested' })).length, n0 + 1);
});

test('permissions of their own, for one person', async () => {
  const viewer = (await A('GET', `/api/roles?dept=${ecc}`)).body.roles.find(r => r.key === 'viewer').id;
  await user('vic');
  assert.equal((await A('PUT', `/api/admin/depts/${ecc}/members/${ids.vic}/roles`, { role_ids: [viewer], perms: ['requests', 'nonsense'] })).status, 200);
  const V = await login('vic'), d = await deptOf(V);
  assert.ok(d.perms.includes('requests')); assert.equal(d.can_grant, true);
  // the role made for them stays out of role lists, and shows on the person
  const R = (await A('GET', `/api/roles?dept=${ecc}`)).body.roles;
  assert.ok(!R.some(r => r.name === 'Own permissions'));
  const u = (await A('GET', '/api/admin/users')).body.find(x => x.id === ids.vic);
  assert.deepEqual(u.own[ecc], ['requests']);
  const own = await db('roles').where({ for_user_id: ids.vic }).first();
  assert.equal((await A('PUT', `/api/roles/${own.id}`, { perms: ['read', 'edit'] })).status, 400);
  assert.equal((await A('PUT', `/api/admin/depts/${ecc}/members/${ids.newbie}/roles`, { role_ids: [own.id] })).status, 400, 'nobody else can be given it');
  // changing their roles keeps their own permissions; leaving them out of the change keeps them too
  const editor = R.find(r => r.key === 'editor').id;
  await A('PUT', `/api/admin/depts/${ecc}/members/${ids.vic}/roles`, { role_ids: [editor] });
  assert.ok((await deptOf(V)).perms.includes('requests'));
  // an access manager can't give what they don't hold
  await user('amy'); const access = R.find(r => r.key === 'access').id;
  await A('PUT', `/api/admin/depts/${ecc}/members/${ids.amy}/roles`, { role_ids: [access] });
  const M = await login('amy');
  const no = await M('PUT', `/api/admin/depts/${ecc}/members/${ids.vic}/roles`, { role_ids: [editor], perms: ['requests', 'approve'] });
  assert.equal(no.status, 403); assert.match(no.body.error, /sign off/i);
  assert.equal((await M('PUT', `/api/admin/depts/${ecc}/members/${ids.vic}/roles`, { role_ids: [editor], perms: [] })).status, 200, 'they can take away what they hold');
  assert.equal((await db('roles').where({ for_user_id: ids.vic })).length, 0, 'an emptied set is removed');
  // nobody changes their own
  assert.equal((await M('PUT', `/api/admin/depts/${ecc}/members/${ids.amy}/roles`, { role_ids: [access], perms: ['requests'] })).status, 400);
  // only permissions, no role: still in the department; removed from it, they go too
  await A('PUT', `/api/admin/depts/${ecc}/members/${ids.newbie}/roles`, { role_ids: [], perms: ['read', 'requests'] });
  assert.equal((await db('memberships').where({ user_id: ids.newbie, dept_id: ecc })).length, 1);
  await A('PUT', `/api/admin/depts/${ecc}/members/${ids.newbie}/roles`, { role_ids: [] });
  assert.equal((await db('memberships').where({ user_id: ids.newbie, dept_id: ecc })).length, 0);
  assert.equal((await db('roles').where({ for_user_id: ids.newbie })).length, 0);
  // and the activity log says what changed
  assert.ok((await db('audit').where({ action: 'role.change', target: 'vic' })).some(a => /"own":\["requests"\]/.test(a.detail || a.meta || '')));
});

test('permissions of its own, for a group', async () => {
  const g = (await A('POST', '/api/groups', { name: 'Shift supervisors', dept_id: ecc })).body;
  await user('gus'); await A('PUT', `/api/groups/${g.id}`, { add: [ids.gus] });
  assert.equal((await A('PUT', `/api/groups/${g.id}/roles/${ecc}`, { perms: ['read', 'requests'] })).status, 200);
  const G = await login('gus'), d = await deptOf(G);
  assert.ok(d.perms.includes('requests') && !d.perms.includes('edit')); assert.equal(d.can_grant, true);
  const out = (await A('GET', '/api/groups')).body.find(x => x.id === g.id);
  assert.deepEqual(out.roles[0].own, ['read', 'requests']);
  assert.deepEqual((await A('GET', '/api/admin/users')).body.find(x => x.id === ids.gus).group_roles[0].own, ['read', 'requests']);
  // back to an ordinary role: the group's own role goes away
  await A('PUT', `/api/groups/${g.id}/roles/${ecc}`, { role: 'viewer' });
  assert.equal((await db('roles').where({ for_group_id: g.id })).length, 0);
  assert.equal((await deptOf(G)).can_grant, false);
  await A('PUT', `/api/groups/${g.id}/roles/${ecc}`, { perms: ['read'] });
  assert.equal((await A('DELETE', `/api/groups/${g.id}`, {})).status, 200);
  assert.equal((await db('roles').where({ for_group_id: g.id })).length, 0, 'deleted with the group');
});
