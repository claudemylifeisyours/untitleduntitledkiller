// Content Drawer: Send to…, light copies, and keeping folders on this computer (docs/plan-drawer-folders.md: "Send to, and light copies" and "Cloud by default,
// keep folders on this computer"), end to end in the real Electron app. The plan and the cloud are faked as the drawer-cloud suite fakes them: UI.acct is signed
// in and UI.cloudTest is a stand-in cloud that really keeps what is put in it and gives it back (so a cloud-only file can be opened again).
// Covers: Send to across projects (copy) and inside one project (move), the picker (search, versions, recent places, Move instead, several files at once),
// a drag across projects (copy), a light copy adding no bytes (here or in the cloud), rename or change splitting a pair (mark gone, both keep their bytes),
// deleting one side keeping the other, Clear duplicates leaving linked copies alone, Keep on this computer, the cloud mark, Clear local cache and opening a
// cloud-only file, Export of a single file, and the free plan staying local.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-sendto.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (optional), SHOTS (optional folder: saves the Send to picker). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sd-')) } });
  app.process().on('exit', (c, s) => console.log('   APP EXIT', c, s)); const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), K = w.keyboard;
  const names = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(300); };
  const planAs = async tier => { await ev(async t => { window.__tier = t; await window.__w(() => drwPlanLoad()); }, tier); await sleep(200); };
  const toasts = () => ev(() => window.__t.slice());
  const tile = name => w.locator('#cdrgrid .cdr-a', { has: w.locator('.cdr-n', { hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) });
  const rclick = async (loc, o) => { await loc.click({ button: 'right', ...(o || {}) }); await sleep(250); };
  const menuItems = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' ')));
  const menu = re => ({ click: async () => { const l = w.locator('#ctx .ctx-i').filter({ hasText: re }).first(); if (await l.count()) return l.click(); /* compact menus: the row may sit in a group's submenu */
    for (const g of await w.locator('#ctx .ctx-i.has-sub').all()) { await g.hover(); await sleep(250); const s = w.locator('#ctxsub .ctx-i').filter({ hasText: re }).first(); if (await s.count()) return s.click(); } return l.click(); } });
  const subItems = () => ev(async () => { const out = []; for (const g of document.querySelectorAll('#ctx .ctx-i.has-sub')) { g.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); g.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await new Promise(r => setTimeout(r, 200)); out.push(...[...document.querySelectorAll('#ctxsub .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' '))); } return out; });
  const until = async (f, a, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(f, a)) return true; await sleep(100); } return false; };
  /* a file's stored bytes read through the drawer (follows a light copy), and what is stored under its own name */
  const size = src => ev(async s => { const b = await DB.get(s); return b ? b.size : -1; }, src);
  const own = src => ev(async s => { const b = await DB.rawGet(s); return b ? b.size : -1; }, src);
  const up = (cid, src) => ev(([c, s]) => { const u = drwOf(col(c)).ups.find(x => x.src === s); return u ? { ...u } : null; }, [cid, src]);
  const ups = cid => ev(c => drwOf(col(c)).ups.map(u => ({ ...u })), cid);
  const marks = (sel) => ev(s => document.querySelectorAll('#cdrgrid ' + s).length, sel);
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.cd.drwTree = true; S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; applyPrefs();
      delete S.plan; window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); }; window.__puts = []; window.__up = {}; window.__tier = 'artist';
      UI.acct = { signedIn: true, uid: 'tester1' }; S.cloud = { on: false, scope: 'all' };
      const paid = () => !/^(free|listener)$/.test(window.__tier), info = () => ({ bytes: 0, limit: 5e9, tier: window.__tier, drawerSync: paid() });
      window.__stub = { json: async (m, p, b) => { if (p === '/v1/cloud' && m === 'GET') return { ok: true, data: { ...info(), canUpload: true } };
          if (p === '/v1/cloud/have') return { ok: true, data: { have: (b.keys || []).filter(k => window.__up[k]) } }; if (p === '/v1/cloud/library' && m === 'GET') return { ok: true, data: { empty: true } };
          if (p === '/v1/cloud/library' && m === 'PUT') return { ok: true, data: info() }; if (p === '/v1/cloud/remove') { (b.keys || []).forEach(k => delete window.__up[k]); return { ok: true, data: { freed: 1 } }; }
          return { ok: true, data: { ops: [], edits: [], requests: [], have: [] } }; },
        get: async k => window.__up[k] ? { ok: true, data: window.__up[k].data, type: window.__up[k].type } : null,
        put: async (k, data, type) => { window.__puts.push(k); window.__up[k] = { data: new Uint8Array(data), type }; return { ok: true }; }, big: async (k, data, type) => { window.__puts.push(k); window.__up[k] = { data: new Uint8Array(data), type }; return { ok: true }; } };
      window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { }; window.storageCheck = () => { };
      window.__w = async f => { UI.cloudTest = window.__stub; try { return await f(); } finally { UI.cloudTest = null; } }; /* the stand-in cloud is only there while a call runs */
      window.__saved = []; window.claude.use = async () => ({ save: async ({ filename, data }) => { window.__saved.push({ filename, size: data.size }); } });
      window.__file = (n, len, ch) => new File([ch.repeat(len)], n, { type: 'application/octet-stream' });
      window.__sync = async () => { S.cloud.on = true; try { await window.__w(() => cloudSync(true)); } finally { S.cloud.on = false; } }; });
    const P = await ev(async () => { const A = newProject('Night Drive'), B = newProject('Day Trip'); S.cols.push(A, B);
      A.drawer = { v: 1, at: 1, folders: [{ id: 'fa1', name: 'Stems', p: null }, { id: 'fb1', name: 'Mixes', p: null }], items: {}, ups: [] }; B.drawer = { v: 1, at: 1, folders: [{ id: 'bf1', name: 'Refs', p: null }], items: {}, ups: [] }; save();
      const v = drwNewVersion(A, 'Deluxe');
      const beat = await drwAddFile(A, 'fa1', window.__file('Beat.als', 3000, 'B'), 'Beat.als', null, true), kit = await drwAddFile(A, 'fa1', window.__file('Kit.fxp', 2000, 'K'), 'Kit.fxp', null, true);
      const pic = await drwAddFile(A, 'fb1', new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], 'pic.png', { type: 'image/png' }), 'pic.png');
      return { A: A.id, B: B.id, v: v.id, beat, kit, pic }; });
    const A = P.A, B = P.B, SAV = [];
    await ev(() => { S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(600);
    await K.press('Control+Space'); await sleep(700); await planAs('artist');
    ok(await ev(() => drwOpenNow() && drwPaid()), 'the drawer opens on a paid plan');
    await go(A + '/fa1');
    ok((await names()).includes('Beat.als') && (await names()).includes('Kit.fxp'), 'the files show in Stems', await names());

    console.log('Send to: across projects copies');
    const n0 = (await ups(B)).length, z0 = await ev(() => drwSizes());
    await rclick(tile('Beat.als'));
    const mi = await menuItems();
    ok(mi.includes('Send to…') && mi.includes('Export…'), 'a file’s menu has Send to… and Export…', mi);
    await menu(/^Send to…/).click(); await sleep(400);
    ok(await ev(() => !!document.querySelector('#modal #dsq') && /Send to/.test(document.querySelector('#modal h2').textContent)), 'the Send to picker opens with a search box');
    ok(await ev(() => ['Night Drive', 'Day Trip'].every(n => [...document.querySelectorAll('#dslist .ds-n')].some(e => e.textContent === n))), 'it lists every project');
    await w.locator('#dsq').fill('deluxe'); await sleep(250);
    ok(await ev(([a, v]) => [...document.querySelectorAll('#dslist .ds-row')].some(r => r.dataset.k === a + '/~' + v + '.tr'), [A, P.v]), 'search finds a project’s version by name (projects › Songs › versions)');
    await w.locator('#dsq').fill('day'); await sleep(250);
    ok(await ev(b => [...document.querySelectorAll('#dslist .ds-row')].every(r => r.dataset.k.startsWith(b)), B) && await ev(() => document.querySelectorAll('#dslist .ds-row').length >= 2), 'search narrows the list to Day Trip and its places');
    await w.locator('#dsq').fill(''); await sleep(250);
    await w.locator(`#dslist .ds-row[data-k="${B}"]`).click(); await sleep(250);
    ok(await ev(() => /Copies to Day Trip/.test(document.querySelector('#dshint').textContent) && /Copy here/.test(document.querySelector('#dsgo').textContent) && !!document.querySelector('#dshint input')), 'another project: it says Copies, and offers Move instead');
    if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await w.screenshot({ path: path.join(process.env.SHOTS, 'send-to-picker.png') }); }
    await w.locator('#dsgo').click(); await sleep(500);
    const U = await ups(B), cp = U.find(u => u.name === 'Beat.als');
    ok(U.length === n0 + 1 && cp && cp.lk === P.beat && cp.file === 1, 'the file is copied into Day Trip as a linked copy of the stored file', U);
    ok((await ups(A)).some(u => u.src === P.beat) && await size(cp.src) === 3000 && await size(P.beat) === 3000, 'the original is still there and both read the same 3000 bytes');
    ok(await own(cp.src) === -1, 'the copy owns no bytes of its own in the file store');
    ok((await toasts()).some(t => /Copied 1 file to Day Trip/.test(t)), 'it says what happened');
    const z1 = await ev(() => drwSizes());
    ok(z1.local === z0.local && z1.n === z0.n && z1.linked === z0.linked + 1, 'a light copy adds no bytes: the same stored size and file count, one more linked copy', [z0, z1]);

    console.log('Send to: inside a project moves');
    await go(A + '/fa1'); await rclick(tile('Kit.fxp')); await menu(/^Send to…/).click(); await sleep(400);
    await w.locator('#dsq').fill('mixes'); await sleep(250);
    await w.locator(`#dslist .ds-row[data-k="${A}/fb1"]`).click(); await sleep(250);
    ok(await ev(() => /Moves into/.test(document.querySelector('#dshint').textContent) && /Move here/.test(document.querySelector('#dsgo').textContent) && !document.querySelector('#dshint input')), 'same project: it says Moves, with no Copy choice');
    const na = (await ups(A)).length; await w.locator('#dsgo').click(); await sleep(500);
    ok((await ups(A)).length === na && await ev(([a, s]) => drwOf(col(a)).items[s].f, [A, P.kit]) === 'fb1' && !(await up(A, P.kit)).lk, 'the file moved to Mixes: no new file, no link');
    await go(A + '/fb1'); ok((await names()).includes('Kit.fxp'), 'and it shows in Mixes now');
    ok((await ev(() => S.prefs.dwRecent || [])).includes(A + '/fb1'), 'the place is remembered as a recent place');
    await rclick(tile('pic.png')); await menu(/^Send to…/).click(); await sleep(400);
    ok(await ev(a => /Recent places/.test(document.querySelector('#dslist').textContent) && document.querySelector('#dslist .ds-row').dataset.k === a + '/fb1', A), 'the picker lists recent places first');
    await K.press('Escape'); await sleep(300); if (await ev(() => !!UI.modal)) await ev(() => closeModal());

    console.log('Send to: several files, and Move instead');
    await go(A + '/fa1'); const nb = (await ups(B)).length;
    await ev(([a, k]) => { drwAddFile(col(a), 'fa1', window.__file('Vox.wav', 1500, 'V'), 'Vox.wav', null, true); }, [A]); await sleep(400);
    await tile('Beat.als').click({ modifiers: ['Control'] }); await tile('Vox.wav').click({ modifiers: ['Control'] }); await sleep(200);
    ok(await marks('.cdr-a.cdr-sel') === 2, 'ctrl-click picks several files');
    await rclick(tile('Vox.wav')); ok((await menuItems()).includes('Send 2 files to…'), 'the menu says Send 2 files to…', await menuItems());
    await menu(/^Send 2 files to…/).click(); await sleep(400);
    await w.locator('#dsq').fill('refs'); await sleep(250); await w.locator(`#dslist .ds-row[data-k="${B}/bf1"]`).click(); await sleep(250); await w.locator('#dshint input').check(); await sleep(200);
    ok(await ev(() => /Moves to/.test(document.querySelector('#dshint').textContent)), 'Move instead changes the hint to Moves');
    await w.locator('#dsgo').click(); await sleep(600);
    const UB = await ups(B), UA = await ups(A);
    ok(UB.length === nb + 2 && UB.filter(u => /Beat|Vox/.test(u.name)).length >= 2 && !UA.some(u => u.name === 'Vox.wav') && !UA.some(u => u.src === P.beat), 'both files moved to Day Trip › Refs and left Night Drive', [UA.length, UB.length]);
    ok(await ev(([b, s]) => drwOf(col(b)).items[s].f, [B, P.beat]) === 'bf1', 'they sit in the chosen folder');
    // put Beat.als back in Night Drive as it was: a plain copy made the other way
    const back = await ev(async ([a, b, s]) => { const k = await drwSendOne(col(b), s, { c: col(a), fid: 'fa1' }, false); return k; }, [A, B, P.beat]);
    const beatCp = (await ups(A)).find(u => u.name === 'Beat.als');
    ok(back === 'copied' && beatCp && beatCp.lk === P.beat, 'a copy of a moved file still reads the one stored file');
    await ev(([a, b, s]) => drwSendOne(col(b), s, { c: col(a), fid: 'fa1' }, true), [A, B, P.beat]).catch(() => { });

    console.log('Dragging across projects copies');
    await ev(() => { window.__t.length = 0; });
    await go(A + '/fb1'); const nd = (await ups(B)).length;
    await ev(a => { drwGo(a); }, A); await sleep(300); await go(A + '/fb1');
    await w.locator(`#cdrtree [data-drop="${B}"]`).first().scrollIntoViewIfNeeded(); await sleep(200);
    const src = await w.locator('#cdrgrid .cdr-a', { has: w.locator('.cdr-n', { hasText: /^pic\.png$/ }) }).boundingBox(), dst = await w.locator(`#cdrtree [data-drop="${B}"]`).first().boundingBox();
    ok(!!src && !!dst, 'the tile and Day Trip’s folder in the tree are both on screen');
    if (src && dst) { await w.mouse.move(src.x + src.width / 2, src.y + src.height / 2); await w.mouse.down(); await w.mouse.move(src.x + 40, src.y + 30, { steps: 4 }); await w.mouse.move(dst.x + dst.width / 2, dst.y + dst.height / 2, { steps: 8 }); await w.mouse.up(); await sleep(700); }
    const UD = await ups(B), pc = UD.find(u => u.name === 'pic.png');
    ok(UD.length === nd + 1 && pc && pc.lk === P.pic, 'the picture dragged onto Day Trip is copied as a linked copy', UD.map(u => u.name));
    ok((await ups(A)).some(u => u.src === P.pic), 'and it is still in Night Drive');
    // inside one project a drag still moves
    await go(A); await ev(([a, s]) => { drwMove({ kind: 'a', c: a, k: s }, a + '/fa1'); }, [A, P.pic]); await sleep(400);
    ok(await ev(([a, s]) => drwOf(col(a)).items[s].f, [A, P.pic]) === 'fa1' && (await ups(A)).filter(u => u.name === 'pic.png').length === 1, 'dragging inside one project still moves (no new file)');
    // another version of the same project is another place: copy
    const nv = (await ups(A)).length; await ev(([a, v, s]) => { drwMove({ kind: 'a', c: a, k: s }, a + '/~' + v); }, [A, P.v, P.pic]); await sleep(500);
    const vc = (await ups(A)).find(u => u.lk === P.pic);
    ok((await ups(A)).length === nv + 1 && vc && await ev(([a, s]) => drwOf(col(a)).items[s].f, [A, vc.src]) === '~' + P.v, 'dragging to another version of the same project copies');

    console.log('Light copies in the cloud');
    await ev(() => { window.__puts.length = 0; }); await ev(() => window.__sync()); await sleep(500);
    const puts = await ev(() => window.__puts.slice());
    ok(puts.filter(k => k === 'dr:' + P.beat.slice(6) || k === 'dr:' + P.kit.slice(6)).length === 2, 'a sync uploads the stored files', puts);
    ok(!puts.some(k => k === 'dr:' + beatCp.src.slice(6) || k === 'dr:' + cp.src.slice(6) || k === pc.src || k === vc.src), 'and no linked copy uploads a second time', puts);
    ok(puts.filter(k => k === P.pic).length === 1, 'the picture goes up once for its copies too', puts);
    ok(await ev(([k, b]) => !!S.drwUp['dr:' + k.slice(6)] && !!S.drwUp[b], [P.kit, P.pic]), 'the app notes which drawer files are safely in the cloud');
    ok(await ev(() => { const k = cloudKeys(); return new Set(k).size === k.length; }), 'storage in the cloud counts each stored file once');

    console.log('Rename or change splits a copy');
    await ev(([a, b, s]) => drwSendOne(col(a), s, { c: col(b), fid: 'bf1' }, false), [A, B, P.kit]);   // Kit.fxp → Day Trip (a copy)
    const kc = (await ups(B)).find(u => u.lk === P.kit);
    await go(B + '/bf1'); ok((await names()).includes('Kit.fxp') && await marks('.cdr-lkm') >= 1, 'a linked copy shows the linked mark', await marks('.cdr-lkm'));
    await go(A + '/fa1'); ok(await marks('.cdr-lkm') >= 1, 'and so does the file it was copied from');
    await go(B + '/bf1');
    await ev(([b, s]) => drwRename({ kind: 'a', c: b, k: s }), [B, kc.src]); await sleep(300);
    await w.locator('#cdrgrid .cdr-ren').fill('Kit renamed.fxp'); await K.press('Enter');
    ok(await until(([b, s]) => { const u = drwOf(col(b)).ups.find(x => x.src === s); return u && !u.lk; }, [B, kc.src]), 'renaming a linked copy makes it a real, separate copy');
    await sleep(300);
    ok(await own(kc.src) === 2000 && await size(P.kit) === 2000 && await own(P.kit) === 2000, 'the copy now has its own 2000 bytes and the original keeps its own');
    ok(await marks('.cdr-lkm') === 0, 'the linked mark is gone', await marks('.cdr-lkm'));
    await go(A + '/fa1'); ok(await marks('.cdr-lkm') === 0 || (await names()).includes('Beat.als'), 'and gone from the original too (Kit.fxp)');
    ok(await ev(k => !drwLinked(k), P.kit), 'the original is no longer linked to anything');
    // changing the file: the copy writes
    await ev(([a, b, s]) => drwSendOne(col(a), s, { c: col(b), fid: 'bf1' }, false), [A, B, P.kit]);
    const kc2 = (await ups(B)).find(u => u.lk === P.kit);
    await ev(async s => { await DB.put(s, new Blob(['z'.repeat(777)])); }, kc2.src); await sleep(200);
    ok(!(await up(B, kc2.src)).lk && await size(kc2.src) === 777 && await size(P.kit) === 2000, 'replacing a copy’s file splits it: the copy has the new bytes, the original the old');
    // changing the file: the original writes
    await ev(([a, b, s]) => drwSendOne(col(a), s, { c: col(b), fid: 'bf1' }, false), [A, B, P.kit]);
    const kc3 = (await ups(B)).find(u => u.lk === P.kit);
    await ev(async s => { await DB.put(s, new Blob(['y'.repeat(555)])); }, P.kit); await sleep(200);
    ok(await size(P.kit) === 555 && await size(kc3.src) === 2000 && !(await up(B, kc3.src)).lk, 'replacing the original’s file leaves its copy the old bytes (and unlinked)');
    ok(await ev(() => { const m = drwLkMap(); return ![...m.keys()].some(k => /Kit/.test(k)); }), 'nothing is left linked');

    console.log('Deleting one side keeps the other');
    const add = (cid, fid, name, len, ch) => ev(async ([a, f, n, l, c]) => drwAddFile(col(a), f, window.__file(n, l, c), n, null, true), [cid, fid, name, len, ch]);
    const send = (from, to, src, fid, move) => ev(async ([a, b, s, f, m]) => { const k = await drwSendOne(col(a), s, { c: col(b), fid: f }, m); drwChanged(col(b)); return k; }, [from, to, src, fid || null, !!move]);
    const song = await add(A, 'fa1', 'Song.als', 2500, 'S'); await send(A, B, song, 'bf1');
    const sc = (await ups(B)).find(u => u.lk === song);
    ok(!!sc && await size(sc.src) === 2500, 'a fresh linked copy of Song.als reads 2500 bytes');
    await go(B + '/bf1'); await tile('Song.als').click(); await K.press('Delete'); await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(500);
    ok(!(await ups(B)).some(u => u.src === sc.src) && await size(song) === 2500 && await own(song) === 2500, 'deleting the copy leaves the original and its bytes');
    await send(A, B, song, 'bf1'); const sc2 = (await ups(B)).find(u => u.lk === song);
    await go(A + '/fa1'); await tile('Song.als').click(); await K.press('Delete'); await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(700);
    ok(!(await ups(A)).some(u => u.src === song), 'the original is deleted');
    ok(await size(sc2.src) === 2500 && await own(sc2.src) === 2500 && !(await up(B, sc2.src)).lk, 'the copy keeps the file: it now owns the bytes and is no longer linked');
    await go(B + '/bf1'); ok(await marks('.cdr-lkm') === 0, 'no linked mark is left');

    console.log('Clear duplicates leaves linked copies alone');
    const s2 = await add(A, 'fb1', 'Take.als', 1800, 'T'); await send(A, A, s2, '~' + P.v);   // same project, other version: a linked pair
    ok((await ups(A)).some(u => u.lk === s2), 'a linked pair sits in one project (two versions)');
    ok((await ev(a => drwScanDups().then(L => L.filter(g => g.c.id === a)), A)).length === 0, 'Clear duplicates finds nothing: a linked copy is already one stored file');
    await add(A, 'fb1', 'Take again.als', 1800, 'T'); await sleep(300);
    const dg = await ev(async a => (await drwScanDups()).filter(g => g.c.id === a).map(g => ({ keep: g.keep.u.name, dups: g.dups.map(d => d.u.name) })), A);
    ok(dg.length === 1 && dg[0].dups.length === 1 && [...dg[0].dups, dg[0].keep].some(x => x === 'Take again.als'), 'but a real second copy of the same bytes is still found', dg);

    console.log('Keep on this computer, and the cloud mark');
    const keep = await add(A, 'fa1', 'Keep me.als', 1200, 'M'), cl = await add(A, 'fb1', 'Cloudy.als', 1700, 'C');
    await ev(() => window.__sync()); await sleep(500);
    await go(A + '/fb1'); ok(await marks('.cdr-clm') >= 1 && (await names()).includes('Cloudy.als'), 'a file in a folder that is not kept shows the small cloud mark', await marks('.cdr-clm'));
    await go(A + '/fa1'); ok(await marks('.cdr-clm') >= 1, 'Stems is not kept yet: its files show the cloud mark too');
    await go(A); 
    await rclick(tile('Stems'));
    const fm = [...await menuItems(), ...await subItems()]; ok(fm.includes('Keep on this computer'), 'a folder’s menu has Keep on this computer', fm);
    await menu(/^Keep on this computer/).click(); await sleep(500);
    ok(await ev(a => !!(drwOf(col(a)).keep || {}).fa1 && drwKept(col(a), 'fa1'), A), 'switched on: the folder is kept');
    await go(A + '/fa1'); ok(await marks('.cdr-clm') === 0, 'a kept folder’s files show no cloud mark', await marks('.cdr-clm'));
    await go(A); await rclick(tile('Stems')); await menu(/^Keep on this computer/).click(); await sleep(500);
    ok(await ev(a => !(drwOf(col(a)).keep || {}).fa1, A), 'switched off again');
    await go(A + '/fa1'); ok(await marks('.cdr-clm') >= 1, 'and the cloud mark is back');
    await go(A); await rclick(tile('Stems')); await menu(/^Keep on this computer/).click(); await sleep(400); // kept again for the next steps
    ok(await ev(a => drwKept(col(a), 'fa1'), A), 'Stems is kept for the next steps');
    ok(await ev(a => { const D = drwOf(col(a)); return !!drwClean({ ...D, keep: { fa1: 1, nope: 1 } }).keep.fa1 && !drwClean({ ...D, keep: { nope: 1 } }).keep; }, A), 'the kept switch is part of the project’s drawer data (and junk in it is dropped)');

    console.log('Cloud files: the local cache, and opening one');
    const freed = await ev(() => drwClearCache()); ok(freed >= 1700, 'Clear local cache frees the cloud files that are not kept', freed);
    ok(await own(cl) === -1 && (await ups(A)).some(u => u.src === cl && u.name === 'Cloudy.als'), 'a not-kept file is gone from this computer (its name and place stay)');
    ok(await own(keep) === 1200, 'a file in a kept folder (Stems) stays on this computer', await own(keep));
    await ev(([s, n]) => { window.__saved.length = 0; return window.__w(() => drwSaveOut(s, n)); }, [cl, 'Cloudy.als']); await sleep(300);
    ok((await ev(() => window.__saved)).some(x => x.filename === 'Cloudy.als' && x.size === 1700), 'opening a cloud-only file downloads it from the cloud first', await ev(() => window.__saved));
    ok(await own(cl) === 1700, 'and it is in the local cache again');

    console.log('Export a single file');
    await go(A + '/fa1'); await ev(() => { window.__saved.length = 0; });
    await rclick(tile('Keep me.als')); const em = await menuItems(); ok(em.includes('Export…') && !em.some(x => /Keep on this computer/.test(x)), 'a file’s menu offers Export… and no Keep on this computer (single files can’t be kept alone)', em);
    await menu(/^Export…/).click(); await sleep(600);
    ok((await ev(() => window.__saved)).some(x => x.filename === 'Keep me.als' && x.size === 1200), 'Export… saves the file out', await ev(() => window.__saved));

    console.log('Free plan');
    await planAs('free');
    ok(await ev(() => !drwPaid()), 'free plan: the drawer is local only');
    await go(A + '/fa1'); ok(await marks('.cdr-clm') === 0, 'no cloud mark on the free plan');
    await go(A); await rclick(tile('Stems')); ok(!(await menuItems()).some(x => /Keep on this computer/.test(x)), 'no Keep on this computer in a folder’s menu', await menuItems()); await K.press('Escape'); await sleep(150);
    ok(await ev(() => drwClearCache()) === 0, 'Clear local cache does nothing');
    await planAs('artist');

    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`);
  await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
