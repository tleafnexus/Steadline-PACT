#!/usr/bin/env node
'use strict';
// RM-51: copies PACT's theme code (public/index.html, THEME-CORE block) and pack rules (server/pack-rules.js)
// into the starter pack builder page, so the page checks a pack exactly as PACT's import does.
//   node tools/build-builder.js          update builder/starter-pack-builder.html
//   node tools/build-builder.js --check  exit 1 if the page is out of date (the tests run this)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const PAGE = path.join(root, 'builder', 'starter-pack-builder.html');
const block = (src, name, where) => {
  const m = src.match(new RegExp(`/\\*${name}-START\\*/[\\s\\S]*?/\\*${name}-END\\*/`));
  if (!m) throw new Error(`${where} is missing the ${name} block.`);
  return m[0];
};
function build() {
  let page = fs.readFileSync(PAGE, 'utf8');
  const parts = {
    'THEME-CORE': block(fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8'), 'THEME-CORE', 'public/index.html'),
    'PACK-RULES': block(fs.readFileSync(path.join(root, 'server', 'pack-rules.js'), 'utf8'), 'PACK-RULES', 'server/pack-rules.js'),
  };
  for (const [name, text] of Object.entries(parts)) { block(page, name, 'The builder page'); page = page.replace(new RegExp(`/\\*${name}-START\\*/[\\s\\S]*?/\\*${name}-END\\*/`), () => text); }
  return page;
}
if (require.main === module) {
  const want = build(), have = fs.readFileSync(PAGE, 'utf8');
  if (process.argv.includes('--check')) { if (want !== have) { console.error('builder/starter-pack-builder.html is out of date: run node tools/build-builder.js'); process.exit(1); } console.log('The builder page is up to date.'); }
  else { fs.writeFileSync(PAGE, want); console.log(want === have ? 'The builder page was already up to date.' : 'Updated builder/starter-pack-builder.html.'); }
}
module.exports = { build, PAGE };
