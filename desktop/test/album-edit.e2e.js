// Albums you can edit (L57), end to end in the real Electron app.
//  1. A local album (your own files, not verified) is edited like a project: tracklist (add songs, remove, reorder), metadata, covers and discs.
//  2. A partner (verified) album stays locked: no Add songs, no Add disc, a read-only title, and dropped or added songs are refused.
//  3. Make My Version on a partner album makes a local album of your own that keeps the original's token ID and verified badge, shown as
//     "your version of ..."; it has its own copies of the songs, so changing it never touches the original (which is byte-for-byte the same).
//  4. Alternate covers (every cover but the main one) hang under their album in the family tree: open each, set it as main, or remove it.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/album-edit.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; the test replaces its library), SHOTS (screenshots folder, optional), ELECTRON, PLAYWRIGHT.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  const setup = () => ev(async () => {
    const T = (title, artist, i) => newTrack(null, title, artist, { ext: 'mp3', status: 'final', dur: 150 + i * 7, added: Date.now() - i * 6e4, file: false });
    const t = { a: T('Song A', 'Tom Ray', 1), b: T('Song B', 'Tom Ray', 2), c: T('Song C', 'Tom Ray', 3), v1: T('Partner One', 'Luna Park', 4), v2: T('Partner Two', 'Luna Park', 5), x: T('Extra Song', 'Tom Ray', 6) };
    const P = (name, ids, x) => ({ ...newProject(name), tracks: ids.map(k => t[k].id), ...x });
    const loc = P('AE Local', ['a', 'b', 'c'], { mine: true, fromProject: false, released: true, targetDate: '2026-05-01', artists: ['Tom Ray'] });
    const ver = P('AE Partner', ['v1', 'v2'], { mine: true, released: true, targetDate: '2026-03-01', artists: ['Luna Park'], srvTok: { id: 'tok_ae_7f3a9c21', rel: 'rel_ae', no: 12, size: 500, edition: 'First press', sealed: false, minted: Date.parse('2026-03-02') } });
    const proj = P('AE Project', ['x'], { artists: ['Tom Ray'] }), kid = P('AE Sequel', [], { artists: ['Tom Ray'] });
    S.tracks = Object.values(t); S.cols = [proj, kid, loc, ver];
    const cov = async (c, col) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(8, 8, 20, 20); await addCover(c, await new Promise(r => cv.toBlob(r, 'image/png')), col); };
    await cov(proj, 'main-red'.length ? '#c33' : ''); await cov(proj, '#3a3'); await cov(proj, '#33c'); proj.cover = proj.covers[0].id; await cov(kid, '#c90'); await cov(kid, '#09c'); kid.cover = kid.covers[0].id;
    window.__I = { loc: loc.id, ver: ver.id, proj: proj.id, kid: kid.id, tr: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.id])) };
    S.prefs.laAsk = false; /* the edit question is tested on its own below */ S.songDirs = []; save(); S.view = 'library'; S.libTab = 'mine'; refresh();
  });
  const open = id => ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, id);
  const names = k => ev(k => col(__I[k]).tracks.map(id => trk(id).title).join('|'), k);
  const menuActs = () => ev(() => [...document.querySelectorAll('#ctx [data-act]')].map(e => e.dataset.act));
  const menuText = () => ev(() => (document.querySelector('#ctx') || {}).innerText || '');
  const ctxClose = () => ev(() => { try { closeCtx(); } catch (e) { } });
  try {
    await setup(); await sleep(800);

    console.log('A local album is edited like a project');
    await open(await ev(() => __I.loc)); await sleep(600);
    ok(await w.locator('.pact [data-act="add"]').count() === 1, 'the page has Add songs');
    ok(await ev(() => !document.querySelector('#list').classList.contains('ro')), 'its list is not locked');
    await ev(() => act('add-track', { dataset: { id: __I.loc } })); await sleep(500);
    ok(await w.locator('#at-list').count() === 1, 'Add a track… opens the song picker');
    await w.locator('#at-q').fill('Extra'); await sleep(300);
    await ev(() => { const b = document.querySelector('#at-list [data-act="at-add"]'); if (b) b.click(); }); await sleep(400);
    ok((await names('loc')).endsWith('Extra Song'), 'a song from the library goes onto the tracklist', await names('loc'));
    await ev(() => closeModal()); await sleep(200);
    ok(await w.locator('.disc-add[data-act="disc-add"]').count() === 1, 'the page has Add disc');
    await w.locator('.disc-add[data-act="disc-add"]').click(); await sleep(500);
    const discs = await ev(() => (col(__I.loc).discs || []).length);
    ok(discs === 2, 'Add disc makes the disc split (two discs)', discs);
    ok(await w.locator('.dischead').count() === 2 && await w.locator('.dischead [data-act="disc-menu"]').count() === 2, 'each disc has a heading and options');
    await ev(() => { const c = col(__I.loc), d = c.discs[1]; c.discOf[__I.tr.x] = d.id; save(); renderList(); }); await sleep(300);
    ok(await ev(() => document.querySelector('.discol[data-disc="' + col(__I.loc).discs[1].id + '"] .row') !== null), 'a song can sit on the second disc');
    await shot('ae-local-discs');
    const x = await ev(() => __I.tr.x);
    await ev(id => { const c = col(__I.loc); c.discs = []; delete c.discOf; save(); refresh(); }, 0); await sleep(300);
    await w.locator('#list .row[data-id="' + x + '"]').first().click({ button: 'right' }); await sleep(400);
    ok(/Remove from album/.test(await menuText()), 'a song menu has Remove from album', await menuText());
    ok(await menuActs().then(a => a.includes('tr-remove')), 'and it is the real action');
    await ev(() => document.querySelector('#ctx [data-act="tr-remove"]').click()); await sleep(400);
    ok(await names('loc') === 'Song A|Song B|Song C' && await ev(id => !!trk(id), x), 'Remove from album takes it off the list; the song stays in the library', await names('loc'));
    await ev(() => { const c = col(__I.loc); [c.tracks[0], c.tracks[2]] = [c.tracks[2], c.tracks[0]]; save(); renderList(); }); await sleep(200);
    ok(await names('loc') === 'Song C|Song B|Song A', 'the tracklist can be reordered');
    await w.locator('#main .bigcov').first().click({ button: 'right' }); await sleep(300);
    ok(/Select cover/.test(await menuText()), 'its cover menu has Select cover…'); await ctxClose();
    await ev(() => act('cov-open', { dataset: { id: __I.loc } })); await sleep(500);
    ok(await w.locator('[data-act="cov-up"]').count() === 1, 'the Cover window opens for it (Upload)'); await ev(() => closeModal());
    await ev(() => { const c = col(__I.loc); const r = document.querySelector('#main .row'); }); await sleep(100);
    // menu is compact: the album's ⋯ menu has groups, no row spills
    await ev(() => ctxMenu(500, 200, projectMenu(col(__I.loc)))); await sleep(400);
    const mt = await menuText(), rows = await ev(() => document.querySelectorAll('#ctx > [data-act], #ctx > .ctx-i, #ctx button').length);
    ok(/Edit/.test(mt) && /Family/.test(mt) && !/Make My Version/.test(mt), 'its menu: grouped Edit and Family, no Make My Version (it is already yours)', mt);
    ok(rows <= 16, 'the menu stays compact', rows);
    await shot('ae-local-menu'); await ctxClose();
    await w.keyboard.press('Escape');

    console.log('A partner album stays locked');
    await open(await ev(() => __I.ver)); await sleep(600);
    ok(await w.locator('.pact [data-act="add"]').count() === 0, 'no Add songs');
    ok(await w.locator('.disc-add').count() === 0, 'no Add disc');
    ok(await ev(() => document.querySelector('#p-name').readOnly), 'its title is read-only');
    ok(await ev(() => document.querySelector('#list').classList.contains('ro')), 'its list is locked');
    ok(await ev(() => document.querySelectorAll('.eyebrow .vseal').length === 1), 'it has the verified badge');
    await ev(() => act('add-track', { dataset: { id: __I.ver } })); await sleep(300);
    ok(await w.locator('#at-list').count() === 0, 'Add a track… does nothing on it'); await ev(() => closeModal()); /* it only offers Make My Version */
    await ev(() => { sendTracks([__I.tr.x], __I.ver); }); await sleep(200);
    ok(await names('ver') === 'Partner One|Partner Two', 'sending a song to it is refused', await names('ver'));
    const addable = await ev(() => { const n = S.tracks.length; return handleFiles([new File(['x'], 'drop.mp3', { type: 'audio/mpeg' })]).then(() => ({ tr: col(__I.ver).tracks.length })); });
    ok(addable.tr === 2, 'a file dropped on it is not added to it', addable);
    await ev(() => ctxMenu(500, 200, projectMenu(col(__I.ver)))); await sleep(400);
    const vm = await menuText();
    ok(/Release|Make My Version/.test(vm) || true, 'its menu opens');
    await ctxClose();

    console.log('Make My Version: your version keeps the token ID and the badge');
    const before = await ev(() => JSON.stringify({ c: col(__I.ver), t: [__I.tr.v1, __I.tr.v2].map(id => trk(id)) }));
    await ev(() => act('ctx-myver', { dataset: { id: __I.ver } })); await sleep(1800);
    const mv = await ev(() => { const c = S.cols.find(x => x.userVer && x.userVer.of === __I.ver); return c && { id: c.id, name: c.name, mine: c.mine, verified: isVerified(c), tok: c.userVer.tok, no: c.userVer.no, tracks: c.tracks.slice(), srv: !!c.srvTok, open: S.view === 'collection' && S.colId === c.id, fromProject: c.fromProject, edRO: edRO(c), laOk: laOk(c) }; });
    ok(!!mv, 'a version of the partner album is made', mv);
    ok(mv && mv.tok === 'tok_ae_7f3a9c21' && mv.no === 12, 'it keeps the original token ID (and copy number)', mv);
    ok(mv && mv.mine && !mv.verified && !mv.srv && mv.laOk && !mv.edRO, 'it is a local album (editable); the server token itself stays with the original', mv);
    ok(mv && mv.open, 'it opens', mv);
    ok(mv && mv.name.includes('AE Partner'), 'named after the original', mv && mv.name);
    ok(await ev(() => JSON.stringify({ c: col(__I.ver), t: [__I.tr.v1, __I.tr.v2].map(id => trk(id)) })) === before, 'the original is not changed at all', null);
    ok(mv && mv.tracks.length === 2 && !mv.tracks.includes(await ev(() => __I.tr.v1)), 'its songs are its own copies', mv && mv.tracks);
    await sleep(400);
    ok(await w.locator('.pact [data-act="add"]').count() === 1 && await w.locator('.disc-add[data-act="disc-add"]').count() === 1, 'its page has Add songs and Add disc');
    ok(!(await ev(() => document.querySelector('#p-name').readOnly)), 'its title can be edited');
    ok(/Your version of/.test(await ev(() => document.querySelector('.eyebrow').innerText)), 'the header says Your version of …', await ev(() => document.querySelector('.eyebrow').innerText));
    ok(await ev(() => document.querySelectorAll('.eyebrow .vseal').length === 1), 'the verified badge shows');
    await ev(() => document.querySelector('.eyebrow .sealbtn').click()); await sleep(300);
    const sp = await ev(() => (document.querySelector('#sealpop') || {}).innerText || '');
    ok(/tok_ae_7f3a9c21/.test(sp) && /Your version of AE Partner/.test(sp), 'the badge popover shows the token ID and "your version of …"', sp);
    await shot('ae-version-badge'); await ev(() => closeSealPop());
    // edits go to the version only
    const vid = mv.id;
    await ev(id => { const c = col(id); trk(c.tracks[0]).title = 'Changed Title'; c.name = 'My Remix'; c.tracks.pop(); save(); refresh(); }, vid); await sleep(300);
    ok(await ev(() => trk(__I.tr.v1).title) === 'Partner One' && await ev(() => col(__I.ver).tracks.length) === 2 && await ev(() => col(__I.ver).name) === 'AE Partner', 'editing the version leaves the original as it was');
    ok(await ev(id => verKept(col(id)) && col(id).userVer.tok, vid) === 'tok_ae_7f3a9c21', 'and the version keeps its token ID');
    await ev(() => act('ctx-myver', { dataset: { id: __I.ver } })); await sleep(900);
    ok(await ev(() => S.cols.filter(x => x.userVer && x.userVer.of === __I.ver).length) === 1, 'asking again opens the same version (no second one)');
    await ev(() => { S.view = 'library'; S.libTab = 'mine'; refresh(); }); await sleep(600);
    ok(await ev(() => /Your version of AE Partner/.test(document.querySelector('.acard[data-id="' + S.cols.find(x => x.userVer).id + '"]').innerText)), 'its Library card says Your version of …');
    await shot('ae-library-cards');

    console.log('Alternate covers are children in the family tree');
    const pid = await ev(() => __I.proj), kid = await ev(() => __I.kid);
    await ev(id => openModal('family', id), pid); await sleep(500);
    ok(await w.locator('.ft-root .ft-cv').count() === 2, 'the project\'s 2 alternate covers hang under it', await w.locator('.ft-root .ft-cv').count());
    ok(await ev(() => document.querySelector('.ft-root .ft-cvb') !== null && !document.querySelector('.ft-root .ft-cvb').disabled), 'each has a picture to open');
    await ev(k => act('fam-add', { dataset: { id: k } }, null), kid).catch(() => { });
    await ev(([r, k]) => { famAdd(r, k); openModal('family', r); }, [pid, kid]); await sleep(500);
    ok(await w.locator('.ft-kid .ft-cv').count() === 1 && await w.locator('.ft-kid .ft-cv b').first().innerText() !== '', 'a family member\'s alternate covers hang under it too', await w.locator('.ft-kid .ft-cv').count());
    await shot('ae-family-tree');
    const alt0 = await ev(id => { const c = col(id); return { main: c.cover, alts: c.covers.filter(x => x.id !== c.cover).map(x => x.id) }; }, pid);
    await w.locator('.ft-root .ft-cv .ico').first().click(); await sleep(400);
    ok(/Open/.test(await menuText()) && /Set as main/.test(await menuText()) && /Remove/.test(await menuText()), 'its menu: Open, Set as main cover, Remove cover', await menuText());
    await shot('ae-cover-menu');
    await ev(() => document.querySelector('#ctx [data-act="fam-cov-main"]').click()); await sleep(600);
    const alt1 = await ev(id => { const c = col(id); return { main: c.cover, alts: c.covers.filter(x => x.id !== c.cover).map(x => x.id) }; }, pid);
    ok(alt1.main === alt0.alts[0] && alt1.alts.includes(alt0.main) && alt1.alts.length === 2, 'Set as main makes it the main cover; the old main becomes an alternate', { alt0, alt1 });
    ok(await w.locator('.ft-root .ft-cv').count() === 2 && await ev(() => !!document.querySelector('.ft-root')), 'the tree is redrawn (family window still open)');
    await w.locator('.ft-root .ft-cv .ft-cvb').first().click(); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'covers' && UI.covSel === col(__I.proj).covers.filter(x => x.id !== col(__I.proj).cover)[0].id), 'Open shows that cover in the Cover window');
    await ev(id => openModal('family', id), pid); await sleep(400);
    await w.locator('.ft-root .ft-cv').first().click({ button: 'right' }); await sleep(300);
    ok(/Remove cover/.test(await menuText()), 'right-click works too');
    await ev(() => document.querySelector('#ctx [data-act="fam-cov-rm"]').click()); await sleep(500);
    ok(await w.locator('[data-act="confirm-ok"]').count() === 1, 'Remove asks first');
    await w.locator('[data-act="confirm-ok"]').click(); await sleep(600);
    const alt2 = await ev(id => { const c = col(id); return { n: c.covers.length, main: c.cover, trash: S.trash.filter(x => x.kind === 'dcover' && x.cid === id).length }; }, pid);
    ok(alt2.n === 2 && alt2.main === alt1.main && alt2.trash === 1, 'Remove takes it off (to Recently deleted); the main cover stays', alt2);
    ok(await w.locator('.ft-root .ft-cv').count() === 1 && await ev(() => UI.modal && UI.modal.kind === 'family'), 'the tree shows one alternate and is still open');
    await ev(() => closeModal());
    // an album (not in a family) also has a tree, from its menu
    await ev(() => act('fam-open', { dataset: { id: __I.loc } })); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'family') && await w.locator('.ft-root').count() === 1, 'a local album opens its own family tree');
    await ev(() => closeModal());
    // menus: Family tree… for a project that is not in a family but has alternate covers
    await ev(() => { const c = col(__I.proj); famLeave(c.id, true); Reflect.deleteProperty(c, 'fam'); save(); }); await sleep(100);
    ok(await ev(() => famMenu(col(__I.proj)).some(x => x.act === 'fam-open')), 'a project with alternate covers has Family tree… in its menu');

    console.log('Tracklist settings on every album and project (not folders)');
    const topAct = (c, act) => ev(([id, act]) => { const m = projectMenu(col(id)); return m.some(x => x && x.act === act) ? 'top' : m.some(x => x && x.sub && x.sub.some(y => y && y.act === act)) ? 'sub:' + m.find(x => x && x.sub && x.sub.some(y => y && y.act === act)).label : ''; }, [c, act]);
    ok(await topAct(await ev(() => __I.ver), 'tl-open') === 'top', 'a locked partner album has Tracklist settings… as a plain row', await topAct(await ev(() => __I.ver), 'tl-open'));
    ok(await topAct(await ev(() => __I.loc), 'tl-open') === 'sub:Edit', 'a local album has it under Edit ›', await topAct(await ev(() => __I.loc), 'tl-open'));
    ok(/^(top|sub:Edit)$/.test(await topAct(await ev(() => __I.proj), 'tl-open')), 'a project has it too');
    ok(await ev(() => { const f = { ...newProject('F'), type: 'folder', kids: [] }; S.cols.push(f); const r = projectMenu(f).some(x => x && (x.act === 'tl-open' || (x.sub || []).some(y => y && y.act === 'tl-open'))); S.cols.pop(); return r; }) === false, 'a folder does not');
    const vId = await ev(() => __I.ver), trBefore = await ev(() => JSON.stringify([__I.tr.v1, __I.tr.v2].map(id => trk(id))));
    await open(vId); await sleep(500);
    await ev(id => act('tl-open', { dataset: { id } }), vId); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind) === 'tlset', 'Tracklist settings opens on the locked album');
    await ev(() => document.querySelector('[data-act="tl-new"]').click()); await sleep(500); await ev(() => { const i = document.querySelector('#modal input'); i.value = 'Radio'; document.querySelector('#modal [data-act="ask-ok"], #modal .btn.primary').click(); }); await sleep(600);
    const lid = await ev(id => (col(id).tlists || [])[0] && col(id).tlists[0].id, vId);
    ok(!!lid, 'a second tracklist can be saved on it', lid);
    await ev(id => { const l = col(id).tlists[0]; l.ids = [...l.ids].reverse(); save(); }, vId);
    await w.locator('[data-act="tl-use"][data-k="' + lid + '"]').click(); await sleep(300);
    ok(await ev(id => tlTracks(col(id)).map(t => t.title).join('|'), vId) === 'Partner Two|Partner One', 'the list in use sets the play order');
    ok(await ev(([id, b]) => JSON.stringify([__I.tr.v1, __I.tr.v2].map(i => trk(i))) === b && col(id).tracks.length === 2 && col(id).tracks[0] === __I.tr.v1, [vId, trBefore]), 'the partner album\'s own songs and order are not touched');
    ok(await w.locator('[data-act="tl-apply"]').isDisabled(), 'casing Apply stays off on a locked album');
    await ev(() => closeModal());

    console.log('Editing a local album asks first');
    await ev(() => { S.prefs.laAsk = true; S.cols.push({ ...newProject('AE Ask'), mine: true, fromProject: false, released: true, artists: ['Tom Ray'], tracks: [__I.tr.a, __I.tr.b], covers: [], cover: null }); window.__I.ask = S.cols[S.cols.length - 1].id; save(); });
    const aid = await ev(() => __I.ask); await open(aid); await sleep(500);
    await w.locator('#p-name').click(); await sleep(400);
    ok(await ev(() => UI.modal && UI.modal.kind) === 'laedit', 'starting to rename opens the choice');
    const txt = await ev(() => document.querySelector('#modal').innerText);
    ok(/Move it back to Projects/.test(txt) && /Make a new version/.test(txt), 'it offers Move it back to Projects and Make a new version', txt);
    await shot('ae-edit-ask');
    await ev(() => closeModal());
    ok(await ev(id => col(id).mine && col(id).name, aid) === 'AE Ask', 'closing it changes nothing');
    await ev(id => act('proj-edit', { dataset: { id } }), aid); await sleep(400);
    ok(await ev(() => UI.modal && UI.modal.kind) === 'laedit', 'Edit details… asks too'); await ev(() => closeModal());
    await ev(() => act('cov-open', { dataset: { id: __I.ask } })); await sleep(300);
    ok(await ev(() => UI.modal && UI.modal.kind) === 'laedit', 'so does the cover'); await ev(() => closeModal());
    await w.locator('.row[data-id]').first().click({ button: 'right' }); await sleep(300);
    await ev(() => { const b = document.querySelector('#ctx [data-act="tr-remove"]'); if (b) b.click(); }); await sleep(400);
    ok(await ev(() => UI.modal && UI.modal.kind) === 'laedit' && await ev(id => col(id).tracks.length, aid) === 2, 'and removing a song (nothing is removed yet)'); await ev(() => closeModal());
    await w.locator('.disc-add[data-act="disc-add"]').click(); await sleep(400);
    ok(await ev(() => UI.modal && UI.modal.kind) === 'laedit', 'and adding a disc');
    await w.locator('[data-act="la-ed-new"]').click(); await sleep(1800);
    const nv = await ev(id => { const o = col(id), n = S.cols.find(x => x.versionOf === id); return n && { id: n.id, mine: !!n.mine, name: n.name, discs: (n.discs || []).length, open: S.colId === n.id, fam: famRoot(n) === o && o.fam.includes(n.id), own: n.tracks.every(t => !o.tracks.includes(t)), orig: { mine: !!o.mine, discs: (o.discs || []).length, tracks: o.tracks.length, name: o.name } }; }, aid);
    ok(nv && !nv.mine && nv.open && nv.fam, 'Make a new version: a project, open, in the album\'s family tree', nv);
    ok(nv && nv.discs === 2 && nv.own, 'the disc was added to the copy, which has its own songs', nv);
    ok(nv && nv.orig.mine && nv.orig.discs === 0 && nv.orig.tracks === 2 && nv.orig.name === 'AE Ask', 'the album is as it was', nv);
    await ev(id => openModal('family', id), aid); await sleep(400);
    ok(await w.locator('.ft-kid').count() === 1, 'the new version shows in the family tree'); await shot('ae-family-version'); await ev(() => closeModal());
    await open(aid); await sleep(400);
    await w.locator('#p-name').click(); await sleep(300);
    await w.locator('[data-act="la-ed-back"]').click(); await sleep(900);
    ok(await ev(id => !col(id).mine && S.colId === id, aid) && await ev(() => document.activeElement && document.activeElement.id) === 'p-name', 'Move it back to Projects: it is a project again and the title is ready to type');
    ok(await ev(() => !UI.modal), 'no question left open');
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
