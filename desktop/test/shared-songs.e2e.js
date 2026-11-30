// Songs shared by two projects are copied on the first change (copy-on-write), end to end in the real Electron app.
// "Add to › Another project" puts the same song in both projects; the first rename, version, status, notes... made inside a project now makes a real
// copy for that project (new id, its own versions and audio) and leaves the other project's song untouched. A song in one project is edited in place.
// Run (Linux):  xvfb-run -a node desktop/test/shared-songs.e2e.js     Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (see track-menu.e2e.js). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
function wav(hz, secs = 1.5, sr = 22050) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-')), NEW = path.join(tmp, 'Extra take.wav'); fs.writeFileSync(NEW, wav(660));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const go = async id => { await ev(id => act('col', { dataset: { id } }), id); await sleep(600); };
  try {
    /* two projects; songs: Alpha (A only, with a version), Beta (A + B), Gamma (A + B), Delta (A + B, with a version), Solo (A only) */
    const P = await ev(async ([a, b]) => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' });
      const A = newProject('Project A'), B = newProject('Project B'); A.artists = []; B.artists = []; const ids = {};
      for (const [t, s] of [['Alpha', a], ['Beta', b], ['Gamma', a], ['Delta', b], ['Solo', a]]) { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); A.tracks.push(tr.id); ids[t] = tr.id; }
      for (const t of ['Alpha', 'Delta']) { const tr = trk(ids[t]), vid = uid(), vf = new File([blob(b)], t + ' v2.wav', { type: 'audio/wav' }); await DB.put(vid, vf); srcs[vid] = URL.createObjectURL(vf); tr.versions.push({ id: vid, name: t + ' v2', dur: 1.5, added: Date.now() }); tr.ver = vid; }
      S.cols.push(A, B); save(); return { A: A.id, B: B.id, ids }; }, [wav(440).toString('base64'), wav(550).toString('base64')]);
    const I = P.ids; await go(P.A);

    console.log('Add to another project: the same song is in both');
    await w.locator(`#list .row[data-id="${I.Beta}"]`).click({ button: 'right' }); await sleep(300);
    await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Add to' }).first().hover(); await sleep(300);
    await w.locator('#ctxsub .ctx-i', { hasText: 'Project B' }).first().click(); await sleep(400);
    await ev(([ids, B]) => sendTracks([ids.Gamma, ids.Delta], B, false), [I, P.B]); await sleep(200);
    ok(await ev(([B, ids]) => col(B).tracks.join() === [ids.Beta, ids.Gamma, ids.Delta].join(), [P.B, I]), 'Beta, Gamma and Delta are now in both projects with the same song ids');

    console.log('Rename in project B');
    await go(P.B);
    await w.locator(`#list .row[data-id="${I.Beta}"]`).click({ button: 'right' }); await sleep(300);
    await w.locator('#ctx .ctx-i', { hasText: 'Rename' }).first().click(); await sleep(300);
    await w.locator('input.inl-edit').fill('Beta (B mix)'); await w.locator('input.inl-edit').press('Enter'); await sleep(900);
    const R = await ev(([A, B, id]) => { const b = col(B).tracks[0], ta = trk(id), tb = trk(b); return { bId: b, same: b === id, aTracks: col(A).tracks.includes(id), aTitle: ta && ta.title, bTitle: tb && tb.title, aCopy: col(A).tracks.includes(b), toast: document.querySelector('#toast').textContent }; }, [P.A, P.B, I.Beta]);
    ok(R.aTitle === 'Beta' && R.aTracks, 'project A keeps the old name and the original song', R);
    ok(!R.same && R.bTitle === 'Beta (B mix)' && !R.aCopy, 'project B has a new song id with the new name', R);
    ok(/separate copy for Project B; Project A keeps the original/.test(R.toast), 'the toast says a separate copy was made', R.toast);
    const au = await ev(async ([id, nid]) => { const a = await DB.get(id), b = await DB.get(nid); return { a: a && a.size, b: b && b.size, src: !!srcs[nid], dur: trk(nid).dur === trk(id).dur }; }, [I.Beta, R.bId]);
    ok(au.a > 1000 && au.a === au.b && au.src, 'the copy has the same audio (stored under its own id, playable at once)', au);
    ok(await ev(([B, nid]) => col(B).tracks.indexOf(nid) === 0 && trk(nid).cow === 1, [P.B, R.bId]), 'the copy sits in the same place in the tracklist');

    console.log('Add a version in project B');
    const dBefore = await ev(id => trk(id).versions.map(v => v.id), I.Delta);
    await ev(id => { act('ds-vaddm', { dataset: { id } }); }, I.Delta); await sleep(300); await w.setInputFiles('#verfile', NEW);
    let V = null; for (let i = 0; i < 40 && !(V && V.bn > V.an); i++) { await sleep(250); V = await ev(([B, id]) => { const nid = col(B).tracks[2], t = trk(nid); return { nid, same: nid === id, bn: t.versions.length, an: trk(id).versions.length, vs: t.versions.map(v => v.id) }; }, [P.B, I.Delta]); }
    ok(V && !V.same && V.bn === dBefore.length + 1 && V.an === dBefore.length, 'B got a copy with the new version; A has no new version', V);
    ok(V && V.vs.slice(0, dBefore.length).every(x => !dBefore.includes(x)), 'the copy’s versions have their own ids', V);
    ok(await ev(async v => { for (const x of v) if (!(await DB.get(x))) return false; return true; }, V.vs), 'the audio of every version of the copy is stored');
    ok(await ev(([B, A, id]) => { const t = trk(col(B).tracks[2]); return t.ver === t.versions[t.versions.length - 1].id && trk(id).ver === trk(id).versions[0].id; }, [P.B, P.A, I.Delta]), 'the new version is active in B; A still uses its own');

    console.log('Change status in project A');
    await go(P.A);
    const st0 = await ev(id => trk(id).status, I.Gamma);
    await ev(id => act('set-st', { dataset: { id, k: 'final' } }), I.Gamma); await sleep(500);
    const S1 = await ev(([A, B, id]) => ({ aId: col(A).tracks[2], bId: col(B).tracks[1], bSt: trk(id).status, aSt: trk(col(A).tracks[2]).status }), [P.A, P.B, I.Gamma]);
    ok(S1.aSt === 'final' && S1.aId !== I.Gamma && S1.bId === I.Gamma && S1.bSt === st0 && st0 !== 'final', 'A got its own copy with the new status; B’s song is unchanged', S1);

    console.log('A song in one project is edited in place');
    await ev(id => { act('set-st', { dataset: { id, k: 'final' } }); }, I.Solo); await sleep(300);
    await w.locator(`#list .row[data-id="${I.Solo}"]`).click({ button: 'right' }); await sleep(300);
    await w.locator('#ctx .ctx-i', { hasText: 'Rename' }).first().click(); await sleep(300);
    await w.locator('input.inl-edit').fill('Solo 2'); await w.locator('input.inl-edit').press('Enter'); await sleep(700);
    const n = await ev(([A, id]) => ({ in: col(A).tracks.includes(id), t: trk(id).title, st: trk(id).status, copies: S.tracks.filter(t => t.cow).length }), [P.A, I.Solo]);
    ok(n.in && n.t === 'Solo 2' && n.st === 'final' && n.copies === 3, 'Solo kept its id (renamed and status changed in place, no new copy)', n);
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
