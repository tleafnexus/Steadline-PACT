'use strict';
// RM-50 A sample of each document type. Each sample is generic and fictional, shows what that type
// does in PACT, and opens with a line saying it's a sample to replace or delete. Samples carry no
// organization name or colors: those come from the site and the department (RM-50.6).
//  - sop: a counter opening and closing procedure: sections and subsections, numbered paragraphs
//    with lettered lists, a link to another part, a department-only subsection, definitions and
//    acronyms, a works cited entry and a memo on one paragraph.
//  - policy: the public records sample on the Policy template (Purpose, Scope, Policy, Procedure).
//  - training: a first-week orientation guide with objectives, steps, a checklist and a picture
//    placeholder, with "Require acknowledgment" suggested at publish.
//  - reference: a quick-reference card.
//  - agreement: a short fictional agreement with an opening, articles in its own numbering, an
//    appendix, an amendment (an MOU tagged to an article) and some articles marked proofread.
//  - a department's own type with a template: the template with short guidance in each part.
const crypto = require('crypto');

const uid = () => { let s = ''; const b = crypto.randomBytes(8); for (const x of b) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]; return s; };
const NOTE = kind => `This is a sample ${kind}. It shows what PACT does with this kind of document; replace it with your own, or delete it.`;
const I = x => typeof x === 'string' ? { id: uid(), text: x, items: [] } : { id: uid(), text: x[0], items: x[1].map(I) };
const B = (type, text, items = []) => ({ id: uid(), type, text, items: items.map(I) });
const P = (t, i) => B('p', t, i), T = (t, i) => B('t', t, i), Hd = t => B('h', t);
const SUB = (title, blocks, x) => ({ id: uid(), title, by: '', date: '', restricted: false, blocks, ...(x || {}) });
const SEC = (title, subs, x) => ({ id: uid(), title, restricted: false, subs, ...(x || {}) });
const META = x => ({ org: '', doc: '', start: 1, layout: 'classic', accent: '', logo: '', logoSet: 1, logoMode: 'dept', appr: true, ...x });
const iso = d => d.toISOString().slice(0, 10);
const plus = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return iso(d); };

function sop() {
  const count = P('Count the cash drawer with a second employee and write both totals on the daily count sheet.');
  const before = P('The first employee to arrive will:', ['Turn off the alarm and unlock the staff door', ['Unlock the front door only at opening time', ['Check that the entrance and waiting area are clear', 'Turn on the waiting-area lights']], 'Sign in to the POS terminal', 'Check the PSC phone for messages left overnight']);
  const D = { meta: META({ doc: 'SOP' }), secs: [
    SEC('General', [
      SUB('Purpose', [T(NOTE('SOP')), P('This procedure sets out how employees open and close the public service counter (PSC) each business day, so the counter opens on time, cash is accounted for, and the building is secure overnight.'), P('It applies to every employee assigned to the PSC, including relief staff.')]),
      SUB('Responsibilities', [P('The shift lead makes sure the counter is opened and closed as this procedure describes.'), P('Every employee working the counter follows the cash handling guidelines [@CASH].')]),
    ]),
    SEC('Opening the Counter', [
      SUB('Before Opening', [before, P('The counter opens to the public at the posted time. If it can’t, the shift lead posts a notice at the door and tells the supervisor.')]),
      SUB('Opening Steps', [Hd('Cash drawer'), P('Collect the cash drawer from the safe with a second employee present.'), P('If the opening count doesn’t match the last closing count, stop and follow the count steps in [#=COUNT] before serving anyone.')]),
    ]),
    SEC('Closing the Counter', [
      SUB('Closing Steps', [P('Fifteen minutes before closing, announce that the counter is closing.'), P('Lock the front door at closing time and let anyone already inside finish.'), count, P('Return the drawer to the safe and lock it.')]),
      SUB('After-Hours Contacts', [T('Sample of a department-only part: people outside the department see a placeholder here instead.'), P('If the building can’t be secured, call the on-call supervisor using the number on the department contact list.')], { restricted: true }),
    ]),
  ], refs: [{ id: uid(), key: 'CASH', title: 'Cash Handling Guidelines (a sample reference: replace with your own)', by: 'Finance Office', ver: '2026', url: '' }],
  defs: [
    { id: uid(), term: 'PSC', meaning: 'Public service counter', note: '' },
    { id: uid(), term: 'POS', meaning: 'Point-of-sale terminal', note: '' },
    { id: uid(), term: 'Shift lead', meaning: 'The employee in charge of the counter for the shift', note: '' },
  ], memos: [] };
  // the link to the count paragraph, and a memo on the first opening paragraph
  const open = D.secs[1].subs[1].blocks[2];
  open.text = open.text.replace('[#=COUNT]', `[#=${count.id}]`);
  D.memos.push({ id: uid(), no: 'Memo 0001', title: 'Sample: side entrance while the front door is repaired', date: plus(-7), days: 0, expires: '', review: plus(358), link: '', targets: [before.id], log: [],
    body: 'Sample memo. Until the front door is repaired, the first employee to arrive opens through the side entrance and posts a sign at the front door.' });
  return D;
}

