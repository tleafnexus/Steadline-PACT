'use strict';
// RM-55: organization-wide documents ("Required Reading")
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-orgwide-'));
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
let hr, ecc, cmo, rules, ai, docId;
const roleId = async key => (await db('roles').where({ key }).whereNull('for_user_id').whereNull('for_group_id').first()).id;
const person = async (u, dept, key) => { const id = (await A('POST', '/api/admin/users', { username: u, first_name: u, last_name: 'Test', password: 'password123' })).body.id;
  if (dept) await A('PUT', `/api/admin/depts/${dept}/members/${id}/roles`, { role_ids: [await roleId(key)] });
  const C = client(); await C('POST', '/api/login', { username: u, password: 'password123' }); await C('POST', '/api/me/password', { current: 'password123', password: 'password1234' }); return { id, C }; };
// published by HR's approver (site admins aren't told about what they do themselves)
async function publish(extra) {
  const C = P.appr.C;
  const d = (await C('GET', `/api/docs/${docId}`)).body;
  d.content.secs[0].subs[0].blocks[0].text += ' Again.';
  assert.equal((await C('PUT', `/api/docs/${docId}/draft`, { content: d.content, rev: d.rev })).status, 200);
  const r = await C('POST', `/api/docs/${docId}/publish`, { ignore_open_reviews: true, approve_rest: true, ...extra });
  assert.equal(r.status, 200, JSON.stringify(r.body)); return r;
}
const org = async () => (await db('docs').where({ id: docId }).first());
let P = {};

test('categories, kept by site admins', async () => {
  await A('POST', '/api/setup', { username: 'admin', first_name: 'Ada', last_name: 'Admin', password: 'longenough1', deptCode: 'HR', deptName: 'Human Resources', sample: { title: 'Personnel Rules', content: content('Be on time.') } });
  hr = (await A('GET', '/api/me')).body.depts[0].id;
  ecc = (await A('POST', '/api/admin/depts', { code: 'ECC', name: 'Emergency Communications' })).body.id;
  cmo = (await A('POST', '/api/admin/depts', { code: 'CMO', name: 'Manager’s Office' })).body.id;
  docId = (await A('GET', '/api/docs')).body[0].id;
  assert.equal((await A('POST', `/api/docs/${docId}/publish`, { baseline: true, ignore_open_reviews: true })).status, 200);
  let r = await A('GET', '/api/orgwide'); assert.equal(r.body.heading, 'Organization-wide'); assert.deepEqual(r.body.categories, []);
  rules = (await A('POST', '/api/admin/orgwide/categories', { name: 'Rules and Regulations', dept_ids: [hr] })).body.id;
  ai = (await A('POST', '/api/admin/orgwide/categories', { name: 'Administrative Instructions', dept_ids: [cmo, 99999] })).body.id;
  assert.equal((await A('POST', '/api/admin/orgwide/categories', { name: 'rules and regulations' })).status, 409);
  assert.equal((await A('PUT', '/api/admin/orgwide', { heading: 'Required Reading' })).status, 200);
  await A('PUT', `/api/admin/orgwide/categories/${ai}`, { move: 'up' });
  r = (await A('GET', '/api/orgwide')).body;
  assert.equal(r.heading, 'Required Reading'); assert.deepEqual(r.categories.map(c => c.name), ['Administrative Instructions', 'Rules and Regulations']);
  assert.deepEqual(r.categories[0].dept_ids, [cmo], 'unknown departments dropped');
  // people
  P.appr = await person('hapr', hr, 'approver'); P.ed = await person('hed', hr, 'editor'); P.disp = await person('disp', ecc, 'viewer'); P.cm = await person('cmapr', cmo, 'approver');
  assert.equal((await P.appr.C('PUT', '/api/admin/orgwide', { heading: 'x' })).status, 403, 'site admins only');
});

