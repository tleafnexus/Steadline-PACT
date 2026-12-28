/*PACK-RULES-START*/
/* RM-51 starter pack rules, format_version 1. One copy, used by PACT's import (server/starter.js) and,
   copied in by tools/build-builder.js, by the starter pack builder page (builder/), so both accept
   and clean a pack the same way. Pure: no database, no browser. check(pack, PT) needs the theme code
   (PT, from the THEME-CORE block of public/index.html) for the contrast check. See docs/starter-packs.md. */
const SP = (() => {
  const FORMAT = 'pact-starter-pack', VERSION = 1;
  // what a pack can say about the default printed header: the keys of PACT's built-in header (server/defaults.js)
  // (the same as BUILTIN_HEADER in server/defaults.js; a test keeps them equal)
  const HEADER_DEFAULTS = { layout: 'classic', accent: '', font: 'arial', logoMode: 'dept', appr: true, toc: true, cover: true, back: 'auto', pgnum: 'cont', pgOf: false, coverDue: false, chgAll: 50, rwPct: 60, duplex: 'double', blankNote: true };
  const HEADER_KEYS = Object.keys(HEADER_DEFAULTS);
  const HEADER_CHOICES = {
    layout: [['classic', 'Classic (binder)'], ['modern', 'Modern band'], ['minimal', 'Minimal']],
    font: [['arial', 'Arial'], ['calibri', 'Calibri'], ['source', 'Source Sans']],
    logoMode: [['dept', 'The department’s logo (or the organization’s)'], ['none', 'No logo']],
    back: [['auto', 'Automatic'], ['always', 'Always'], ['never', 'Never']],
    pgnum: [['cont', 'Continuous'], ['sec', 'By section'], ['none', 'None']],
    duplex: [['double', 'Double-sided'], ['single', 'One-sided']],
  };
  const TRIGGERS = [['created', 'when it’s created'], ['obsolete', 'when it’s superseded or retired'], ['archived', 'when it’s archived'], ['term_end', 'when an agreement’s term ends']];
  const ACTIONS = [['transfer', 'Transfer to the archives'], ['destroy', 'Destroy']];
  const BUILTIN_TYPES = [['sop', 'SOP'], ['policy', 'Policy'], ['training', 'Training guide'], ['reference', 'Reference'], ['other', 'Other'], ['agreement', 'Agreement']];
  const LIMITS = { org_name: 120, help_contact: 300, logo: 2.2e6, theme_name: 60, union_name: 120, union_code: 30, type_key: 30, type_name: 60, template_secs: 40, template_subs: 60, template_title: 200,
    rule_name: 120, rule_ref: 200, rule_note: 1000, years: 200, leads: 4, lead_max: 730, package_min: 1, package_max: 120, legal_label: 80, reason: 200, reasons: 40, header_text: 300 };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const LOGO = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;
  const typeKey = v => str(v, LIMITS.type_key).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  function cleanTemplate(t) {
    if (!t || typeof t !== 'object') return null;
    const s = x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, LIMITS.template_title);
    const secs = (Array.isArray(t.secs) ? t.secs : []).slice(0, LIMITS.template_secs).map(x => ({ title: s(x && x.title), subs: (Array.isArray(x && x.subs) ? x.subs : []).slice(0, LIMITS.template_subs).map(s).filter(Boolean) })).filter(x => x.title);
    if (!secs.length && !t.policy) return null;
    return { policy: !!t.policy, secs };
  }
  // The header default, kept to what PACT stores: known keys, plain values, text kept short
  function cleanHeader(h) {
    const out = {};
    for (const [k, v] of Object.entries(h || {})) {
      if (!HEADER_KEYS.includes(k)) continue;
      if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) out[k] = typeof v === 'string' ? v.slice(0, LIMITS.header_text) : v;
    }
    if (out.accent && !/^#[0-9a-f]{6}$/i.test(out.accent)) delete out.accent;
    return out;
  }
  // check(pack, PT): { errors: [plain-language problems; none means PACT will import it], clean: the pack as PACT reads it }
  function check(p, PT) {
    const errors = [], c = {};
    if (!p || typeof p !== 'object' || Array.isArray(p) || p.format !== FORMAT) return { errors: ['This isn’t a PACT starter pack (its “format” should be “pact-starter-pack”).'], clean: null };
    if (Number(p.format_version) !== VERSION) return { errors: ['This starter pack was made by a newer PACT. Update PACT, then try again.'], clean: null };
    if (p.name !== undefined) c.name = str(p.name, 120);
    if (p.org_name !== undefined) c.org_name = str(p.org_name, LIMITS.org_name);
    if (p.help_contact !== undefined) c.help_contact = str(p.help_contact, LIMITS.help_contact);
    if (p.logo) { if (typeof p.logo !== 'string' || !LOGO.test(p.logo) || p.logo.length > LIMITS.logo) errors.push('The logo isn’t a PNG, JPEG or WebP picture (or it’s over 1.5 MB).'); else c.logo = p.logo; }
    if (p.theme) {
      const t = PT.clean(p.theme);
      if (!t) errors.push('The theme needs six colors, each written like #1d4f7a.');
      else { const bad = PT.check(PT.resolve(t)); if (bad.length) errors.push(`People couldn’t read the theme (${bad.length} color pair${bad.length === 1 ? '' : 's'} below WCAG AA).`); else c.theme = t; }
    }
    if (p.header_default && typeof p.header_default === 'object' && !Array.isArray(p.header_default)) { const h = cleanHeader(p.header_default); if (Object.keys(h).length) c.header_default = h; }
    if (Array.isArray(p.unions)) c.unions = p.unions.map(u => ({ name: str(u && u.name, LIMITS.union_name), code: str(u && u.code, LIMITS.union_code) }))
      .filter((u, i, all) => u.name && all.findIndex(x => x.name.toLowerCase() === u.name.toLowerCase()) === i);
    if (Array.isArray(p.doc_types)) {
      c.doc_types = [];
      for (const t of p.doc_types) {
        const key = typeKey(t && t.key), name = str(t && t.name, LIMITS.type_name);
        if (!key || !name) { errors.push(`Each document type needs a key and a name${name ? ` (“${name}” has no key)` : ''}.`); continue; }
        if (BUILTIN_TYPES.some(b => b[0] === key)) { errors.push(`“${key}” is one of PACT’s own document types; give “${name}” another key.`); continue; }
        if (c.doc_types.some(x => x.key === key)) { errors.push(`Two document types use the key “${key}”.`); continue; }
        c.doc_types.push({ key, name, visibility: t.visibility === 'department' ? 'department' : 'all', template: cleanTemplate(t.template) });
      }
    }
    if (Array.isArray(p.retention_rules)) {
      c.retention_rules = [];
      for (const r of p.retention_rules) {
        const name = str(r && r.name, LIMITS.rule_name);
        if (!name) { errors.push('Each retention rule needs a name.'); continue; }
        if (c.retention_rules.some(x => x.name.toLowerCase() === name.toLowerCase())) { errors.push(`Two retention rules are called “${name}”.`); continue; }
        if (!TRIGGERS.some(x => x[0] === r.trigger) || !ACTIONS.some(x => x[0] === r.action)) { errors.push(`The rule “${name}” needs a trigger (created, obsolete, archived or term_end) and an action (transfer or destroy).`); continue; }
        if (!r.permanent && !(Number.isInteger(r.years) && r.years >= 0 && r.years <= LIMITS.years)) { errors.push(`The rule “${name}” needs a number of years to keep (0 to ${LIMITS.years}), or to be permanent.`); continue; }
        if (r.after_years != null && r.after_years !== '' && !(Number.isInteger(r.after_years) && r.after_years >= 0 && r.after_years <= LIMITS.years)) { errors.push(`The rule “${name}” has a delay that isn’t a whole number of years.`); continue; }
        c.retention_rules.push({ name, ref: str(r.ref, LIMITS.rule_ref), permanent: !!r.permanent, years: r.permanent ? null : r.years, trigger: r.trigger, action: r.action,
          after_years: Number.isInteger(r.after_years) ? r.after_years : null, note: str(r.note, LIMITS.rule_note),
          doc_types: Array.isArray(r.doc_types) ? [...new Set(r.doc_types.map(x => typeKey(x)).filter(Boolean))] : [], memos: !!r.memos });
      }
      if (c.retention_rules.filter(r => r.memos).length > 1) errors.push('Only one retention rule can be the rule for memos.');
    }
    if (p.records && typeof p.records === 'object' && !Array.isArray(p.records)) {
      const x = {}, R = p.records;
      if (Array.isArray(R.leads)) { const L = R.leads.map(Number); if (L.some(n => !(Number.isInteger(n) && n > 0 && n <= LIMITS.lead_max))) errors.push(`Reminder lead times are whole days from 1 to ${LIMITS.lead_max}.`); x.leads = [...new Set(L.filter(n => Number.isInteger(n) && n > 0 && n <= LIMITS.lead_max))].slice(0, LIMITS.leads); }
      if (R.package_months !== undefined) { if (!(Number.isInteger(R.package_months) && R.package_months >= LIMITS.package_min && R.package_months <= LIMITS.package_max)) errors.push(`Superseded-version packages are offered every ${LIMITS.package_min} to ${LIMITS.package_max} months.`); else x.package_months = R.package_months; }
      if (typeof R.legal_required === 'boolean') x.legal_required = R.legal_required;
      if (R.legal_label) x.legal_label = str(R.legal_label, LIMITS.legal_label);
      if (Array.isArray(R.release_reasons)) x.release_reasons = [...new Set(R.release_reasons.map(v => str(v, LIMITS.reason)).filter(Boolean))].slice(0, LIMITS.reasons);
      if (typeof R.include_data === 'boolean') x.include_data = R.include_data;
      if (Object.keys(x).length) c.records = x;
    }
    return { errors, clean: c };
  }
  return { FORMAT, VERSION, HEADER_DEFAULTS, HEADER_KEYS, HEADER_CHOICES, TRIGGERS, ACTIONS, BUILTIN_TYPES, LIMITS, cleanTemplate, cleanHeader, check };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SP;
/*PACK-RULES-END*/