function policy() {
  const recv = P('Any employee who receives a records request forwards it to the records custodian the same business day.');
  const D = { meta: META({ doc: 'Policy', policy: true, cover: false, toc: false, polNo: 'POL-0000' }), secs: [
    SEC('Purpose', [SUB('Purpose', [T(NOTE('policy')), P('This policy sets out how the department receives and responds to requests to inspect public records, so requests are handled promptly, consistently and as the law requires.')])]),
    SEC('Scope', [SUB('Scope', [P('It applies to every employee who receives a records request, whether in person, by phone, by mail or by email.')])]),
    SEC('Policy', [SUB('Policy', [
      P('The department designates a records custodian to receive and respond to records requests.'),
      P('Requests don’t need to be in writing, but the custodian may ask the requester to put a large or unclear request in writing so it can be handled accurately.'),
      P('The custodian responds within the time limits set by the state’s public records law [@PRL].')])]),
    SEC('Procedure', [SUB('Procedure', [
      recv,
      P('The custodian logs each request with:', ['The date and time it was received', 'The requester’s name and contact information', 'A description of the records requested', ['How the requester wants to receive them', ['Inspection in person', 'Paper copies', 'Electronic copies']]]),
      P('If records are withheld or redacted, the custodian explains the reason in writing and cites the exemption that applies.')])]),
  ], refs: [{ id: uid(), key: 'PRL', title: 'The state’s public records law (a sample reference: replace with the citation)', by: '', ver: '', url: '' }],
  defs: [{ id: uid(), term: 'Records custodian', meaning: 'The person the department designates to receive and respond to records requests', note: '' }], memos: [] };
  D.memos.push({ id: uid(), no: 'Memo 0001', title: 'Sample: records request inbox', date: plus(-7), days: 0, expires: '', review: plus(358), link: '', targets: [recv.id], log: [],
    body: 'Sample memo. Until this policy is updated, forward records requests to the department’s shared records inbox instead of directly to the custodian.' });
  return D;
}

function training() {
  // ackSuggest: the publish dialog starts with "Require acknowledgment" ticked (kept with the text)
  return { meta: META({ doc: 'Training guide' }), ackSuggest: true, secs: [
    SEC('Objectives', [SUB('What You’ll Learn', [T(NOTE('training guide')), P('By the end of the first week, a new employee will be able to:', ['Find their way around the work area and the building', 'Sign in to the systems they use every day', 'Explain who to ask for help, and when'])])]),
    SEC('Steps', [
      SUB('Day One', [P('Meet your trainer, who stays with you for the week.'), P('Your trainer will:', ['Give you a tour of the building and emergency exits', 'Set up your accounts', 'Go over this guide with you']),
        T('*Picture placeholder: a photo of the work area, with each station labeled. Replace this line with your own picture.*')]),
      SUB('Days Two to Five', [P('Shadow your trainer for a few hours each day, then take on tasks with your trainer watching.'), P('At the end of each day, write down one question and go over it with your trainer the next morning.')]),
    ]),
    SEC('Checklist', [SUB('Before Working Alone', [T('Go through this list with your trainer. Both of you initial each item on the printed copy.'), P('I can:', ['☐ Find the emergency exits and assembly point', '☐ Sign in to every system I use', '☐ Explain who to call for help after hours', '☐ Find this guide and the other documents I need in PACT'])])]),
  ], refs: [], defs: [], memos: [] };
}

