'use strict';
// RM-55 Organization-wide documents ("Required Reading"). Documents that apply to every employee
// (personnel rules, administrative instructions, organization policies) are shown once to everyone,
// above "Your departments", while the issuing office still owns, edits and approves them.
//  - Categories, kept by site admins: a name, an order, and which departments may publish into each.
//    The heading over them is a setting ("Organization-wide" unless the site names it).
//  - A document can be made organization-wide only if it's open to everyone and its department is
//    allowed in the category. Only people who can approve and publish there set, change or remove it,
//    and the change waits for the document's next publish (docs.org_cat_next; -1 takes it out), so it
//    goes through that department's normal sign-off.
//  - Optionally (off by default) a site admin confirms a document's first move in (docs.org_cat_wait)
//    before it shows; once confirmed (docs.org_confirmed), later versions publish as usual.
//  - Every addition, change and removal is logged, and site admins get a notice.
// Nobody gains access: these documents are open to everyone already. This only changes where they're
// listed, and who may put them there.
const { db } = require('./db');
const N = require('./notify');
const { J } = require('./access');

const DEF = { heading: 'Organization-wide', confirm: false };
const now = () => new Date().toISOString();
async function settings() { return { ...DEF, ...((await N.getSetting('orgwide')) || {}) }; }
async function categories() { return (await db('org_categories').orderBy([{ column: 'ord' }, { column: 'id' }])).map(c => ({ id: c.id, name: c.name, ord: c.ord, dept_ids: J(c.dept_ids, []) })); }

