// Launcher › FL Studio: New FL Studio project (default / .flp / zipped loop package, linked to a song), Rename (project folder + .flp, zipped loop package),
// and favorite / hide / remove-from-list / favorites-only on every tab. Real Electron, temp HOME with a fake FL Studio user data folder.
// Run (Linux):  xvfb-run -a node desktop/test/fl-newproj.e2e.js     Env: ELECTRON, PLAYWRIGHT, SHOTS. Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (c, what, info) => { if (c) console.log('  ok  ' + what); else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
const crc = b => { let r = 0xffffffff; for (const x of b) { let c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; r = c ^ (r >>> 8); } return (r ^ 0xffffffff) >>> 0; };
function makeZip(file, entries) { const parts = [], cds = []; let pos = 0; for (const [name, data] of entries) { const nb = Buffer.from(name), d = Buffer.from(data), z = zlib.deflateRawSync(d), h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(d), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(nb.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc(d), 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(pos, 42);
  cds.push(Buffer.concat([c, nb])); parts.push(h, nb, z); pos += 30 + nb.length + z.length; }
  const cd = Buffer.concat(cds), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(pos, 16); fs.writeFileSync(file, Buffer.concat([...parts, cd, e])); }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'flnp-')), errs = [];
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, HOME, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  try {
    const docs = await app.evaluate(({ app }) => app.getPath('documents')), PR = path.join(docs, 'Image-Line', 'FL Studio', 'Projects'); fs.mkdirSync(path.join(PR, 'Templates'), { recursive: true }); fs.mkdirSync(path.join(PR, 'Old Beat'), { recursive: true }); fs.mkdirSync(path.join(PR, 'Backup'), { recursive: true });
    const flp = (f, t) => { fs.writeFileSync(f, 'FLhd' + t); return f; };
    const DEF = flp(path.join(PR, 'Templates', 'Default.flp'), 'default'), STARTER = flp(path.join(PR, 'Templates', 'Starter.flp'), 'starter'), OLD = flp(path.join(PR, 'Old Beat', 'Old Beat.flp'), 'old'), BAK = flp(path.join(PR, 'Backup', 'Old Beat (backup).flp'), 'bak');
    const ZIP = path.join(PR, 'Loop Pack.zip'); makeZip(ZIP, [['Loop Pack.flp', 'FLhdzip'], ['Samples/kick.wav', 'KICK']]);
    const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(5000);
    const ev = (f, a) => w.evaluate(f, a);
    const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
    const P = await ev(async ([old]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; window.__t = []; const o = toast; toast = m => { __t.push(String(m)); return o(m); };
      const a = newTrack(null, 'Song A', 'Tom', { ext: 'mp3', status: 'demo', dur: 100, added: 1, file: false }), b = newTrack(null, 'Song B', 'Tom', { ext: 'mp3', status: 'demo', dur: 100, added: 2, file: false });
      a.links = [{ daw: 'fl', path: old, role: 'Song', at: 1 }]; S.tracks.push(a, b); S.flOpened = [{ path: old, time: Date.now() }]; save();
      S.view = 'launcher'; UI.flScreen = true; UI.flRecent = null; renderMain(); return { a: a.id, b: b.id }; }, [OLD]); await sleep(1500);
    const toasts = () => ev(() => __t.splice(0)), tabGo = async k => { await ev(k => { S.flView = { ...(S.flView || {}), kind: k }; UI.flPage = 1; UI.flQ = ''; flLoad(); flAllPaint(); }, k); await sleep(900); };
    const names = () => ev(() => [...document.querySelectorAll('#fl-all-list .flr .flr-n')].map(e => e.textContent.replace(/\s+/g, ' ').trim()));
    const clickAct = async (a, k) => { await ev(([a, k]) => act(a, { dataset: { k } }), [a, k]); await sleep(300); };

    console.log('Header buttons and the shell');
    ok(await ev(() => !!(window.tpDesktop && tpDesktop.flProj)), 'this shell has the project IPC');
    ok(await ev(() => ['fl-newdef', 'fl-newempty', 'fl-new'].every(a => !!document.querySelector('.fl-head [data-act="' + a + '"]'))), 'New from default, New empty project and New FL Studio project are in the header');

    console.log('New from default asks for a default first');
    await ev(() => act('fl-newdef', { dataset: {} })); await sleep(500);
    ok((await toasts()).some(t => /Choose a default template first/.test(t)) && await ev(() => flTab() === 'tpl'), 'one line, and the Templates tab opens');

    console.log('New FL Studio project');
    await tabGo('tpl'); await clickAct('fl-setdef', DEF); await sleep(400);
    ok((await names()).some(n => /Default.*Default/i.test(n) || /^Default Default/.test(n)), 'Set as default tags the row "Default"', await names());
    await ev(() => act('fl-new', { dataset: {} })); await sleep(500); await shot('flnew-modal');
    ok(await ev(() => UI.modal && UI.modal.kind === 'flnew'), 'the New FL Studio project window opens');
    const go = async (name, src, song) => { await ev(([n, s, song]) => { UI.flNew.src = s; UI.flNew.song = song || ''; $('#fn-name').value = n; UI.flNew.name = n; flNewPaint(); return flNewGo(); }, [name, src, song]); await sleep(1200); };
    await go('bad:name', { kind: 'flp', path: STARTER }); ok((await toasts()).some(t => /cannot contain/.test(t)) && !fs.existsSync(path.join(PR, 'bad:name')), 'illegal characters refused with one line'); 
    await go('Fresh Beat', { kind: 'flp', path: STARTER }, P.a); await ev(() => closeModal());
    const FB = path.join(PR, 'Fresh Beat', 'Fresh Beat.flp');
    ok(fs.existsSync(FB) && fs.readFileSync(FB, 'utf8') === 'FLhdstarter', 'from a .flp: folder and .flp named after the project');
    ok(await ev(([a, f]) => trk(a).links.some(L => L.path === f), [P.a, FB]), 'it is linked to the song');
    ok(await ev(f => S.flOpened[0].path === f, FB), 'and is first in recent'); ok(await ev(() => (S.flNewRecent || []).length === 1), 'the template is remembered');
    await ev(() => flNewOpen(null)); await sleep(300); await go('fresh beat', { kind: 'flp', path: STARTER }); ok((await toasts()).some(t => /already exists/.test(t)), 'a clashing name is refused (any letter case)'); await ev(() => closeModal());
    ok(fs.readFileSync(FB, 'utf8') === 'FLhdstarter', 'and nothing was overwritten');
    await ev(() => flNewOpen(null)); await sleep(300); await go('Zip Born', { kind: 'zip', path: ZIP }, P.b); await ev(() => closeModal());
    const ZB = path.join(PR, 'Zip Born', 'Zip Born.flp');
    ok(fs.existsSync(ZB) && fs.readFileSync(path.join(PR, 'Zip Born', 'Samples', 'kick.wav'), 'utf8') === 'KICK', 'from a zipped loop package: unzipped into a folder, .flp renamed, samples kept');
    ok(await ev(([b, f]) => trk(b).links.some(L => L.path === f), [P.b, ZB]), 'and linked');
    await ev(() => act('fl-newdef', { dataset: {} })); await sleep(600); ok(await ev(() => UI.modal && UI.modal.kind === 'flnew' && UI.flNew.src && /Default\.flp$/.test(UI.flNew.src.path)), 'New from default starts from the chosen default');
    await go('From Default', { kind: 'flp', path: DEF }); await ev(() => closeModal()); ok(fs.readFileSync(path.join(PR, 'From Default', 'From Default.flp'), 'utf8') === 'FLhddefault', 'from the default template');
    await ev(() => act('fl-newempty', { dataset: {} })); await sleep(500); ok(await ev(() => UI.flNew && UI.flNew.src && UI.flNew.src.kind === 'empty'), 'New empty project preselects the empty template');
    await ev(() => closeModal());

    console.log('Rename');
    await tabGo('flp');
    const oldLinkOk = () => ev(([a]) => trk(a).links[0].path, [P.a]);
    await ev(([f]) => { flRename(f); }, [OLD]); await sleep(400); ok(await ev(() => UI.modal && UI.modal.kind === 'ask' && /project and its folder/.test(document.querySelector('#modal h2').textContent)), 'a project folder asks to rename the project and its folder');
    await ev(() => closeModal('Fresh Beat')); await sleep(800); ok((await toasts()).some(t => /already exists/.test(t)), 'renaming onto an existing project is refused'); ok(fs.existsSync(OLD), 'and nothing moved');
    await ev(([f]) => { flRename(f); }, [OLD]); await sleep(400); await ev(() => closeModal('a?b')); await sleep(500); ok((await toasts()).some(t => /cannot contain/.test(t)), 'illegal characters refused');
    await ev(([f]) => { flRename(f); }, [OLD]); await sleep(400); await ev(() => closeModal('New Name')); await sleep(1000);
    const NEW = path.join(PR, 'New Name', 'New Name.flp');
    ok(fs.existsSync(NEW) && fs.existsSync(OLD), 'the folder AND the .flp inside got the new name (signed out: the old copy stays until the cloud has it)');
    ok(path.normalize(await oldLinkOk()) === NEW, 'the song link follows', await oldLinkOk()); ok(await ev(f => S.flOpened.some(o => o.path === f), NEW), 'the recent list follows');
    await tabGo('zip'); await ev(([f]) => { flRename(f); }, [ZIP]); await sleep(400); ok(await ev(() => /zipped loop package/.test(document.querySelector('#modal h2').textContent)), 'a zipped loop package says so'); await ev(() => closeModal('Better Pack')); await sleep(1000);
    const NZ = path.join(PR, 'Better Pack.zip'); ok(fs.existsSync(NZ) && fs.existsSync(ZIP), 'the .zip is renamed (the old one kept while signed out)');
    ok(await ev(f => { return true; }, 0) && fs.readFileSync(NZ).includes(Buffer.from('Better Pack.flp')), 'and so is the .flp inside it');
    await tabGo('backup'); await ev(([f]) => { flRename(f); }, [BAK]); await sleep(400); await ev(() => closeModal('Backup Two')); await sleep(800); ok(fs.existsSync(path.join(PR, 'Backup', 'Backup Two.flp')), 'a backup can be renamed');
    await tabGo('tpl'); await ev(([f]) => { flRename(f); }, [STARTER]); await sleep(400); await ev(() => closeModal('Starter Two')); await sleep(800); ok(fs.existsSync(path.join(PR, 'Templates', 'Starter Two.flp')), 'a template can be renamed');

    console.log('Favorite, hide, remove, favorites only');
    await tabGo('flp'); const all = (await names()); ok(all.length >= 4, 'projects listed', all);
    const first = await ev(() => flFiltered().map(p => p.path)); const last = first[first.length - 1];
    await clickAct('fl-star', last); const nm = await names(); ok(nm[0].startsWith(path.basename(last, '.flp')), 'a favorite sorts first', nm);
    await ev(() => document.querySelector('#fl-all-list .flr .flr-star').scrollIntoView()); await shot('fl-favorite');
    await ev(() => act('fl-favonly', { dataset: {} })); await sleep(400); ok((await names()).length === 1, 'Favorites only shows just the starred item'); ok(await ev(() => flFavOnly()), 'the toggle is on');
    await tabGo('zip'); ok(await ev(() => !flFavOnly()), 'it is remembered per tab'); await tabGo('flp'); ok(await ev(() => flFavOnly()), 'and back on the first tab'); await ev(() => act('fl-favonly', { dataset: {} })); await sleep(300);
    const hideP = first[0]; await clickAct('fl-hide', hideP); const n2 = await names(); ok(n2.length === first.length - 1 && await ev(p => !flFiltered().some(x => x.path === p), hideP), 'Hide takes it out of the list');
    ok(await ev(() => !!document.querySelector('.fl-hidden')), 'a Hidden section appears'); await ev(() => act('fl-hidtoggle', { dataset: {} })); await sleep(300); ok(await ev(() => document.querySelectorAll('.fl-hidden .flr').length === 1), 'it opens to show the hidden one'); await shot('fl-hidden');
    await clickAct('fl-unhide', hideP); ok((await names()).length === first.length && await ev(() => !document.querySelector('.fl-hidden')), 'Unhide puts it back');
    await ev(([p]) => act('fl-remove', { dataset: { k: p } }), [hideP]); await sleep(500); ok(await ev(() => UI.modal && UI.modal.kind === 'confirm'), 'Remove asks first'); await ev(() => act('confirm-ok', { dataset: {} })); await sleep(500);
    ok((await names()).length === first.length - 1 && fs.existsSync(hideP), 'Remove takes it off the list and never deletes the file');
    await clickAct('fl-unremove'); ok((await names()).length === first.length, 'Show removed items again brings it back');
    ok(await ev(() => JSON.stringify(S.flMarks).length > 2 && Array.isArray(Object.keys(S)) && 'flMarks' in S), 'marks are saved with the settings');
    await ev(() => { const r = document.querySelector('#fl-all-list .flr'); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); }); await sleep(300);
    const L = await ev(() => { const out = []; const walk = a => (a || []).forEach(i => { if (i && i.label) out.push(i.label); if (i && i.sub) walk(i.sub); }); walk(UI.ctxItems); return out; }); /* the menu is compact: Organize and Share are submenus */ ok(['Rename…', 'Hide', 'Remove from list…', 'Set as default', 'New project from this'].every(x => L.includes(x)) && L.some(x => /avorite/.test(x)), 'the right-click menu has every action', L); await shot('fl-menu'); await ev(() => closeCtx());
    console.log(errs.length ? 'page errors: ' + JSON.stringify(errs) : 'no page errors'); ok(!errs.length, 'no page errors');
  } finally { await app.close(); fs.rmSync(HOME, { recursive: true, force: true }); }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