test('only approvers in an allowed department, only documents open to everyone; it waits for the next publish', async () => {
  assert.equal((await P.ed.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: rules })).status, 403, 'editors can’t');
  assert.equal((await P.appr.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: ai })).status, 403, 'HR isn’t allowed in AI');
  await A('PUT', `/api/docs/${docId}/settings`, { visibility: 'department' });
  assert.equal((await P.appr.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: rules })).status, 400, 'department-only');
  await A('PUT', `/api/docs/${docId}/settings`, { visibility: 'all' });
  assert.equal((await P.appr.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: rules })).body.next, rules);
  assert.equal((await org()).org_cat_id, null, 'not yet');
  assert.equal((await A('PUT', `/api/docs/${docId}/settings`, { visibility: 'department' })).status, 409, 'can’t go department-only on the way in');
  // the next publish puts it there; site admins are told and it's logged
  assert.equal((await publish()).status, 200);
  const d = await org(); assert.equal(d.org_cat_id, rules); assert.equal(d.org_cat_next, null);
  assert.ok(await db('audit').where({ action: 'doc.orgwide.add' }).first());
  assert.ok(await db('notifications').where({ kind: 'orgwide.change' }).first());
  // everyone sees it, with its category, whatever their department
  const L = (await P.disp.C('GET', '/api/docs')).body; assert.equal(L.find(x => x.id === docId).org_cat_id, rules);
  assert.equal((await A('DELETE', `/api/admin/orgwide/categories/${rules}`, {})).status, 409, 'a category in use stays');
  assert.equal((await P.disp.C('GET', `/api/docs/${docId}`)).body.doc.org.cat, rules);
});

test('everyone can be asked to acknowledge it', async () => {
  const opts = (await P.appr.C('GET', `/api/docs/${docId}/ack-options`)).body;
  assert.ok(opts.org >= 5, 'everyone with an account');
  const r = await publish({ ack: { require: true, everyone: true, due_on: '2099-01-31' } });
  assert.equal(r.status, 200);
  const rq = await db('ack_reqs').where({ doc_id: docId }).orderBy('id', 'desc').first();
  const who = (await db('ack_people').where({ req_id: rq.id })).map(x => x.user_id);
  assert.ok(who.includes(P.disp.id) && who.includes(P.cm.id), 'people in other departments too');
  assert.match(JSON.parse(rq.who).everyone ? 'yes' : '', /yes/);
  // RM-56: on their dashboard it's an action card, marked with the site's heading
  const card = (await P.disp.C('GET', '/api/dashboard')).body.cards.find(c => c.key === 'acks');
  assert.ok(card && card.action); assert.match(card.items[0].sub, /^Required Reading · /);
});

test('taking it out, and the site admin’s OK when that setting is on', async () => {
  await P.appr.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: null });
  assert.equal((await org()).org_cat_next, -1);
  await publish();
  assert.equal((await org()).org_cat_id, null);
  assert.ok(await db('audit').where({ action: 'doc.orgwide.remove' }).first());
  // with the setting on, a document that was never confirmed waits for a site admin
  await A('PUT', '/api/admin/orgwide', { confirm: true });
  await db('docs').where({ id: docId }).update({ org_confirmed: false });
  await P.appr.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: rules });
  await publish();
  let d = await org(); assert.equal(d.org_cat_id, null); assert.equal(d.org_cat_wait, rules);
  assert.ok(await db('notifications').where({ kind: 'orgwide.confirm' }).first());
  const W = (await A('GET', '/api/admin/orgwide/waiting')).body; assert.equal(W[0].category, 'Rules and Regulations');
  assert.equal((await P.appr.C('POST', `/api/admin/orgwide/waiting/${docId}`, { ok: true })).status, 403);
  assert.equal((await A('POST', `/api/admin/orgwide/waiting/${docId}`, { ok: true })).status, 200);
  d = await org(); assert.equal(d.org_cat_id, rules); assert.equal(d.org_confirmed ? 1 : 0, 1);
  assert.ok(await db('notifications').where({ kind: 'orgwide.answer', user_id: P.appr.id }).first(), 'its approvers hear');
  // once confirmed, a later move publishes as usual
  await A('PUT', `/api/admin/orgwide/categories/${ai}`, { dept_ids: [cmo, hr] });
  await P.appr.C('PUT', `/api/docs/${docId}/orgwide`, { category_id: ai });
  await publish();
  d = await org(); assert.equal(d.org_cat_id, ai); assert.equal(d.org_cat_wait, null);
  assert.ok(await db('audit').where({ action: 'doc.orgwide.move' }).first());
});