function reference() {
  return { meta: META({ doc: 'Reference', cover: false }), secs: [
    SEC('Phonetic Alphabet', [SUB('Letters', [T(NOTE('reference')), P('Spell names and plates letter by letter: Alpha, Bravo, Charlie, Delta, Echo, Foxtrot, Golf, Hotel, India, Juliet, Kilo, Lima, Mike, November, Oscar, Papa, Quebec, Romeo, Sierra, Tango, Uniform, Victor, Whiskey, X-ray, Yankee, Zulu.')])]),
    SEC('Common Abbreviations', [SUB('Abbreviations', [P('These are used throughout the department’s documents:', ['ETA: estimated time of arrival', 'N/A: not applicable', 'TBD: to be decided'])])]),
  ], refs: [], defs: [], memos: [] };
}

// A short fictional agreement: an opening, articles in its own numbering, one appendix.
function agreement() {
  const art = (num, title, paras) => SEC(title, [SUB('', paras.map((t, i) => ({ ...P(t), num: `${num}.${i + 1}` })), { num: '' })], { num: String(num), kind: 'article' });
  const secs = [
    SEC('AGREEMENT', [SUB('', [T(NOTE('agreement')), P('This Agreement is entered into by Example County (the County) and Example Employees, Local 0000 (the Union).')], { num: '' })], { num: '', kind: 'part' }),
    art(1, 'PURPOSE', ['The purpose of this Agreement is to set out the wages, hours and working conditions of the employees it covers, and to provide an orderly way to settle differences.']),
    art(2, 'RECOGNITION', ['The County recognizes the Union as the exclusive representative of the employees in the bargaining unit listed in Appendix A.']),
    art(3, 'HOURS OF WORK', ['The normal work week is forty (40) hours.', 'Schedules are posted at least fourteen (14) days in advance.', 'Changes to a posted schedule require at least seven (7) days’ notice, except in an emergency.']),
    art(4, 'TERM', ['This Agreement is in effect for three (3) years from the date it is signed, and may be reopened by either party as Article 3 allows.']),
    SEC('BARGAINING UNIT POSITIONS', [SUB('', [P('Clerk'), P('Senior Clerk'), P('Counter Technician')], { num: '' })], { num: 'A', kind: 'appendix' }),
  ];
  return { meta: META({ doc: 'Agreement', appr: false }), refs: [], memos: [], secs };
}

// A department's own type: its template, with short guidance in each part
function fromTemplate(tpl, name) {
  if (!tpl || !Array.isArray(tpl.secs) || !tpl.secs.length) return null;
  return { meta: META({ doc: name || '', policy: !!tpl.policy, ...(tpl.policy ? { cover: false, toc: false } : {}) }), refs: [], defs: [], memos: [],
    secs: tpl.secs.map((s, i) => SEC(s.title, (s.subs && s.subs.length ? s.subs : [s.title]).map((t, j) => SUB(t, [
      ...(i === 0 && j === 0 ? [T(NOTE(name ? name.toLowerCase() : 'document'))] : []),
      P(`Describe the ${String(t).toLowerCase()} here.`)])))) };
}

const BUILT = { sop, policy, training, reference, agreement };
// The sample for a type (null when there's none)
function sampleFor(type) { const t = type && (type.key || type); if (BUILT[t]) return BUILT[t](); if (type && type.template) return fromTemplate(typeof type.template === 'string' ? JSON.parse(type.template) : type.template, type.name); return null; }
const LABEL = { sop: 'A sample SOP', policy: 'A sample policy', training: 'A sample training guide', reference: 'A sample reference', agreement: 'A sample agreement' };
const TITLE = { sop: 'Sample SOP: Opening and Closing the Public Service Counter', policy: 'Sample Policy: Public Records Requests', training: 'Sample Training Guide: Your First Week', reference: 'Sample Reference: Phonetic Alphabet and Abbreviations', agreement: 'Sample Agreement: Example County and Example Employees, Local 0000' };

