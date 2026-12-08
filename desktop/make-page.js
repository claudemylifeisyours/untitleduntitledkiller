// Builds app/index.html from the web version (../index.html):
// wraps it in a full document, loads three.js and JSZip from local files so 3D and zips work offline,
// and adds a small bridge so "save file" buttons use the Windows save dialog.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const swap = (s, from, to) => { if (!s.includes(from)) throw new Error('Missing in page: ' + from); return s.split(from).join(to); };
let body = src;
body = swap(body, '<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>', '<script src="lib/jszip.min.js"></script>');
body = swap(body, '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', '<script src="lib/three.min.js"></script>');
body = swap(body, "'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/exporters/GLTFExporter.js'", "'lib/GLTFExporter.js'");
body = swap(body, "'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js'", "'lib/GLTFLoader.js'");
body = swap(body, "'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/build/mp4-muxer.js'", "'lib/mp4-muxer.js'");
body = swap(body, "'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'", "'lib/jsQR.js'");
body = swap(body, "'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js'", "'lib/lame.min.js'");
body = swap(body, "'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'", "'lib/qrcode.js'");
// The converter (FFmpeg for WebAssembly, audio only, LGPL; desktop/tools/ffmpeg-wasm) ships in lib/ so it works offline; the web page loads it from the Compass server.
body = swap(body, "'https://compass-tokens.compassmusicplayer.workers.dev/dl/app/lib/ffmpeg-audio.js'", "'lib/ffmpeg-audio.js'");
body = swap(body, "'https://compass-tokens.compassmusicplayer.workers.dev/dl/app/lib/ffmpeg-audio.wasm'", "'lib/ffmpeg-audio.wasm'");
const bridge = `<script>
/* Desktop bridge: the web page asks for a "downloads" helper; here it hands files to the Windows save dialog. */
window.claude = { use: async name => name === 'downloads' ? { save: async ({ filename, data }) => {
  const blob = data instanceof Blob ? data : new Blob([data]); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 120000);
  const d = window.tpDesktop; if (!(d && d.onDownloadDone)) return { status: 'saved' };
  /* wait for the Windows save dialog: cancelled is not saved */
  if (!window.__dlq) { window.__dlq = []; d.onDownloadDone(state => { const r = window.__dlq.shift(); if (r) r(state); }); }
  const state = await new Promise(r => window.__dlq.push(r));
  if (state === 'completed') return { status: 'saved' };
  throw Object.assign(new Error(state), { code: state === 'cancelled' ? 'declined' : 'failed' });
} } : null };
</script>`;
body = swap(body, '<script src="lib/jszip.min.js"></script>', bridge + '\n<script src="lib/jszip.min.js"></script>');
// The message encryption (shared/e2e.js, an ES module the phone app and the server use too) goes into the page as a plain script:
// window.CompassE2E holds its exports, so Messages works from file:// and in hotfixes without loading another file (bh-social).
{ const e2e = fs.readFileSync(path.join(__dirname, '..', 'shared', 'e2e.js'), 'utf8'), names = [];
  if (/^\s*(import|export\s+(default|\{|\*))/m.test(e2e)) throw new Error('shared/e2e.js: only "export const/function" can be turned into a page script');
  const plain = e2e.replace(/^export\s+((?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|class)\s+([A-Za-z_$][\w$]*))/gm, (m, decl, fn, v) => { names.push(fn || v); return decl; });
  if (!names.includes('encryptMessage') || /^export\b/m.test(plain)) throw new Error('shared/e2e.js: could not read its exports');
  body = swap(body, '<script src="lib/jszip.min.js"></script>', `<script>/* shared/e2e.js */\nwindow.CompassE2E = Object.freeze((() => {\n${plain.replace(/<\/script/gi, '<\\/script')}\nreturn { ${names.join(', ')} };\n})());</script>\n<script src="lib/jszip.min.js"></script>`); }
// The editor's audio math (shared/audio-dsp.js, an ES module the phone app and the unit tests use too) goes in as a factory:
// window.CompassDSPFactory makes the functions, window.CompassDSP holds one set, and the editor builds its Worker from the factory's source.
{ const dsp = fs.readFileSync(path.join(__dirname, '..', 'shared', 'audio-dsp.js'), 'utf8'), names = [];
  if (/^\s*(import|export\s+(default|\{|\*))/m.test(dsp)) throw new Error('shared/audio-dsp.js: only "export const/function" can be turned into a page script');
  const plain = dsp.replace(/^export\s+((?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|class)\s+([A-Za-z_$][\w$]*))/gm, (m, decl, fn, v) => { names.push(fn || v); return decl; });
  if (!names.includes('render') || /^export\b/m.test(plain)) throw new Error('shared/audio-dsp.js: could not read its exports');
  body = swap(body, '<script src="lib/jszip.min.js"></script>', `<script>/* shared/audio-dsp.js */\nwindow.CompassDSPFactory = function () {\n${plain.replace(/<\/script/gi, '<\\/script')}\nreturn { ${names.join(', ')} };\n};\nwindow.CompassDSP = Object.freeze(window.CompassDSPFactory());</script>\n<script src="lib/jszip.min.js"></script>`); }
// Stem splitting (page/stems-engine.js): inlined like calls.js. The desktop uses the native part (stems-main.js); the same file would be the web Worker's code.
{ const f = fs.readFileSync(path.join(__dirname, '..', 'page', 'stems-engine.js'), 'utf8'); body = swap(body, '<script src="page/stems-engine.js"></script>', '<script>/* page/stems-engine.js */\n' + f.replace(/<\/script/gi, '<\\/script') + '\n</script>'); }
// Calls (bh-calls, page/calls.js): a plain script after the app's own, put into the page here so hotfixes carry it like the rest.
{ const f = fs.readFileSync(path.join(__dirname, '..', 'page', 'calls.js'), 'utf8'); body = swap(body, '<script src="page/calls.js"></script>', '<script>/* page/calls.js */\n' + f.replace(/<\/script/gi, '<\\/script') + '\n</script>'); }
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>
${body}
</body></html>`;
// The FL Studio plugin lives in the page (so the web version can offer it as a download); copy it out for the installer.
const fl = src.match(/const FL_SCRIPT = `([\s\S]*?)`;/); if (!fl) throw new Error('Missing in page: FL_SCRIPT');
fs.mkdirSync(path.join(__dirname, 'fl'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'fl', 'device_Compass.py'), fl[1]);
fs.mkdirSync(path.join(__dirname, 'app'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'app', 'index.html'), page);
// Official plug-ins ship inside app/ (installer and hotfixes); their code only loads when turned on in Settings › Plug-ins.
{ const from = path.join(__dirname, '..', 'plugins'), to = path.join(__dirname, 'app', 'plugins'); fs.rmSync(to, { recursive: true, force: true }); if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true }); }
// The changelog lives in the page; write it out for GitHub (CHANGELOG.md) and the update file (changelog.json).
const cl = src.match(/const CHANGELOG = (\[[\s\S]*?\n\]);/); if (!cl) throw new Error('Missing in page: CHANGELOG');
const log = Function('return ' + cl[1])();
fs.writeFileSync(path.join(__dirname, 'changelog.json'), JSON.stringify(log, null, 2) + '\n');
// docs/unreleased.md: work that is finished but not released yet. It heads CHANGELOG.md without a version; on release its
// lines move into the page's CHANGELOG under the new version and the file is emptied.
let unreleased = ''; try { const u = fs.readFileSync(path.join(__dirname, '..', 'docs', 'unreleased.md'), 'utf8').split('\n').filter(l => /^- /.test(l)); if (u.length) unreleased = '## Unreleased\n\n' + u.join('\n') + '\n\n'; } catch (e) {}
fs.writeFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), '# Changelog\n\nEvery Compass release, newest first. The app shows the same list under Settings › Changelog.\n\n' + unreleased + log.map(e => `## ${e.v} · ${e.d}\n\n${e.items.map(i => '- ' + i).join('\n')}\n`).join('\n'));
fs.copyFileSync(path.join(__dirname, 'build', 'icon.png'), path.join(__dirname, 'app', 'icon.png'));
console.log('app/index.html written (' + page.length + ' bytes)');