function mount(app, H) {
  const { wrap, need, fail, str, audit, ctxDoc } = H;
  const mustSite = req => { need(req); if (!req.user.is_admin) fail(403, 'Only site admins can change this.'); };
  const admins = async () => (await db('users').where({ is_admin: true, active: true }).select('id')).map(u => u.id);
  const catName = async id => ((await db('org_categories').where({ id }).first()) || {}).name || 'a category that was deleted';
  const tell = async (req, doc, title) => N.notify((await admins()).filter(id => !req || id !== req.user.id), { cat: 'admin', kind: 'orgwide.change', actor: req ? req.user.id : null, doc_id: doc.id, link: `#doc-${doc.id}`, title });

  // What everyone needs to list them: the heading, and the categories in order (with who may publish
  // into each, so an approver sees which ones are open to their department).
  app.get('/api/orgwide', wrap(async (req, res) => {
    need(req);
    const s = await settings();
    res.json({ heading: s.heading, confirm: !!s.confirm, categories: await categories() });
  }));

  app.put('/api/admin/orgwide', wrap(async (req, res) => {
    mustSite(req);
    const b = req.body || {}, s = await settings(), up = { ...s };
    if (b.heading !== undefined) up.heading = str(b.heading, 60) || DEF.heading;
    if (b.confirm !== undefined) up.confirm = !!b.confirm;
    await N.putSetting('orgwide', up);
    await audit(req, null, 'orgwide.settings', 'orgwide', { heading: up.heading, confirm: up.confirm });
    res.json(up);
  }));

  const deptList = async v => { const ids = [...new Set((Array.isArray(v) ? v : []).map(Number).filter(Boolean))]; const have = (await db('departments').whereIn('id', ids).select('id')).map(d => d.id); return ids.filter(id => have.includes(id)); };
  app.post('/api/admin/orgwide/categories', wrap(async (req, res) => {
    mustSite(req);
    const name = str(req.body.name, 80); if (!name) fail(400, 'Give the category a name.');
    const L = await categories();
    if (L.some(c => c.name.toLowerCase() === name.toLowerCase())) fail(409, 'There’s already a category with that name.');
    const dept_ids = await deptList(req.body.dept_ids);
    const [id] = (await db('org_categories').insert({ name, ord: L.length ? Math.max(...L.map(c => c.ord)) + 1 : 1, dept_ids: JSON.stringify(dept_ids), created_at: now() }).returning('id')).map(r => r.id ?? r);
    await audit(req, null, 'orgwide.category', `orgcat:${id}`, { name, dept_ids });
    res.json({ id });
  }));
  app.put('/api/admin/orgwide/categories/:id', wrap(async (req, res) => {
    mustSite(req);
    const c = await db('org_categories').where({ id: Number(req.params.id) }).first(); if (!c) fail(404, 'That category doesn’t exist.');
    const up = {};
    if (req.body.name !== undefined) { const name = str(req.body.name, 80); if (!name) fail(400, 'Give the category a name.');
      if ((await categories()).some(x => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) fail(409, 'There’s already a category with that name.'); up.name = name; }
    if (req.body.dept_ids !== undefined) up.dept_ids = JSON.stringify(await deptList(req.body.dept_ids));
    // Move up or down: swap places with the neighbour
    if (req.body.move === 'up' || req.body.move === 'down') {
      const L = await categories(), i = L.findIndex(x => x.id === c.id), j = req.body.move === 'up' ? i - 1 : i + 1;
      if (j >= 0 && j < L.length) await db.transaction(async trx => { for (const [k, x] of L.entries()) await trx('org_categories').where({ id: x.id }).update({ ord: k === i ? j : k === j ? i : k }); });
    }
    if (Object.keys(up).length) await db('org_categories').where({ id: c.id }).update(up);
    await audit(req, null, 'orgwide.category', `orgcat:${c.id}`, { name: up.name, dept_ids: up.dept_ids ? J(up.dept_ids, []) : undefined, move: req.body.move });
    res.json({ ok: true });
  }));
  app.delete('/api/admin/orgwide/categories/:id', wrap(async (req, res) => {
    mustSite(req);
    const id = Number(req.params.id), c = await db('org_categories').where({ id }).first(); if (!c) fail(404, 'That category doesn’t exist.');
    const used = await db('docs').whereNull('deleted_at').where(w => w.where({ org_cat_id: id }).orWhere({ org_cat_next: id }).orWhere({ org_cat_wait: id })).count({ n: '*' }).first();
    if (Number(used.n)) fail(409, `${used.n} document${Number(used.n) === 1 ? ' is' : 's are'} in “${c.name}” or on the way in. Their departments move them to another category first.`);
    await db('org_categories').where({ id }).del();
    await audit(req, null, 'orgwide.category.delete', `orgcat:${id}`, { name: c.name });
    res.json({ ok: true });
  }));

  // A document's place: set, change or remove it at its next publish. Approvers in its department only.
  app.put('/api/docs/:id/orgwide', wrap(async (req, res) => {
    const { doc, acc } = await ctxDoc(req, req.params.id);
    if (!acc.approve) fail(403, 'Only people who can approve and publish in its department can change this.');
    if (doc.archived_at) fail(409, 'This document is archived, so it’s read-only.');
    if (doc.type === 'agreement') fail(400, 'Agreements are listed on the Agreements page.');
    const s = await settings(), cid = req.body.category_id ? Number(req.body.category_id) : null;
    let next;
    if (!cid) next = doc.org_cat_id || doc.org_cat_wait ? -1 : null;
    else {
      const c = (await categories()).find(x => x.id === cid);
      if (!c) fail(404, 'That category doesn’t exist.');
      if (!c.dept_ids.includes(doc.dept_id)) fail(403, `This department can’t publish into “${c.name}”. A site admin decides which departments can.`);
      if (doc.visibility !== 'all') fail(400, `Only documents open to everyone can be in ${s.heading}. Open it to everyone first.`);
      next = cid === doc.org_cat_id && !doc.org_cat_wait ? null : cid;
    }
    if (next === (doc.org_cat_next ?? null)) return res.json({ next });
    await db('docs').where({ id: doc.id }).update({ org_cat_next: next });
    await audit(req, doc.dept_id, 'doc.orgwide.next', `doc:${doc.id}`, { title: doc.title, category: next > 0 ? await catName(next) : undefined, remove: next === -1 || undefined, cancel: next === null || undefined });
    res.json({ next });
  }));

  // Called by every publish: the waiting change takes effect now.
  H.orgAfterPublish = async (req, d0) => {
    const doc = await db('docs').where({ id: d0.id }).first();
    if (!doc || doc.org_cat_next == null) return null;
    const s = await settings(), next = doc.org_cat_next;
    if (next === -1) {
      const was = doc.org_cat_id || doc.org_cat_wait;
      await db('docs').where({ id: doc.id }).update({ org_cat_id: null, org_cat_wait: null, org_cat_next: null });
      await audit(req, doc.dept_id, 'doc.orgwide.remove', `doc:${doc.id}`, { title: doc.title, category: was ? await catName(was) : undefined });
      await tell(req, doc, `“${doc.title}” was taken out of ${s.heading}`);
      return { removed: true };
    }
    const c = await db('org_categories').where({ id: next }).first();
    if (!c || !J(c.dept_ids, []).includes(doc.dept_id) || doc.visibility !== 'all') { await db('docs').where({ id: doc.id }).update({ org_cat_next: null }); return null; }
    if (s.confirm && !doc.org_confirmed) {
      await db('docs').where({ id: doc.id }).update({ org_cat_wait: next, org_cat_next: null });
      await audit(req, doc.dept_id, 'doc.orgwide.ask', `doc:${doc.id}`, { title: doc.title, category: c.name });
      await N.notify(await admins(), { cat: 'admin', kind: 'orgwide.confirm', actor: req ? req.user.id : null, doc_id: doc.id, link: '#admin/site/orgwide', title: `Please confirm “${doc.title}” for ${s.heading} → ${c.name}` });
      return { waiting: c.name };
    }
    const moved = !!doc.org_cat_id;
    await db('docs').where({ id: doc.id }).update({ org_cat_id: next, org_cat_wait: null, org_cat_next: null, org_confirmed: true });
    await audit(req, doc.dept_id, moved ? 'doc.orgwide.move' : 'doc.orgwide.add', `doc:${doc.id}`, { title: doc.title, category: c.name });
    await tell(req, doc, moved ? `“${doc.title}” moved to ${s.heading} → ${c.name}` : `“${doc.title}” is now in ${s.heading} → ${c.name}`);
    return { category: c.name };
  };

  // Site admins: documents waiting for their OK, and the answer
  app.get('/api/admin/orgwide/waiting', wrap(async (req, res) => {
    mustSite(req);
    const L = await db('docs').join('departments', 'departments.id', 'docs.dept_id').whereNotNull('docs.org_cat_wait').whereNull('docs.deleted_at')
      .select('docs.id', 'docs.title', 'docs.org_cat_wait', 'departments.code as dept_code', 'docs.published_version');
    const C = await categories();
    res.json(L.map(d => ({ id: d.id, title: d.title, dept: d.dept_code, version: d.published_version, category: (C.find(c => c.id === d.org_cat_wait) || {}).name || '' })));
  }));
  app.post('/api/admin/orgwide/waiting/:id', wrap(async (req, res) => {
    mustSite(req);
    const doc = await db('docs').where({ id: Number(req.params.id) }).first();
    if (!doc || !doc.org_cat_wait) fail(404, 'That document isn’t waiting.');
    const s = await settings(), c = await catName(doc.org_cat_wait), ok = !!req.body.ok;
    if (ok && doc.visibility !== 'all') fail(409, 'It’s no longer open to everyone, so it can’t be shown to everyone.');
    if (ok) await db('docs').where({ id: doc.id }).update({ org_cat_id: doc.org_cat_wait, org_cat_wait: null, org_confirmed: true });
    else await db('docs').where({ id: doc.id }).update({ org_cat_wait: null });
    const note = str(req.body.note, 500);
    await audit(req, doc.dept_id, ok ? 'doc.orgwide.confirm' : 'doc.orgwide.decline', `doc:${doc.id}`, { title: doc.title, category: c, note: note || undefined });
    // the department's approvers hear the answer
    const appr = (await N.deptMembers(doc.dept_id, 'approve')).filter(id => id !== req.user.id);
    await N.notify(appr, { cat: 'drafts', kind: 'orgwide.answer', actor: req.user.id, doc_id: doc.id, link: `#doc-${doc.id}`,
      title: ok ? `“${doc.title}” is now in ${s.heading} → ${c}` : `“${doc.title}” wasn’t added to ${s.heading}`, body: note || null });
    res.json({ ok: true });
  }));
}

module.exports = { mount, settings, categories };
