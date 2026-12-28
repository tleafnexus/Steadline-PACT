'use strict';
// RM-51: the starter pack builder page and PACT's import can't drift apart.
//  - the page carries today's theme code and pack rules (tools/build-builder.js --check)
//  - a pack made by the page's own code imports into PACT, and every setting arrives
//  - the page keeps fields it doesn't know, and refuses what PACT refuses, with the same words
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const vm = require('vm');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pact-builder-'));
const { app, migrate } = require('../server/index.js');
const { db } = require('../server/db.js');
const { BUILTIN_HEADER } = require('../server/defaults.js');
const builder = require('../tools/build-builder.js');
let server, base;
before(async () => { await migrate(); server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { server.closeAllConnections(); server.close(); await db.destroy(); });
const client = () => { let cookie = ''; return async (method, url, body) => {
  const r = await fetch(base + url, { method, headers: { 'X-PACT': '1', cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, body: await r.json() };
}; };
const A = client();

// The page's own code, run as the browser runs it: theme code, pack rules and the builder's core
const page = fs.readFileSync(builder.PAGE, 'utf8');
const grab = name => { const m = page.match(new RegExp(`/\\*${name}-START\\*/([\\s\\S]*?)/\\*${name}-END\\*/`)); assert.ok(m, `the page has its ${name} block`); return m[1]; };
const B = vm.runInNewContext(`${grab('THEME-CORE')};${grab('PACK-RULES')};${grab('BUILDER-CORE')};({PT,SP,packFrom,textToSecs,tplToText,slug})`, {});
const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('the page carries the current theme code and pack rules', () => {
  assert.equal(builder.build(), page, 'builder/starter-pack-builder.html is out of date: run node tools/build-builder.js');
  assert.deepEqual(B.SP.HEADER_DEFAULTS, BUILTIN_HEADER, 'the pack rules know the same header settings as PACT');
  assert.ok(!/<script[^>]+src=|<link[^>]+href="(?!data:)|@import|url\(http/i.test(page), 'nothing is loaded from elsewhere');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(page), 'nothing is sent anywhere');
});

test('a pack made by the builder imports, and every setting arrives', async () => {
  await A('POST', '/api/setup', { username: 'admin', first_name: 'Ada', last_name: 'Admin', password: 'longenough1', deptCode: 'ECC', deptName: 'Emergency Communications' });
  // the working copy, as the page's forms leave it
  const P = { format: 'pact-starter-pack', format_version: 1, name: '  Example setup ', org_name: 'Example County', help_contact: 'Records office, ext. 1234', logo: LOGO,
    theme: { name: 'Harbor', base: { primary: '#1d4f7a', dark: '#0f2a44', soft: '#9fb3c8', attention: '#c2410c', tint: '#eaf1f8', text: '#1c2430' }, over: { light: {}, dark: {} } },
    header_default: { ...B.SP.HEADER_DEFAULTS, layout: 'modern', font: 'calibri', accent: '#224466', cover: false, pgOf: true, chgAll: 40 },
    unions: [{ name: 'Office Staff Association', code: '202' }, { name: 'Field Workers', code: '' }],
    doc_types: [{ key: B.slug('Bulletin'), name: 'Bulletin', visibility: 'all', template: { policy: false, secs: B.textToSecs('Purpose\n- Why\nDetails\n  - Steps\n• Contacts') } },
      { key: 'memo-form', name: 'Memo form', visibility: 'department' }],
    retention_rules: [{ name: 'Policies and procedures', ref: 'Schedule 1.1', permanent: false, years: 6, trigger: 'obsolete', action: 'transfer', after_years: 1, note: 'After superseded', doc_types: ['policy', 'bulletin'], memos: true },
      { name: 'Agreements', ref: '', permanent: true, years: null, trigger: 'term_end', action: 'destroy', after_years: null, note: '', doc_types: ['agreement'], memos: false }],
    records: { leads: [60, 14], package_months: 24, legal_required: false, legal_label: 'Counsel sign-off', release_reasons: ['Personal information', 'Security'], include_data: false } };
  const { pack, errors } = B.packFrom(P, B.SP, B.PT);
  assert.deepEqual(errors, []);
  assert.equal(pack.name, 'Example setup');
  assert.deepEqual(Object.keys(pack).slice(0, 3), ['format', 'format_version', 'name']);
  assert.deepEqual(pack.doc_types[0].template.secs, [{ title: 'Purpose', subs: ['Why'] }, { title: 'Details', subs: ['Steps', 'Contacts'] }]);
  assert.equal(B.tplToText(pack.doc_types[0].template), 'Purpose\n  - Why\nDetails\n  - Steps\n  - Contacts');

  // a file goes through JSON, as the download does
  const sent = JSON.parse(JSON.stringify(pack));
  const pre = await A('POST', '/api/admin/starter-pack', { pack: sent });
  assert.equal(pre.status, 200, JSON.stringify(pre.body)); assert.ok(pre.body.changes.length >= 8);
  assert.equal((await A('POST', '/api/admin/starter-pack', { pack: sent, apply: true })).status, 200);

  // everything arrived: read it back the way PACT exports it
  const r = await fetch(base + '/api/admin/starter-pack', { headers: { cookie: '' } }); assert.equal(r.status, 401);
  const X = (await A('GET', '/api/admin/starter-pack')).body;
  assert.equal(X.org_name, 'Example County'); assert.equal(X.help_contact, 'Records office, ext. 1234'); assert.equal(X.logo, LOGO);
  assert.equal(X.theme.name, 'Harbor'); assert.deepEqual(X.theme.base, P.theme.base);
  assert.equal((await A('GET', '/api/theme')).body.active === 'neutral', false, 'the theme is in use');
  for (const k of ['layout', 'font', 'accent', 'cover', 'pgOf', 'chgAll']) assert.deepEqual(X.header_default[k], P.header_default[k], `header ${k}`);
  assert.deepEqual(X.unions.map(u => [u.name, u.code]).sort(), [['Field Workers', ''], ['Office Staff Association', '202']]);
  const bt = X.doc_types.find(t => t.key === 'bulletin'); assert.equal(bt.name, 'Bulletin'); assert.equal(bt.visibility, 'all'); assert.deepEqual(bt.template, pack.doc_types[0].template);
  const mf = X.doc_types.find(t => t.key === 'memo-form'); assert.equal(mf.visibility, 'department'); assert.equal(mf.template, null);
  const R1 = X.retention_rules.find(x => x.name === 'Policies and procedures');
  assert.equal(R1.ref, 'Schedule 1.1'); assert.equal(R1.years, 6); assert.equal(R1.permanent, false); assert.equal(R1.trigger, 'obsolete'); assert.equal(R1.action, 'transfer'); assert.equal(R1.after_years, 1); assert.equal(R1.note, 'After superseded');
  assert.deepEqual(R1.doc_types.sort(), ['bulletin', 'policy']); assert.equal(R1.memos, true);
  const R2 = X.retention_rules.find(x => x.name === 'Agreements'); assert.equal(R2.permanent, true); assert.equal(R2.trigger, 'term_end'); assert.equal(R2.action, 'destroy'); assert.deepEqual(R2.doc_types, ['agreement']); assert.equal(R2.memos, false);
  assert.deepEqual(X.records, P.records);

  // and PACT's own export opens in the builder and goes out again unchanged
  const again = B.packFrom(JSON.parse(JSON.stringify(X)), B.SP, B.PT);
  assert.deepEqual(again.errors, []);
  for (const k of ['org_name', 'logo', 'theme', 'unions', 'doc_types', 'retention_rules', 'records', 'exported_at']) assert.deepEqual(again.pack[k], X[k], k);
});

test('fields the builder doesn’t know are kept; what PACT refuses, the builder refuses', async () => {
  const P = { format: 'pact-starter-pack', format_version: 1, org_name: 'X', from_a_newer_pact: { a: 1 }, unions: [{ name: 'U', code: '1', colour: 'red' }], records: { leads: [30], future: true } };
  const { pack, errors } = B.packFrom(P, B.SP, B.PT);
  assert.deepEqual(errors, []);
  assert.deepEqual(pack.from_a_newer_pact, { a: 1 }); assert.equal(pack.unions[0].colour, 'red'); assert.equal(pack.records.future, true);
  assert.equal((await A('POST', '/api/admin/starter-pack', { pack })).status, 200, 'PACT ignores them');

  const unreadable = { name: 'Low', base: { primary: '#1d4f7a', dark: '#0f2a44', soft: '#9fb3c8', attention: '#c2410c', tint: '#eaf1f8', text: '#1c2430' }, over: { light: { ink: '#eeeeee' }, dark: {} } };
  const cases = [
    { theme: unreadable },
    { theme: { name: 'Bad', base: { primary: 'blue' } } },
    { logo: 'data:image/gif;base64,R0lGOD==' },
    { doc_types: [{ key: 'policy', name: 'Another policy' }] },
    { doc_types: [{ key: 'a', name: 'A' }, { key: 'a', name: 'B' }] },
    { retention_rules: [{ name: 'R', trigger: 'whenever', action: 'transfer', permanent: true }] },
    { retention_rules: [{ name: 'R', trigger: 'created', action: 'destroy' }] },
    { retention_rules: [{ name: 'R', trigger: 'created', action: 'destroy', permanent: true, memos: true }, { name: 'S', trigger: 'created', action: 'destroy', permanent: true, memos: true }] },
    { records: { leads: [0] } },
    { records: { package_months: 500 } },
  ];
  for (const c of cases) {
    const { pack: p, errors: e } = B.packFrom({ format: 'pact-starter-pack', format_version: 1, ...c }, B.SP, B.PT);
    assert.ok(e.length, `the builder refuses ${JSON.stringify(c).slice(0, 80)}`);
    const res = await A('POST', '/api/admin/starter-pack', { pack: p });
    assert.equal(res.status, 400, `PACT refuses ${JSON.stringify(c).slice(0, 80)}`);
    assert.ok(res.body.error.startsWith(e[0]), `same words: ${res.body.error} / ${e[0]}`);
  }
});
