// Fails the build if a shipped shell file require()s a local file that electron-builder won't pack (2.0.58 crashed: './guard' missing).
const fs = require('fs'), path = require('path'), files = require('./package.json').build.files;
const shipped = new Set(files.filter(f => !f.includes('*'))); let bad = [];
for (const f of shipped) { if (!f.endsWith('.js') || !fs.existsSync(f)) continue; const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/require\(\s*['"](\.\/[^'"]+)['"]\s*\)/g)) { let r = path.normalize(m[1]); if (!/\.(js|json)$/.test(r)) r += fs.existsSync(r + '.js') ? '.js' : '.json'; if (!shipped.has(r) && !files.some(g => g.includes('*') && r.startsWith(g.split('*')[0]))) bad.push(f + ' -> ' + r); } }
if (bad.length) { console.error('Not packed:\n' + bad.join('\n')); process.exit(1); } console.log('pack check ok');