// After a sample agreement is made: an MOU on Article 3, and Articles 1 and 2 marked proofread
async function agreementExtras(db, docId, content, user) {
  const at = new Date().toISOString(), by = `${user.name} (sample)`;
  const a3 = content.secs.find(s => s.kind === 'article' && s.num === '3'), a1 = content.secs.find(s => s.num === '1'), a2 = content.secs.find(s => s.num === '2');
  if (a3) await db('agr_amendments').insert({ doc_id: docId, title: 'MOU 0001 (sample)', kind: 'MOU', signed_on: plus(-30), effective_on: plus(-30), ends_on: null, articles: JSON.stringify([a3.id]),
    paras: JSON.stringify([{ id: uid(), text: 'Sample MOU. The parties agree that, for this year only, schedules under Article 3 may be posted ten (10) days in advance.' }]), signed_file: null, created_by: user.id, created_name: user.name, created_at: at });
  for (const s of [a1, a2].filter(Boolean)) await db('agr_articles').insert({ doc_id: docId, sec_id: s.id, page: null, proofread_by: user.id, proofread_name: by, proofread_at: at });
}

function mount(app, H) {
  const { wrap, need, fail, audit } = H;
  const { db } = require('./db');
  const { makeCtx, can } = require('./access');
  // Which types in a department have a sample, and what it's called
  async function typeFor(key, deptId) { const T = await H.docType(key, deptId); return T && (BUILT[T.key] || T.template) ? T : null; }
  app.get('/api/samples', wrap(async (req, res) => {
    need(req); const deptId = Number(req.query.dept);
    const types = await db('doc_types').where({ retired: false }).where(q => q.whereNull('dept_id').orWhere({ dept_id: deptId })).select('key', 'name', 'template');
    res.json(types.filter(t => BUILT[t.key] || (t.template && sampleFor(t))).map(t => ({ key: t.key, label: LABEL[t.key] || `A sample ${t.name.toLowerCase()}`, title: TITLE[t.key] || `Sample ${t.name}` })));
  }));
  app.get('/api/samples/:type', wrap(async (req, res) => {
    need(req); const T = await typeFor(req.params.type, Number(req.query.dept));
    const c = T && sampleFor(T); if (!c) fail(404, 'There’s no sample for that type.');
    res.json({ content: c, title: TITLE[T.key] || `Sample ${T.name}` });
  }));
  // RM-50.6: a practice department filled with one of each sample, in a step
  app.post('/api/admin/depts/:did/practice/samples', wrap(async (req, res) => {
    const u = need(req), deptId = Number(req.params.did), PM = await H.practiceMap(), d = PM.get(deptId);
    if (!d) fail(400, 'Samples are added in a step only to practice departments.');
    const ctx = await makeCtx(u); if (!can(ctx, deptId, 'edit') && !u.is_admin) fail(403, `You need to be an editor in ${d.code}.`);
    const made = [];
    for (const key of ['sop', 'policy', 'training', 'reference']) {
      const T = await H.docType(key, deptId); if (!T || T.retired) continue;
      const content = sampleFor(T); let id;
      await db.transaction(async trx => { id = await H.createDoc(trx, { userId: u.id, deptId, title: TITLE[key], type: key, visibility: 'all', content }); });
      const tpl = (() => { try { return JSON.parse(T.template || 'null'); } catch (e) { return null; } })();
      if (tpl && tpl.policy) { const row = await db('docs').where({ id }).first(); await db('docs').where({ id }).update({ header: JSON.stringify({ ...JSON.parse(row.header || '{}'), policy: true, cover: false, toc: false }) }); }
      made.push({ id, title: TITLE[key] });
    }
    // an agreement too, when there's a union to give it
    const union = await db('unions').where({ retired: false }).orderBy('id').first();
    let agreement = null;
    if (union) { agreement = await H.sampleAgreement(u, deptId, union.id); made.push({ id: agreement, title: TITLE.agreement }); }
    await audit(req, deptId, 'practice.samples', `dept:${deptId}`, { made: made.map(m => m.title) });
    res.json({ ok: true, made, no_union: !union });
  }));
}

module.exports = { mount, sampleFor, LABEL, TITLE, agreementExtras, fromTemplate };
