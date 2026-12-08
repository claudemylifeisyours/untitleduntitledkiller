// Alternate versions (bh-alternates), end to end in the real Electron app. A project gets the Alternates drawer in the folder deck next to Undesignated and
// Instrumentals (grid by default, Grid | List like the others). A song can be the child of another song (t.altOf = its parent): "Link alternate version…" and
// "Create alternate version" (the audio copied as a new song, linked, put in Alternates) are in the Track Menu. An alternate is a full song (its own DAW links,
// versions, play, drag); it lives in Undesignated, Alternates or the tracklist and stays linked. The parent shows an "N alternates" chip and lists them; the child
// reads "(alternate of Parent)". Deleting a parent unlinks its children; deleting a child removes its link. Duplicate project, the project download, collab
// snapshots, the cloud library and the web edit ops carry the links.
// Run (Linux):  xvfb-run -a node desktop/test/alternates.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder; build first: cd desktop && node make-page.js), SHOTS (screenshot folder, optional).
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const JSZip = require('../app/lib/jszip.min.js');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 16000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-alt-')); let pdDir = '';
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a);
  const menu = sel => ev(sel => { const m = document.querySelector(sel); if (!m) return null; return [...m.children].map(e => e.classList.contains('ctx-sep') ? '—' : e.classList.contains('ctx-head') ? '#' + e.textContent.trim() : e.querySelector('span:not(.ctx-ic)') ? e.querySelector('span:not(.ctx-ic)').textContent.trim() + (e.classList.contains('has-sub') ? ' ›' : '') : e.textContent.trim()); }, sel);
  const closeAll = () => ev(() => { closeCtx(); if (UI.modal) closeModal(); });
  const B64 = hz => wav(hz).toString('base64');
  /* a real drag: dragstart on a row, dragover and drop on a target (DataTransfer from the page) */
  const dragTo = (from, to) => ev(async ([from, to]) => { const a = document.querySelector(from), b = document.querySelector(to); if (!a || !b) return 'missing ' + (a ? to : from); const dt = new DataTransfer(), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    a.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true })); b.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
    b.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y })); a.dispatchEvent(new DragEvent('dragend', { bubbles: true })); await new Promise(r => setTimeout(r, 400)); return 'ok'; }, [from, to]);
  try {
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); });
    const P = await ev(async (b64) => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), ids = {};
      const mk = async (t, s) => { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 1; tr.size = f.size; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); ids[t] = tr.id; return tr; };
      const c = newProject('Night Drive'); c.artists = ['June']; for (const [i, t] of ['Intro', 'Second Song', 'Left Out', 'Intro Radio Edit', 'Second Acoustic', 'Third Take', 'Intro Beat'].entries()) await mk(t, b64[i % b64.length]);
      c.tracks = [ids.Intro, ids['Second Song']]; c.cuts = [ids['Left Out']]; c.inst = [ids['Intro Beat']]; c.alt = [ids['Intro Radio Edit']]; c.cuts.push(ids['Second Acoustic']); S.tracks.find(t => t.id === ids['Intro Radio Edit']).altOf = ids.Intro;
      S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, ids }; }, [B64(440), B64(550), B64(660)]);
    const I = P.ids;

    console.log('The Alternates pill in the folder deck');
    const pills = () => ev(() => [...document.querySelectorAll('#list .drawers.deck .deck-p')].map(b => b.textContent.trim().replace(/\s+/g, ' ')));
    ok(JSON.stringify(await pills()) === JSON.stringify(['Undesignated · 2', 'Instrumentals · 1', 'Alternates · 1', 'Demos · 0', 'Videos · 0', '+']), 'Undesignated, Instrumentals and Alternates (then Demos and Videos), then a +', await pills());
    ok(await ev(() => { const a = [...document.querySelectorAll('#list .drawers.deck .deck-p')]; return a[0].getBoundingClientRect().top === a[2].getBoundingClientRect().top && a[2].getBoundingClientRect().left > a[1].getBoundingClientRect().left; }), 'the three pills sit side by side, Alternates to the right of Instrumentals');
    await ev(id => act('deck-tog', { dataset: { id, k: DECK_AL } }), P.c); await sleep(400);
    ok(await ev(() => !!document.querySelector('#list .cuts.altd.open .dk-sgrid .tcard[data-row="alt"]')), 'opens as a grid of song cards by default');
    ok(await ev(() => [...document.querySelectorAll('#list .cuts.altd .dk-bar button')].map(b => b.textContent.trim()).join(',') === 'Grid,List'), 'with the same Grid | List toggle');
    await w.locator('#list .cuts.altd .dk-bar button[data-k="list"]').click(); await sleep(400);
    ok(await ev(() => !!document.querySelector('#list .cuts.altd .dk-scols .row[data-row="alt"]')), 'List turns it into rows'); await shot('alt-list-dark');
    await w.locator('#list .cuts.altd .dk-bar button[data-k="grid"]').click(); await sleep(300);

    console.log('Parent and child');
    ok(await ev(([p]) => { const r = document.querySelector(`#list .row[data-row="col"][data-id="${p}"] .alt-chip`); return !!r && /1 alternate$/.test(r.textContent.trim()); }, [I.Intro]), 'the parent has a small "1 alternate" chip');
    ok(await ev(id => { const b = document.querySelector(`#list .row[data-id="${id}"] .meta b, #list .tcard[data-id="${id}"] .meta b`); return /\(alternate of Intro\)/.test(b.textContent) && !!b.querySelector('button.alt-of'); }, I['Intro Radio Edit']), 'the child reads "Intro Radio Edit (alternate of Intro)", the parent a button');
    await ev(() => { const d = document.querySelector('#list .drawers'); d.scrollIntoView({ block: 'center' }); }); await sleep(400); await shot('alt-drawer-dark');
    await w.locator(`#list .row[data-id="${I.Intro}"] .alt-chip`).click({ force: true }); await sleep(400);
    let M = await menu('#ctx'); ok(M && M.includes('Play alternate') && M.includes('Open alternate'), 'the chip lists the alternate: Play and Open', M); await shot('alt-chip-menu-dark'); await closeAll();
    await w.locator(`#list .row[data-id="${I['Intro Radio Edit']}"] .alt-of`).click({ force: true }); await sleep(500);
    ok(await ev(id => S.cur === id, I.Intro), 'the parent in the bracket plays the parent');
    await ev(([a]) => act('inst-go', { dataset: { id: a } }), [I['Intro Radio Edit']]); await sleep(700);
    ok(await ev(id => !!document.querySelector(`#list .cuts.altd.open .row[data-id="${id}"], #list .cuts.altd.open .tcard[data-id="${id}"]`), I['Intro Radio Edit']), 'Open alternate goes to it in the Alternates drawer');

    console.log('Playback: the drawer is its own list');
    await w.locator(`#list .cuts.altd .tcard[data-id="${I['Intro Radio Edit']}"] .meta`).first().click({ position: { x: 4, y: 4 }, force: true }).catch(() => { }); await sleep(500);
    ok(await ev(id => S.cur === id && JSON.stringify(S.queue) === JSON.stringify([id]), I['Intro Radio Edit']), 'a song in Alternates plays Alternates alone');
    await ev(id => act('play-col', { dataset: { id } }), P.c); await sleep(500);
    ok(await ev(ids => JSON.stringify(S.queue) === JSON.stringify(ids), [I.Intro, I['Second Song']]), 'Play for the project never includes Alternates');
    await ev(() => { if (S.playing) toggle(); });

    console.log('The Track Menu: Link alternate version… and Create alternate version');
    await ev(id => { act('tm-open', { dataset: { id } }); }, I['Second Song']); await sleep(600);
    const tm = await ev(() => document.querySelector('#modal').textContent);
    ok(/Alternates/.test(tm) && /Link alternate version…/.test(tm) && /Create alternate version/.test(tm), 'the Track Menu has an Alternates folder with both', tm.slice(0, 300)); await shot('alt-trackmenu-dark');
    await closeAll();
    await ev(id => act('alt-link', { dataset: { id, k: 'child' } }), I['Second Acoustic']); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'altlink' && /Link alternate version/.test(document.querySelector('#modal').textContent) && document.querySelectorAll('#il-list .il-r').length > 0), 'Link alternate version… opens a picker (this is an alternate of…)');
    ok(await ev(() => [...document.querySelectorAll('#modal .seg button')].map(b => b.textContent).join('|') === 'This is an alternate of…|Add an alternate to this'), 'with both ways: pick the parent, or pick an existing song to be its alternate');
    ok(await ev(id => ![...document.querySelectorAll('#il-list .il-r')].some(b => b.dataset.id === id), I['Intro Radio Edit']), 'an alternate is not offered as a parent (one level)'); await shot('alt-link-dark');
    await w.locator(`#il-list .il-r[data-id="${I['Second Song']}"]`).click(); await sleep(400);
    ok(await ev(([a, p]) => trk(a).altOf === p, [I['Second Acoustic'], I['Second Song']]), 'picking the parent links it');
    ok(await ev(id => !!document.querySelector(`#il-list .il-r.on[data-id="${id}"]`), I['Second Song']), 'and ticks it');
    await w.locator(`#il-list .il-r[data-id="${I['Second Song']}"]`).click(); await sleep(300);
    ok(await ev(a => !trk(a).altOf, I['Second Acoustic']), 'tapping it again unlinks');
    await w.locator('#modal .seg button[data-k="parent"]').click(); await sleep(400);
    await w.locator(`#il-list .il-r[data-id="${I['Third Take']}"]`).click(); await sleep(300);
    ok(await ev(([a, p]) => trk(a).altOf === p, [I['Third Take'], I['Second Acoustic']]), 'the other way: picking an existing song makes it an alternate of this one');
    await closeAll();
    const mk = await ev(async id => { const c = col(S.colId), before = S.tracks.length; await altCreate(id); const n = S.tracks.find(t => t.altOf === id && /\(alt\)/.test(t.title)); const b = n && await DB.get(n.id); return { added: S.tracks.length - before, title: n && n.title, parent: n && n.altOf === id, inAlt: !!n && c.alt.includes(n.id), audio: !!b && b.size > 0, own: !!n && n.cow === 1 && (n.links || []).length === 0, id: n && n.id }; }, I.Intro);
    ok(mk.added === 1 && mk.parent && mk.inAlt && mk.audio && mk.own, 'Create alternate version copies the audio as a new song, linked as a child and in Alternates', mk);
    await sleep(500); ok(JSON.stringify((await pills()).slice(0, 3)) === JSON.stringify(['Undesignated · 2', 'Instrumentals · 1', 'Alternates · 2']), 'the pill counts it', await pills());
    ok(await ev(p => document.querySelector(`#list .row[data-row="col"][data-id="${p}"] .alt-chip`).textContent.trim().endsWith('2 alternates'), I.Intro), 'the parent chip says 2 alternates');

    console.log('An alternate is a full song');
    const full = await ev(([a, p]) => { const t = trk(a); t.links = [{ app: 'FL Studio', path: 'C:/Music/radio-edit.flp' }]; const par = trk(p); const ver = { id: uid(), name: 'Alt master', dur: 1, added: Date.now() }; t.versions = [ver]; return { own: !(par.links || []).some(l => /radio-edit/.test(l.path)) && !(par.versions || []).length, vers: dsVers(t).length, menu: trackMenu(t, false).some(x => x.label === 'Track Menu…') && trackMenu(t, false).some(x => x.label === 'Versions') }; }, [I['Intro Radio Edit'], I.Intro]);
    ok(full.own && full.vers === 2 && full.menu, 'its own DAW project link and versions, and the full song menu', full);
    const sm = await ev(id => trackMenu(trk(id), false).filter(x => x.head).map(x => x.head + '|' + (x.headHTML || '').length > 0).join(), I['Intro Radio Edit']);
    ok(/alternate of Intro/.test(await ev(id => trackMenu(trk(id), false)[0].head, I['Intro Radio Edit'])), 'its menu is headed "Name (alternate of Parent)"', sm);

    console.log('Moving between Undesignated, Alternates and the tracklist');
    const mv1 = await dragTo(`#list .cuts.altd .row[data-id="${I['Intro Radio Edit']}"]`, '#list .deck-p[data-k="~m.tr.un"]');
    ok(mv1 === 'ok' && await ev(id => cutIds(col(S.colId)).includes(id) && !altIds(col(S.colId)).includes(id) && trk(id).altOf === trk(id).altOf && !!trk(id).altOf, I['Intro Radio Edit']), 'drag an alternate from Alternates onto the Undesignated pill: it moves and stays linked', mv1);
    await ev(id => { if (!deckOpen(col(id), DECK_UN)) act('deck-tog', { dataset: { id, k: DECK_UN } }); }, P.c); await sleep(400);
    const mv2 = await dragTo(`#list .cuts[data-k="~m.tr.un"] .row[data-id="${I['Intro Radio Edit']}"]`, '#list .deck-p[data-k="~m.tr.al"]');
    ok(mv2 === 'ok' && await ev(id => altIds(col(S.colId)).includes(id) && !cutIds(col(S.colId)).includes(id), I['Intro Radio Edit']), 'and back onto the Alternates pill', mv2);
    const mv3 = await dragTo(`#list .cuts[data-k="~m.tr.un"] .row[data-id="${I['Left Out']}"]`, '#list .deck-p[data-k="~m.tr.al"]');
    ok(mv3 === 'ok' && await ev(id => altIds(col(S.colId)).includes(id) && !cutIds(col(S.colId)).includes(id), I['Left Out']), 'any song can be dragged into Alternates', mv3);
    await ev(id => { const c = col(S.colId); altMove(c, id, 'cuts'); save(); refresh(); }, I['Left Out']); await sleep(300);
    await ev(id => act('alt-out', { dataset: { id } }), I['Intro Radio Edit']); await sleep(400);
    ok(await ev(id => col(S.colId).tracks.includes(id) && !altIds(col(S.colId)).includes(id) && !!trk(id).altOf, I['Intro Radio Edit']), 'moved into the tracklist it shows there and stays linked');
    ok(await ev(id => { const r = document.querySelector(`#list .row[data-row="col"][data-id="${id}"] .meta b`); return !!r && /alternate of Intro/.test(r.textContent); }, I['Intro Radio Edit']), 'with its (alternate of Intro)');
    ok(await ev(id => trackMenu(trk(id), true).flatMap(x => x.sub || [x]).some(x => x.act === 'alt-in'), I['Intro Radio Edit']), 'and its menu offers Move to alternates');
    await ev(id => act('alt-in', { dataset: { id } }), I['Intro Radio Edit']); await sleep(400);
    ok(await ev(id => altIds(col(S.colId)).includes(id) && !col(S.colId).tracks.includes(id), I['Intro Radio Edit']), 'Move to alternates puts it back in the drawer');
    await ev(id => act('inst-in', { dataset: { id } }), I['Intro Radio Edit']); await sleep(300);
    ok(await ev(id => instIds(col(S.colId)).includes(id) && !altIds(col(S.colId)).includes(id) && !(col(S.colId).alt || []).includes(id), I['Intro Radio Edit']), 'a song is in one place only: Move to instrumentals takes it out of Alternates');
    await ev(id => { altMove(col(S.colId), id, 'alt'); save(); refresh(); }, I['Intro Radio Edit']); await sleep(300);
    ok(JSON.stringify(await pills()).includes('Alternates'), 'the deck is still there', await pills());

    console.log('Unlinking, deleting');
    const del = await ev(([c, p, ch]) => { const kid = trk(ch); const t2 = newTrack(null, 'Temp Parent'); S.tracks.push(t2); kid.altOf = t2.id; altMap.m = null; trashTrack(t2); const a = !kid.altOf && !!trk(ch); /* the parent is gone: the child stays, unlinked */
      const kid2 = newTrack(null, 'Temp Child'); kid2.altOf = p; S.tracks.push(kid2); col(c).alt.push(kid2.id); altMap.m = null; const before = altsFor(trk(p)).length; trashTrack(kid2); const b = altsFor(trk(p)).length === before - 1 && !col(c).alt.includes(kid2.id); return { a, b }; }, [P.c, I.Intro, I['Third Take']]);
    ok(del.a, 'deleting a parent unlinks its alternates; they stay', del); ok(del.b, 'deleting an alternate removes the link and leaves the drawer', del);
    await ev(id => { altLink(trk(id), trk(trk(id).altOf || id)); }, I['Intro Radio Edit']);
    ok(await ev(id => { const t = trk(id); const was = !!t.altOf; act('alt-unlink', { dataset: { id } }); return was && !trk(id).altOf; }, I['Intro Radio Edit']), 'Unlink from parent removes the link (the song stays where it is)');
    await ev(([a, p]) => altLink(trk(a), trk(p)), [I['Intro Radio Edit'], I.Intro]);

    console.log('Duplicate project, downloads, collab, cloud, web');
    const dup = await ev(async id => { await duplicateProject(id, true); const src = col(id), c = S.cols[S.cols.indexOf(src) + 1]; return { alt: altIds(c).map(x => trk(x).title), linked: altIds(c).every(x => !!trk(x).altOf) }; }, P.c);
    ok(dup.alt.length >= 1, 'Duplicate project keeps the Alternates drawer', dup); ok(dup.linked, 'and the links');
    const co = await ev(c => { const C = col(c), A = coAreas(C, null), snap = A.tracklist.info.proj; return { alt: snap.alt, of: snap.altOf, demos: A.demos.items.map(i => i.id) }; }, P.c);
    ok(co.alt.includes(I['Intro Radio Edit']) && co.of[I['Intro Radio Edit']] === I.Intro && co.demos.includes(I['Intro Radio Edit']), 'a collab share carries the alternates and their links', co);
    const doc = await ev(() => { const d = libDoc(); return { alt: d.cols.some(c => Array.isArray(c.alt) && c.alt.length), link: d.tracks.some(t => t.altOf) }; });
    ok(doc.alt && doc.link, 'the cloud library carries c.alt and t.altOf', doc);
    const fp = await ev(([c, a]) => { const C = col(c), f1 = cloudFp(C), t = trk(a), o = t.altOf; delete t.altOf; const f2 = cloudFp(C); t.altOf = o; return f1 !== f2; }, [P.c, I['Intro Radio Edit']]);
    ok(fp, 'a change of a link makes the project sync again');
    const we = await ev(async ([c, s, k]) => { const E = { skip: new Set() }, ap = o => webEditApply(null, o, E), C = col(c), out = {};
      out.to = await ap({ op: 'moveToAlt', colId: c, trackId: s }); out.inAlt = altIds(C).includes(s) && !C.tracks.includes(s);
      out.from = await ap({ op: 'moveFromAlt', colId: c, trackId: s, to: 'cuts' }); out.inCuts = cutIds(C).includes(s) && !altIds(C).includes(s);
      out.link = await ap({ op: 'linkAlt', trackId: k, songId: s }); out.linked = trk(k).altOf === s; out.un = await ap({ op: 'unlinkAlt', trackId: k }); out.unlinked = !trk(k).altOf; return out; }, [P.c, I['Second Song'], I['Third Take']]);
    ok(we.to === true && we.inAlt && we.from === true && we.inCuts && we.link === true && we.linked && we.un === true && we.unlinked, 'the web edit ops: moveToAlt, moveFromAlt, linkAlt, unlinkAlt', we);
    const rt = await ev(async b64 => { const bl = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }), C = newProject('Restored'); S.cols.push(C);
      const meta = { tracks: [{ id: 'pa', title: 'Parent Song', file: 'p.wav' }, { id: 'pb', title: 'Child Take', file: 'Alternates/c.wav', place: 'alt', altOf: 'pa' }] };
      const ids = await restoreTracks(C, meta, p => ({ blob: bl, name: p })); const kid = S.tracks.find(t => t.title === 'Child Take'), par = S.tracks.find(t => t.title === 'Parent Song');
      return { n: ids.length, kidAlt: C.alt.includes(kid.id), parent: kid.altOf === par.id, tl: C.tracks.includes(par.id) && !C.tracks.includes(kid.id) }; }, B64(440));
    ok(rt.n === 2 && rt.kidAlt && rt.parent && rt.tl, 'a project download (project.json with place "alt" and altOf) restores the Alternates drawer and its links', rt);

    console.log('Light and dark');
    await ev(() => { S.prefs.theme = 'light'; applyPrefs(); }); await sleep(500);
    await ev(id => act('deck-tog', { dataset: { id: S.colId, k: DECK_AL } }), P.c); await sleep(200);
    await ev(id => { if (!deckOpen(col(S.colId), DECK_AL)) act('deck-tog', { dataset: { id: S.colId, k: DECK_AL } }); }); await sleep(400);
    await ev(() => { const d = document.querySelector('#list .drawers'); d.scrollIntoView({ block: 'center' }); }); await sleep(400); await shot('alt-drawer-light');
    ok(await ev(() => { const b = document.querySelector('#list .deck-p[data-k="~m.tr.al"]'), cs = getComputedStyle(b); return cs.color !== cs.backgroundColor; }), 'the Alternates pill is readable in light');
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); });
  } catch (e) { fails++; console.log('  FAIL crashed: ' + String(e.stack || e).slice(0, 700)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})();
