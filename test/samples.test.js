'use strict';
// RM-50: a sample of each document type, generic and fictional, following the site's own setup.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-samples-'));
const { app, migrate } = require('../server/index.js');
const { db } = require('../server/db.js');
const S = require('../server/samples.js');
let server, base;
before(async () => { await migrate(); server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { server.closeAllConnections(); server.close(); await db.destroy(); });
const client = () => { let cookie = ''; return async (method, url, body) => {
  const r = await fetch(base + url, { method, headers: { 'X-PACT': '1', cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, body: await r.json() };
}; };
const A = client();
const ids = c => { const out = []; const w = x => { if (x && typeof x === 'object') { if (x.id) out.push(x.id); Object.values(x).forEach(w); } }; w(c); return out; };

test('each built-in type has a sample that shows what it does', () => {
  for (const k of ['sop', 'policy', 'training', 'reference', 'agreement']) {
    const c = S.sampleFor(k);
    assert.ok(c && c.secs.length, k);
    const first = c.secs[0].subs[0].blocks[0].text;
    assert.match(first, /This is a sample/, `${k} opens by saying it's a sample`);
    assert.equal(c.meta.org, '', 'no organization name written in'); assert.equal(c.meta.accent, '', 'no color written in');
    const all = ids(c); assert.equal(new Set(all).size, all.length, `${k}: ids are unique`);
  }
  const sop = S.sampleFor('sop'), txt = JSON.stringify(sop);
  assert.ok(sop.secs.length >= 3 && sop.secs.every(s => s.subs.length >= 2), 'several sections and subsections');
  assert.ok(sop.secs.some(s => s.subs.some(u => u.restricted)), 'a department-only subsection');
  assert.ok(sop.defs.some(d => d.term === 'PSC'), 'definitions and acronyms');
  assert.equal(sop.refs[0].key, 'CASH'); assert.match(txt, /\[@CASH\]/, 'a works cited entry, cited');
  const link = /\[#=([a-z0-9]+)\]/.exec(txt); assert.ok(link && ids(sop).includes(link[1]), 'a link to another part');
  assert.ok(sop.memos[0].targets.every(t => ids(sop).includes(t)), 'a memo on one paragraph');
  assert.ok(sop.secs.some(s => s.subs.some(u => u.blocks.some(b => b.items.some(i => i.items.length)))), 'numbered paragraphs with lettered lists, nested');
  const pol = S.sampleFor('policy'); assert.deepEqual(pol.secs.map(s => s.title), ['Purpose', 'Scope', 'Policy', 'Procedure']);
  const tr = S.sampleFor('training'); assert.equal(tr.ackSuggest, true); assert.match(JSON.stringify(tr), /Picture placeholder/); assert.match(JSON.stringify(tr), /☐/);
  const ag = S.sampleFor('agreement'); assert.ok(ag.secs.some(s => s.kind === 'appendix')); assert.match(JSON.stringify(ag), /Example Employees, Local 0000/);
  // a department's own type: its template with guidance; none without a template
  const t = S.sampleFor({ key: 'x', name: 'Bulletin', template: { secs: [{ title: 'Summary', subs: [] }, { title: 'Details', subs: ['Who', 'When'] }] } });
  assert.deepEqual(t.secs.map(s => s.subs.map(u => u.title)), [['Summary'], ['Who', 'When']]); assert.match(t.secs[1].subs[0].blocks[0].text, /Describe the who here/);
  assert.equal(S.sampleFor({ key: 'y', name: 'Plain', template: null }), null);
});

test('samples through the API; setup’s sample; practice departments in a step', async () => {
  await A('POST', '/api/setup', { username: 'admin', first_name: 'Ada', last_name: 'Admin', password: 'longenough1', deptCode: 'ECC', deptName: 'Emergency Communications', org_name: 'Example County', sample: true });
  const docs = (await A('GET', '/api/docs')).body;
  assert.equal(docs.length, 1); assert.equal(docs[0].type, 'policy'); assert.equal(docs[0].title, S.TITLE.policy);
  assert.equal(JSON.parse((await db('docs').where({ id: docs[0].id }).first()).header).policy, true, 'on the Policy template');
  const dept = (await A('GET', '/api/me')).body.depts[0].id;
  const L = (await A('GET', `/api/samples?dept=${dept}`)).body;
  assert.deepEqual(L.map(x => x.key).sort(), ['agreement', 'policy', 'reference', 'sop', 'training']);
  assert.equal(L.find(x => x.key === 'sop').label, 'A sample SOP');
  const sop = (await A('GET', `/api/samples/sop?dept=${dept}`)).body; assert.equal(sop.title, S.TITLE.sop);
  assert.equal((await A('GET', `/api/samples/other?dept=${dept}`)).status, 404);
  // a training guide made from its sample keeps the acknowledgment suggestion
  const tr = (await A('POST', '/api/docs', { dept_id: dept, title: 'T', type: 'training', content: (await A('GET', `/api/samples/training?dept=${dept}`)).body.content })).body.id;
  assert.equal((await A('GET', `/api/docs/${tr}`)).body.content.ackSuggest, true);
  // a sample agreement: union chosen, MOU on Article 3, Articles 1 and 2 proofread
  const [uid] = await db('unions').insert({ name: 'Office Staff', code: '202', retired: false, created_at: '' });
  const ag = await A('POST', '/api/agreements', { sample: true, dept_id: dept, title: S.TITLE.agreement, union_id: typeof uid === 'object' ? uid.id : uid });
  assert.equal(ag.status, 200, JSON.stringify(ag.body));
  const info = (await A('GET', `/api/docs/${ag.body.id}`)).body;
  assert.equal(info.agreement.proofread.done, 2); assert.equal(info.agreement.amendments.length, 1);
  // practice: a step that adds one of each
  assert.equal((await A('POST', `/api/admin/depts/${dept}/practice/samples`)).status, 400, 'only for practice departments');
  const pd = (await A('POST', '/api/admin/depts', { code: 'TRAIN', name: 'Training class' })).body;
  const pid = pd.id || (await db('departments').where({ code: 'TRAIN' }).first()).id;
  assert.equal((await A('PUT', `/api/admin/depts/${pid}/practice`, { practice: true })).status, 200);
  const f = await A('POST', `/api/admin/depts/${pid}/practice/samples`);
  assert.equal(f.status, 200, JSON.stringify(f.body)); assert.equal(f.body.made.length, 5); assert.equal(f.body.no_union, false);
  assert.equal((await db('docs').where({ dept_id: pid })).length, 5);

  // its sample agreement is listed under the practice department, not as the union's, and only for people in it
  const AL = (await A('GET', '/api/agreements')).body.agreements, pa = AL.find(a => a.practice);
  assert.ok(pa, 'listed for an admin'); assert.match(pa.practice, /Training class \(TRAIN\)/); assert.equal(pa.mine, false);
  assert.ok(AL.slice(AL.indexOf(pa)).every(a => a.practice), 'practice ones come last');
  const viewer = (await A('GET', `/api/roles?dept=${dept}`)).body.roles.find(r => r.key === 'viewer').id;
  const vid = (await A('POST', '/api/admin/users', { username: 'outsider', first_name: 'Out', last_name: 'Sider', password: 'password123' })).body.id;
  await A('PUT', `/api/admin/depts/${dept}/members/${vid}/roles`, { role_ids: [viewer] });
  let cookie = ''; const O = async (m, u, b) => { const r = await fetch(base + u, { method: m, headers: { 'X-PACT': '1', cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return r.json(); };
  await O('POST', '/api/login', { username: 'outsider', password: 'password123' }); await O('POST', '/api/me/password', { current: 'password123', password: 'password1234' });
  assert.ok(!(await O('GET', '/api/agreements')).agreements.some(a => a.practice), 'not for people outside the practice department');
});
