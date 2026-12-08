// The folder deck: the pills under a project's tracklist, each one a Content Drawer folder (Undesignated, Instrumentals, Cover Art, ...), end to end in
// the real Electron app. Covers: the default two pills toggling open and closed (remembered per project), counts that match the drawer, a change in the
// drawer showing in the pill and the reverse, right-click > add Cover Art, the cap of 6 hiding the +, removing everything leaving "Link folder", reorder
// by dragging, a file dropped on a pill being filed in its folder, the layout at 1100 px in dark and light, and everything surviving a reload.
// Run (Linux):  xvfb-run -a node desktop/test/folder-deck.e2e.js     Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder; unset: a fresh fixture), SHOTS (folder for the screenshot, optional).
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  let app = await launch(), w = await app.firstWindow(); const errs = [];
  const watch = () => w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); watch();
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), B64 = wav(440).toString('base64');
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const pills = () => ev(() => [...document.querySelectorAll('#list .drawers.deck .deck-p')].map(b => b.textContent.trim().replace(/\s+/g, ' ')));
  const keys = () => ev(() => { const c = col(S.colId); return deckList(c); });
  const openList = k => ev(k => !!document.querySelector(`#list .drawers.deck .cuts[data-k="${k}"] .cuts-list`), k);
  const pill = k => w.locator(`#list .drawers.deck .deck-p[data-k="${k}"]`);
  const UN = '~m.tr.un', IN = '~m.tr.in', CV = '~m.mt.cv';
  const menuItem = re => w.locator('#ctx .ctx-i', { hasText: re }).first();
  const deckEmpty = async () => { const l = w.locator('#list .drawers.deck').first(); await l.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(100); for (let i = 0; i < 4; i++) { await sleep(300); const b = await l.boundingBox(); await w.mouse.click(b.x + b.width - 6, b.y + 6, { button: 'right' }); await sleep(300); if (await ev(() => document.querySelectorAll('#ctx .ctx-i').length > 0)) return; } }; /* the empty right end of the deck's first row */
  const rclick = async loc => { for (let i = 0; i < 4; i++) { try { await sleep(250); await loc.scrollIntoViewIfNeeded(); await loc.click({ button: 'right' }); await sleep(300); return; } catch (e) { if (i === 3) throw e; } } }; /* the list may redraw under the pointer */
  const png = () => ev(async () => { const cv = document.createElement('canvas'); cv.width = cv.height = 40; const x = cv.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 40, 40); const b = await new Promise(r => cv.toBlob(r, 'image/png')); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }); });
  const dropFile = (sel, b64, name, type) => ev(async ([sel, b64, name, type]) => { const el = document.querySelector(sel); if (!el) return 'missing'; const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type })); const r = el.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new DragEvent('dragenter', o)); el.dispatchEvent(new DragEvent('dragover', o)); el.dispatchEvent(new DragEvent('drop', o)); await new Promise(r => setTimeout(r, 900)); return 'ok'; }, [sel, b64, name, type]);
  const dragPill = (from, to, right) => ev(async ([from, to, right]) => { const a = document.querySelector(`#list .deck-p[data-k="${from}"]`), b = document.querySelector(`#list .deck-p[data-k="${to}"]`); if (!a || !b) return 'missing'; const dt = new DataTransfer(), r = b.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: right ? r.right - 3 : r.left + 3, clientY: r.top + r.height / 2 };
    a.dispatchEvent(new DragEvent('dragstart', { ...o, clientX: 0 })); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', { bubbles: true })); await new Promise(r => setTimeout(r, 400)); return 'ok'; }, [from, to, !!right]);
  const showProject = async () => { await ev(() => { try { obClose('skip'); } catch (e) { } const c = S.cols.find(x => !x.example && !isFolder(x)); S.view = 'collection'; S.colId = c.id; refresh(); }); await sleep(600); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; applyPrefs(); save(); });
    /* the fixture's project gets one song in Undesignated and two instrumentals */
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), c = S.cols.find(x => !x.example && !isFolder(x)), out = { c: c.id };
      const mk = async t => { const f = new File([blob(b64)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 1; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); return tr.id; };
      const left = c.tracks[c.tracks.length - 1]; c.tracks = c.tracks.filter(x => x !== left); c.cuts = [left]; c.inst = [await mk('Beat One'), await mk('Beat Two')]; out.left = left; out.n = c.tracks.length; save(); return out; }, B64);
    await showProject();

    console.log('The default pills');
    ok(JSON.stringify(await pills()) === JSON.stringify(['Undesignated · 1', 'Instrumentals · 2', 'Alternates · 0', 'Demos · 0', 'Videos · 0', '+']), 'five pills: Undesignated, Instrumentals, Alternates, Demos and Videos, each with its count, and a + to add another', await pills());
    for (const k of ['~m.tr.de', '~m.tr.vi']) { await rclick(pill(k)); const m = await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' ')));
      ok(m.some(x => /^Built in/.test(x)) && !m.includes('Rename…') && !m.includes('Delete folder…'), (k === '~m.tr.de' ? 'Demos' : 'Videos') + ' is locked: no Rename or Delete, only Remove from the row', m); await menuItem(/^Remove$/).click(); await sleep(400); }
    ok(JSON.stringify(await pills()) === JSON.stringify(['Undesignated · 1', 'Instrumentals · 2', 'Alternates · 0', '+']), 'with Demos and Videos taken off, the three song folders and a +', await pills());
    ok(!/folder deck/i.test(await ev(() => document.body.innerText + [...document.querySelectorAll('[title],[aria-label]')].map(e => (e.title || '') + (e.getAttribute('aria-label') || '')).join(' '))), 'the words "folder deck" are nowhere in the UI');
    ok(!(await openList(UN)) && !(await openList(IN)), 'both start closed');
    await pill(UN).click(); await sleep(300);
    ok(await openList(UN) && !(await openList(IN)), 'a click opens Undesignated right there, under the tracklist', await ev(() => document.querySelectorAll('#list .cuts[data-k="~m.tr.un"] .row').length));
    ok(await ev(() => { const d = document.querySelector('#list .drawers.deck'), r = [...document.querySelectorAll('#list .row[data-row="col"]')].pop(); return !!r && d.getBoundingClientRect().top >= r.getBoundingClientRect().bottom - 1; }), 'the deck sits below the last song');
    await pill(IN).click(); await sleep(300);
    ok(await openList(IN) && await ev(() => !!document.querySelector('#list .instd .inst-add [data-act="inst-addfiles"]')), 'Instrumentals opens beside it, with Add instrumentals…');
    await pill(UN).click(); await sleep(300);
    ok(!(await openList(UN)) && await openList(IN), 'a second click closes Undesignated; Instrumentals stays open');
    ok(await ev(() => { const o = col(S.colId).deck.open; return !!o['~m.tr.in'] && !o['~m.tr.un']; }), 'the open state is kept on the project (c.deck.open)');

    console.log('Counts and the Content Drawer');
    await ev(() => { dwOpen(true); }); await sleep(600);
    const nm = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
    await ev(([c]) => drwGo(c + '/~m.tr'), [P.c]); await sleep(400);
    ok((await nm()).includes('Undesignated') && (await nm()).includes('Instrumentals'), 'the drawer has Tracks › Undesignated and Tracks › Instrumentals', await nm());
    ok(await ev(([c]) => drwKids(col(c), DECK_UN).length === 1 && drwKids(col(c), DECK_IN).length === 2 && drwCount(col(c), DECK_UN) === 1 && drwCount(col(c), DECK_IN) === 2, [P.c]), 'the drawer folders hold the same songs the pills count');
    await ev(([c]) => drwGo(c + '/' + DECK_IN), [P.c]); await sleep(300); // eslint-disable-line
    ok((await nm()).length === 2 && (await nm()).some(n => /Beat One/.test(n)), 'Instrumentals in the drawer lists the two beats', await nm());
    await ev(([c, id]) => { const C = col(c); C.inst = C.inst.slice(1); save(); drwChanged(C); }, [P.c]); await sleep(400); // a change in the drawer's data, then the drawer's own refresh
    ok((await pills())[1] === 'Instrumentals · 1', 'a change on the drawer side shows in the pill at once', await pills());
    await pill(IN).click(); await sleep(200); await pill(IN).click(); await sleep(200);
    // the reverse: drag the Undesignated song onto the Instrumentals pill; the drawer folders follow
    await pill(UN).click(); await sleep(300);
    const mv = await ev(async ([sel, to]) => { const a = document.querySelector(sel), b = document.querySelector(to); if (!a || !b) return 'missing'; const dt = new DataTransfer(), r = b.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 };
      a.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true })); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', { bubbles: true })); await new Promise(r => setTimeout(r, 500)); return 'ok'; },
      ['#list .cuts[data-k="~m.tr.un"] .row', '#list .deck-p[data-k="~m.tr.in"]']);
    ok(mv === 'ok' && JSON.stringify(await pills()) === JSON.stringify(['Undesignated · 0', 'Instrumentals · 2', 'Alternates · 0', '+']), 'dragging a song from Undesignated onto the Instrumentals pill moves it', await pills());
    ok(await ev(([c]) => drwKids(col(c), DECK_IN).length === 2 && drwKids(col(c), DECK_UN).length === 0, [P.c]), 'and the drawer shows it there');

    console.log('Choosing the folders');
    await deckEmpty();
    const mi = await ev(() => [...document.querySelectorAll('#ctx .ctx-i, #ctx .ctx-head')].map(e => e.textContent.trim().replace(/\s+/g, ' ')));
    ok(mi.includes('Covers') && mi.includes('Marketing') && mi.includes('Project files'), 'right-click on the deck lists the drawer folders to add', mi);
    await menuItem(/^Covers/).click(); await sleep(500);
    ok(JSON.stringify(await keys()) === JSON.stringify([UN, IN, 'AL', CV].map(x => x === 'AL' ? '~m.tr.al' : x)), 'Covers is added at the end', await keys());
    const cvN = await ev(([c]) => drwCount(col(c), '~m.mt.cv'), [P.c]);
    ok((await pills())[3] === 'Covers · ' + cvN && cvN >= 1, 'its count is the drawer’s (the project cover)', [await pills(), cvN]);
    ok(await ev(() => !!document.querySelector('#list .drawers.deck .deck-plus')), 'a + pill waits at the end');
    await pill(CV).click(); await sleep(500);
    ok(await openList(CV) && await ev(() => document.querySelectorAll('#list .dk-grid .dk-t').length >= 1 && !!document.querySelector('#list .dk-grid .dk-t img')), 'Covers opens as a thumbnail grid with the cover in it');
    await w.locator('#list .dk-grid .dk-t[data-src]').first().dblclick(); await sleep(700);
    ok(await ev(([c]) => DW.open && DRW.loc === c + '/~m.mt.cv' && !!DRW.sel, [P.c]), 'double-clicking a thumbnail opens it in the Content Drawer, selected');
    await ev(() => dwOpen(false)); await sleep(300);

    console.log('Dropping files on a pill');
    const b64 = await png(), before = await ev(([c]) => drwCount(col(c), '~m.mt.cv'), [P.c]);
    ok(await dropFile('#list .deck-p[data-k="~m.mt.cv"]', b64, 'moodboard.png', 'image/png') === 'ok', 'a picture is dropped on the Covers pill');
    ok(await ev(([c, n]) => drwCount(col(c), '~m.mt.cv') === n + 1 && drwAssets(col(c), true).some(a => a.name === 'moodboard' || a.name === 'moodboard.png') && drwAssets(col(c), true).filter(a => a.it && a.it.f === '~m.mt.cv').length === 1, [P.c, before]) && (await pills())[3] === 'Covers · ' + (before + 1), 'it is filed in Materials › Cover Art and the pill counts it', await pills());
    ok(await ev(() => document.querySelectorAll('#list .dk-grid .dk-t[data-src]').length) >= 2, 'the open grid shows it');
    await ev(([c]) => { dwOpen(true); drwGo(c + '/~m.mt.cv'); }, [P.c]); await sleep(500);
    ok((await nm()).some(n => /moodboard/.test(n)), 'and the Content Drawer lists it in Covers', await nm());
    await ev(() => dwOpen(false)); await sleep(300);

    console.log('Six pills at most');
    for (const re of [/^Marketing/, /^CDs/]) { await rclick(w.locator('#list .deck-plus')); await menuItem(re).click(); await sleep(450); }
    ok((await keys()).length === 6 && !(await ev(() => !!document.querySelector('#list .drawers.deck .deck-plus'))), 'at six pills the + goes away', await pills());
    await rclick(pill(CV)); const full = await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' ')));
    ok(full.includes('Remove') && full.some(x => /Up to 6/.test(x)) && !full.includes('Drum kits'), 'a full deck offers Remove but no more folders', full); await ev(() => closeCtx());
    ok(await ev(() => { const m = document.querySelector('#main'); return m.scrollWidth <= m.clientWidth + 1; }), 'no sideways overflow at 1500 px');
    await w.setViewportSize({ width: 1100, height: 900 }); await sleep(500);
    for (const k of [UN, IN]) await ev(([c, k]) => { deckSetOpen(col(c), k, false); renderList(); }, [P.c, k]);
    ok(await ev(() => { const m = document.querySelector('#main'), d = document.querySelector('#list .drawers.deck'), r = d.getBoundingClientRect(), ps = [...d.querySelectorAll('.deck-p')].map(b => b.getBoundingClientRect()); return m.scrollWidth <= m.clientWidth + 1 && r.right <= m.getBoundingClientRect().right + 1 && ps.every(p => p.right <= r.right + 1); }), 'six pills do not overflow at 1100 px (dark)', await ev(() => { const m = document.querySelector('#main'); return [m.scrollWidth, m.clientWidth]; }));
    ok(await ev(() => { const ps = [...document.querySelectorAll('#list .deck-p')].map(b => Math.round(b.getBoundingClientRect().top)); return ps.length === 6; }), 'the pills wrap to more rows when they must');
    await ev(() => { S.prefs.theme = 'light'; applyPrefs(); }); await sleep(500);
    ok(await ev(() => { const m = document.querySelector('#main'); return m.scrollWidth <= m.clientWidth + 1; }) && await ev(() => { const b = document.querySelector('#list .deck-p'), cs = getComputedStyle(b); return cs.color !== cs.backgroundColor && getComputedStyle(b).opacity === '1'; }), 'and not in light mode either');
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await w.setViewportSize({ width: 1500, height: 950 }); await sleep(400);

    console.log('Reorder');
    ok(await dragPill('~m.mt.cv', UN) === 'ok' && (await keys())[0] === CV && (await keys())[1] === UN, 'dragging Cover Art onto the left of Undesignated puts it first', await keys());
    ok(await dragPill(CV, IN, true) === 'ok' && JSON.stringify((await keys()).slice(0, 3)) === JSON.stringify([UN, IN, CV]), 'dragging it to the right of Instrumentals puts it third', await keys());

    console.log('Removing');
    await rclick(pill('~m.mt.mk')); await menuItem(/^Remove$/).click(); await sleep(400);
    ok(!(await keys()).includes('~m.mt.mk') && (await keys()).length === 5 && await ev(() => !!document.querySelector('#list .deck-plus')), 'Remove takes a pill off and brings the + back', await keys());
    for (let i = 0; i < 5; i++) { const k = (await keys())[0]; await rclick(pill(k)); await menuItem(/^Remove$/).click(); await sleep(350); }
    ok((await keys()).length === 0 && JSON.stringify(await pills()) === JSON.stringify(['Link folder']), 'with none left, one “Link folder” pill remains', await pills());
    ok(await ev(() => { const b = document.querySelector('#list .deck-link'); return getComputedStyle(b).borderTopStyle === 'dashed'; }), 'drawn hollow with a dashed outline');
    await ev(() => closeCtx());
    ok(await ev(([c]) => !!col(c).drawer, [P.c]) && await ev(([c]) => drwCount(col(c), DECK_IN) === 2, [P.c]), 'removing a pill leaves the folder and its songs alone');
    await w.locator('#list .deck-link').click(); await sleep(300);
    await menuItem(/^Instrumentals/).click(); await sleep(400);
    await rclick(w.locator('#list .deck-plus')); await menuItem(/^Covers/).click(); await sleep(400);
    await rclick(w.locator('#list .deck-plus')); await menuItem(/^Undesignated/).click(); await sleep(400);
    if (!(await openList(CV))) { await pill(CV).click(); await sleep(400); } /* its open state was kept while it was off the deck */
    ok(JSON.stringify(await keys()) === JSON.stringify([IN, CV, UN]), 'Link folder offers the folders; they are added in the order chosen', await keys());
    await ev(() => closeCtx());

    console.log('A reload');
    await ev(() => { save(); }); await sleep(1500);
    const doc = await ev(() => { const d = libDoc(), c = d.cols.find(x => x.id === S.colId); return c && c.deck; });
    ok(doc && JSON.stringify(doc.f) === JSON.stringify([IN, CV, UN]) && doc.open && doc.open[CV], 'the deck travels with the project in the cloud library (libDoc)', doc);
    await app.close().catch(() => { }); app = await launch(); w = await app.firstWindow(); watch(); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
    await showProject();
    ok(JSON.stringify(await keys()) === JSON.stringify([IN, CV, UN]), 'the same pills in the same order', await keys());
    ok(await openList(CV) && !(await openList(IN)), 'Cover Art is still open, the others closed');
    ok(JSON.stringify(await pills()) === JSON.stringify(['Instrumentals · 2', 'Covers · ' + (before + 1), 'Undesignated · 0', '+']), 'with their counts', await pills());

    console.log('Four pills, one open (screenshot)');
    await rclick(w.locator('#list .deck-plus')); await menuItem(/^Marketing/).click(); await sleep(400);
    await ev(() => { S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; delete S.prefs.myTheme; applyPrefs(); refresh(); }); await sleep(3500); /* Crystal, dark; the toast is gone */
    ok((await keys()).length === 4, 'four pills', await pills()); await shot('folder-deck-4-pills');
    const bad = errs.filter(e => !/play\(\)|NotSupported|interrupted|AbortError/.test(e)); ok(!bad.length, 'no page errors', bad);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); }
  finally { await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0); }
})();
