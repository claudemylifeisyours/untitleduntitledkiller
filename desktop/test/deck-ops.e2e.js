// Deck ops (docs/ports.md, Deck): Demos and Videos as locked default folders that hold songs, songs moved into a folder of your own, and every deck change
// sent to the cloud's edit log (setDeck, newDeckFolder, renameDeckFolder, deleteDeckFolder, moveToDeckFolder) besides the library list. Ops from the web,
// the phone or iOS apply here through webEditApply. End to end in the real Electron app, with a stand-in cloud (UI.cloudTest) that records what is sent.
// Run (Linux):  xvfb-run -a node desktop/test/deck-ops.e2e.js     Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder; unset: a fresh fixture), SHOTS (folder for screenshots, optional).
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  let app = await launch(), w = await app.firstWindow(); const errs = [];
  const watch = () => w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); watch();
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const pills = () => ev(() => [...document.querySelectorAll('#list .drawers.deck .deck-p')].map(b => b.textContent.trim().replace(/\s+/g, ' ')));
  const pill = k => w.locator(`#list .drawers.deck .deck-p[data-k="${k}"]`);
  const menuItem = re => w.locator('#ctx .ctx-i', { hasText: re }).first();
  const rclick = async loc => { for (let i = 0; i < 4; i++) { try { await sleep(250); await loc.scrollIntoViewIfNeeded(); await loc.click({ button: 'right' }); await sleep(300); return; } catch (e) { if (i === 3) throw e; } } }; /* the list may redraw under the pointer */
  const ctxItems = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' ')));
  const sent = () => ev(() => (window.__sent || []).flatMap(b => b.ops || []).map(({ id, at, ...o }) => o));
  const answer = async v => { await w.waitForSelector('#m-ask', { timeout: 5000 }); await w.fill('#m-ask', v); await ev(() => act('ask-ok', { dataset: {} })); await sleep(500); };
  const DE = '~m.tr.de', VI = '~m.tr.vi', UN = '~m.tr.un';
  try {
    /* the fixture's project, signed in to a stand-in cloud with the cloud library on: POST /v1/cloud/edits is recorded */
    const P = await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.prefs.island = false; applyPrefs();
      window.__sent = []; UI.acct = { ...(UI.acct || {}), signedIn: true }; S.cloud = { ...(S.cloud || {}), on: true };
      UI.cloudTest = { json: async (m, p, b) => { if (m === 'POST' && p === '/v1/cloud/edits') { window.__sent.push(typeof b === 'string' ? JSON.parse(b) : b); return { ok: true, data: { added: 1 } }; } return { ok: false, error: 'offline' }; }, get: async () => ({ ok: false }) };
      const c = S.cols.find(x => !x.example && !isFolder(x)); S.view = 'collection'; S.colId = c.id; save(); refresh(); return { c: c.id, t: c.tracks.slice() }; });
    await sleep(700);

    console.log('Demos and Videos are default folders');
    ok(JSON.stringify(await pills()) === JSON.stringify(['Undesignated · 0', 'Instrumentals · 0', 'Alternates · 0', 'Demos · 0', 'Videos · 0', '+']), 'a project shows five pills: the three song folders, Demos and Videos', await pills());
    ok(await ev(() => !!document.querySelector('#list .deck-p[data-k="~m.tr.de"] .deck-play') && !!document.querySelector('#list .deck-p[data-k="~m.tr.vi"] .deck-play')), 'Demos and Videos have the play key like the other song folders');
    await rclick(pill(DE)); const m1 = await ctxItems(); await ev(() => closeCtx());
    ok(m1.some(x => /^Built in/.test(x)) && !m1.includes('Rename…') && !m1.includes('Delete folder…'), 'Demos is locked: its menu says built in, no Rename or Delete', m1);
    ok(await ev(([c]) => !deckApplyOp(col(c), { op: 'renameDeckFolder', folderId: '~m.tr.de', name: 'X' }) && !deckApplyOp(col(c), { op: 'deleteDeckFolder', folderId: '~m.tr.vi' }), [P.c]), 'renaming or deleting a locked folder does nothing, even as an op');

    console.log('Songs into Demos and Videos');
    const [s1, s2, s3] = P.t;
    ok(await ev(([c, id]) => { const t = trk(id), mv = trackMenuBase(t, true).find(x => x && x.label === 'Move'), sub = mv ? mv.sub : [], i = sub.findIndex(x => x && x.head === 'Move to folder'); return i >= 0 && sub.slice(i + 1, i + 7).map(x => x.label).join('|'); }, [P.c, s1]) === 'Undesignated|Instrumentals|Alternates|Demos|Videos|New folder…', 'a song’s Move menu has Move to folder: the five folders and New folder…');
    await ev(([id]) => act('deck-mv', { dataset: { id, k: '~m.tr.de' } }), [s1]); await sleep(500);
    ok((await pills())[3] === 'Demos · 1' && (await pills())[0] === 'Undesignated · 0', 'Move to folder › Demos: Demos counts it, Undesignated does not', await pills());
    ok(await ev(([c, id]) => { const C = col(c); return C.deckOf[id] === '~m.tr.de' && C.cuts.includes(id) && !C.tracks.includes(id); }, [P.c, s1]), 'stored as c.deckOf, and kept in c.cuts for older apps');
    ok(await ev(() => !!document.querySelector('#list .cuts.dks[data-k="~m.tr.de"] .cuts-list .row')), 'Demos opens with the song listed');
    const mv = await ev(async ([id]) => { const a = document.querySelector(`#list .row[data-row="col"][data-id="${id}"]`), b = document.querySelector('#list .deck-p[data-k="~m.tr.vi"]'); if (!a || !b) return 'missing'; const dt = new DataTransfer(), r = b.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 };
      a.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true })); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', { bubbles: true })); await new Promise(r => setTimeout(r, 600)); return 'ok'; }, [s2]);
    ok(mv === 'ok' && (await pills())[4] === 'Videos · 1' && await ev(([c, id]) => col(c).deckOf[id] === '~m.tr.vi', [P.c, s2]), 'dragging a tracklist song onto the Videos pill files it there', await pills());
    await ev(([id]) => act('cuts-out', { dataset: { id } }), [s1]); await sleep(400);
    ok((await pills())[3] === 'Demos · 0' && await ev(([c, id]) => !(id in (col(c).deckOf || {})) && col(c).tracks.includes(id), [P.c, s1]), 'Move to tracklist takes it out of Demos (c.deckOf is cleared)', await pills());

    console.log('A folder of your own holds songs');
    await rclick(pill(VI)); await menuItem(/^New folder/).click(); await answer('Stems');
    const F = await ev(([c]) => (drwOf(col(c)).folders.find(f => f.name === 'Stems') || {}).id, [P.c]);
    ok(!!F && (await pills()).includes('Stems · 0') && (await pills()).length === 6 && !(await pills()).includes('+'), 'New folder… adds Stems as the sixth pill (the + goes)', await pills());
    await ev(([id, F]) => act('deck-mv', { dataset: { id, k: F } }), [s3, F]); await sleep(500);
    ok((await pills()).includes('Stems · 1') && await ev(([c, F]) => !!document.querySelector(`#list .cuts.dk[data-k="${F}"] .cuts-list .row`), [P.c, F]), 'a song moves into Stems and shows in it', await pills());
    await rclick(pill(F)); ok((await ctxItems()).includes('Rename…') && (await ctxItems()).includes('Delete folder…'), 'a folder of your own can be renamed and deleted'); await menuItem(/^Rename/).click(); await answer('Stem mixes');
    ok((await pills()).includes('Stem mixes · 1'), 'renamed', await pills());
    await rclick(pill(F)); await menuItem(/^Delete folder/).click(); await sleep(400); await ev(() => act('confirm-ok', { dataset: {} })); await sleep(600);
    ok(!(await pills()).some(p => /^Stem/.test(p)) && (await pills())[0] === 'Undesignated · 1' && await ev(([c, F, id]) => !drwOf(col(c)).folders.some(f => f.id === F) && !(id in (col(c).deckOf || {})), [P.c, F, s3]), 'Delete folder: the pill goes and its song is back in Undesignated', await pills());

    console.log('What the cloud was sent');
    await sleep(500); const S1 = await sent(), ops = S1.map(o => o.op);
    ok(['moveToDeckFolder', 'newDeckFolder', 'renameDeckFolder', 'deleteDeckFolder'].every(x => ops.includes(x)), 'deck changes went to POST /v1/cloud/edits', ops);
    ok(S1.some(o => o.op === 'moveToDeckFolder' && o.colId === P.c && o.trackId === s1 && o.folderId === DE) && S1.some(o => o.op === 'moveToDeckFolder' && o.trackId === s2 && o.folderId === VI), 'moveToDeckFolder carries colId, trackId and folderId', S1.filter(o => o.op === 'moveToDeckFolder'));
    ok(S1.some(o => o.op === 'newDeckFolder' && o.folderId === F && o.name === 'Stems') && S1.some(o => o.op === 'renameDeckFolder' && o.folderId === F && o.name === 'Stem mixes') && S1.some(o => o.op === 'deleteDeckFolder' && o.folderId === F), 'new, rename and delete carry the folder id (and name)', S1.filter(o => /Folder$/.test(o.op)));
    ok(await ev(() => !(S.deckQ || []).length && (window.__sent || []).flatMap(b => b.ops).every(o => /^d[a-z0-9]+$/.test(o.id) && S.webDone.includes(o.id))), 'the queue is empty once sent, and this computer marks its own ops done');
    await rclick(pill(VI)); await menuItem(/^Remove$/).click(); await sleep(500);
    const sd = (await sent()).filter(o => o.op === 'setDeck').pop();
    ok(sd && JSON.stringify(sd.f) === JSON.stringify(['~m.tr.un', '~m.tr.in', '~m.tr.al', '~m.tr.de']), 'Remove sends setDeck with the new row', sd);
    ok(await ev(async () => { const before = (window.__sent || []).length; S.cloud.on = false; deckEdit(col(S.colId), D => { D.f = D.f.slice(0, 3); }); await new Promise(r => setTimeout(r, 300)); const n = (window.__sent || []).length; S.cloud.on = true; return n === before && !(S.deckQ || []).length; }), 'with the cloud library off nothing is sent (the library list carries it)');

    console.log('Ops from the web, the phone or iOS');
    const W = await ev(async ([c, id]) => { const E = { ids: [], applied: 0, later: [], skip: new Set() }, C = UI.cloudTest, r = [];
      r.push(await webEditApply(C, { id: 'wdk1', op: 'setDeck', colId: c, f: ['~m.tr.vi', '~m.tr.un'] }, E));
      r.push(await webEditApply(C, { id: 'wdk2', op: 'newDeckFolder', colId: c, folderId: 'webf1', name: 'From the web' }, E));
      r.push(await webEditApply(C, { id: 'wdk3', op: 'moveToDeckFolder', colId: c, trackId: id, folderId: 'webf1' }, E));
      r.push(await webEditApply(C, { id: 'wdk4', op: 'renameDeckFolder', colId: c, folderId: 'webf1', name: 'Web folder' }, E));
      r.push(await webEditApply(C, { id: 'wdk5', op: 'moveToDeckFolder', colId: c, trackId: id, folderId: null }, E));
      r.push(await webEditApply(C, { id: 'wdk6', op: 'deleteDeckFolder', colId: c, folderId: 'webf1' }, E));
      const C0 = col(c); refresh(); return { r, f: C0.deck.f, cuts: C0.cuts.includes(id), of: C0.deckOf || {}, has: drwOf(C0).folders.some(f => f.id === 'webf1') }; }, [P.c, s3]);
    ok(W.r.every(x => x === true), 'each web op applies', W.r);
    ok(JSON.stringify(W.f) === JSON.stringify(['~m.tr.vi', '~m.tr.un']) && W.cuts && !(s3 in W.of) && !W.has, 'setDeck, new, move, rename, move back and delete leave the expected project', W);
    await sleep(400); ok(JSON.stringify(await pills()) === JSON.stringify(['Videos · 1', 'Undesignated · 1', '+']), 'the pills follow the web’s row', await pills());

    console.log('Sync fingerprint and a reload');
    ok(await ev(([c, id]) => { const C = col(c), a = cloudFp(C); C.deckOf = { ...(C.deckOf || {}), [id]: '~m.tr.de' }; const b = cloudFp(C); delete C.deckOf[id]; return a !== b; }, [P.c, s3]), 'c.deckOf is part of what syncs (cloudFp)');
    await ev(() => { delete UI.cloudTest; save(); }); await sleep(1500);
    await app.close().catch(() => { }); app = await launch(); w = await app.firstWindow(); watch(); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
    await ev(([c]) => { try { obClose('skip'); } catch (e) { } S.view = 'collection'; S.colId = c; refresh(); }, [P.c]); await sleep(700);
    ok(JSON.stringify(await pills()) === JSON.stringify(['Videos · 1', 'Undesignated · 1', '+']) && await ev(([c, id]) => col(c).deckOf[id] === '~m.tr.vi', [P.c, s2]), 'after a restart the row and the filed songs are the same', await pills());
    const bad = errs.filter(e => !/play\(\)|NotSupported|interrupted|AbortError/.test(e)); ok(!bad.length, 'no page errors', bad);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); }
  await app.close().catch(() => { });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
