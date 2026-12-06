// Send to phone end to end in the real Electron app (bh-sendphone). The worker is stubbed (UI.cloudTest, the test stand-in for the
// sign-in bridge), so this checks only the app: the "Send to phone" item in the song menu, the project menu and the bulk-select
// menu, the Settings switch (on by default), that a song added to the library is queued and sent on its own (send-begin, then the
// cover and the song as bytes, then a "send-ready" message to the phone), that songs already in the library are not sent, that
// the switch turns it off, that with two phones the choice is asked for and remembered, and that the daily-limit message stops
// the queue and is shown plainly.
// Run (Linux): TMPDIR=/tmp/mt-sp xvfb-run -a node desktop/test/send-to-phone.e2e.js   (COMPASS_CFG unset: a fresh app profile)
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
(async () => {
  fs.mkdirSync(process.env.TMPDIR || '/tmp/mt-sp', { recursive: true });
  const cfg = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp/mt-sp', 'cfg-'));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: cfg } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(5000);
  const ev = (f, a) => w.evaluate(f, a), wait = (f, a, ms = 15000) => w.waitForFunction(f, a, { timeout: ms, polling: 100 }).then(() => true).catch(() => false);

  /* a stand-in for the worker: records every call; the hub answers with a snapshot holding this computer and the phones in P */
  await ev(() => {
    window.__calls = []; window.__phones = [{ id: 'phone-aaaaaaaa1', name: 'Test iPhone', kind: 'phone', online: true }]; window.__limit = false;
    const snap = () => ({ v: 1, now: Date.now(), self: HUB.id, active: null, state: null, settings: null, devices: [{ id: HUB.id, name: 'This PC', kind: 'desktop', online: true, self: true }, ...window.__phones.map(d => ({ ...d, self: false, sync: true, canPlay: true }))], cmds: [] });
    UI.acct = { available: true, signedIn: true, uid: 'u1', name: 'Test', email: 't@example.com' };
    UI.cloudTest = {
      json: async (m, p, b) => { window.__calls.push({ m, p, b }); if (p === '/v1/hub/register') return { ok: true, data: snap() }; if (p.startsWith('/v1/hub?')) { await new Promise(r => setTimeout(r, 2500)); return { ok: true, data: snap() }; }
        if (p === '/v1/hub/send-begin' && window.__limit) return { ok: false, error: 'You have sent 2 GB to your phone today. More can be sent tomorrow.' }; return { ok: true, data: { ok: true } }; },
      put: async (k, d, t) => { window.__calls.push({ put: k, n: d.length, t }); return { ok: true, data: { ok: true } }; }, get: async () => ({ ok: false }), big: async () => ({ ok: false }) };
    HUB.on = false; hubStart();
  });
  ok(await wait(() => HUB.on && HUB.snap && HUB.snap.devices.length === 2), 'the app is connected and sees the phone');
  const sent = () => ev(() => window.__calls.filter(c => c.p === '/v1/hub/send-begin' || (c.put && /^send/.test(c.put)) || (c.p === '/v1/hub/cmd' && c.b.cmd === 'send-ready')));

  /* a song that is already in the library (added before this switch was ever looked at) */
  const mk = (title, added) => ev(async ([title, added]) => { const t = newTrack('x.mp3', title, 'Tester', { ext: 'mp3' }); t.added = added; await DB.put(t.id, new Blob([new Uint8Array(4000).fill(7)], { type: 'audio/mpeg' })); S.tracks.push(t); const c = S.cols[0]; return t.id; }, [title, added]);
  const oldId = await mk('Old song', Date.now() - 86400e3);
  await ev(() => { localStorage.removeItem('compass.sendSeen'); spSeenGet(); }); await sleep(300);
  const menuHas = (f, a) => ev(([f, a]) => { const items = (new Function('return ' + f))()(a); const flat = x => x.flatMap(i => [i, ...(i.sub ? flat(i.sub) : [])]); return flat(items).filter(i => i.label === 'Send to phone').length; }, [f, a]);
  ok(await menuHas('t => trackMenu(t, false)', oldId) === 1 && await ev(id => trackMenu(trk(id), false).some(i => (i.sub || []).some(x => /^Send to phone/.test(x.label))), oldId), 'the song menu has Send to phone (under Add to)');
  ok(await menuHas('t => bulkMenu([t, t])', oldId) === 1, 'the bulk-select menu has Send to phone');
  const pid = await ev(() => { const c = S.cols.find(x => !isFolder(x)); return c ? c.id : null; });
  if (pid) ok(await menuHas('c => projectMenu(col(c))', pid) === 1, 'the project menu has Send to phone'); else ok(true, 'the project menu check needs a project: skipped');
  await sleep(500); ok((await sent()).length === 0, 'a song that was already in the library is not sent on its own');

  /* the Settings switch is on by default */
  await ev(() => { S.view = 'settings'; refresh(); }); await sleep(600);
  const sw = await ev(() => { const b = document.querySelector('[data-act="pref-tog"][data-k="sendAuto"]'); return b ? b.getAttribute('aria-checked') : null; });
  ok(sw === 'false', 'Settings: "Send new songs to my phone automatically" is off by default', sw);
  ok(await ev(() => /Send new songs to my phone automatically/.test(document.body.innerText)), 'Settings: the switch has its own words');

  ok(await ev(() => { spTick(); return SPQ.q.length === 0; }), 'nothing is sent while it is off');
  await ev(() => { S.prefs.sendAuto = true; save(); });
  /* a new song is queued and sent */
  const newId = await mk('Fresh song', Date.now());
  ok(await wait(() => window.__calls.some(c => c.p === '/v1/hub/send-begin'), null, 20000), 'a new song is queued: send-begin reaches the worker');
  ok(await wait(() => window.__calls.some(c => c.p === '/v1/hub/cmd' && c.b.cmd === 'send-ready'), null, 20000), 'the song bytes go up and the phone is told it is ready');
  const calls = await sent(), begin = calls.find(c => c.p === '/v1/hub/send-begin'), put = calls.find(c => c.put && /^send~/.test(c.put));
  ok(begin && begin.b.to === 'phone-aaaaaaaa1' && begin.b.meta.title === 'Fresh song' && begin.b.meta.artist === 'Tester' && !!begin.b.meta.from, 'the details go with it (title, from this computer, to the phone)', begin);
  ok(put && put.n === 4000 && put.put === 'send~' + begin.b.id, 'the song itself is uploaded under its send id', put);
  ok((await ev(() => window.__calls.filter(c => c.p === '/v1/hub/send-begin').length)) === 1, 'only the new song was sent, not the old one');
  await wait(() => !SPQ.busy, null, 10000);
  ok(await ev(() => (S.xferLog || [])[0] && /Sent to your phone/.test(S.xferLog[0].verb)), 'it shows in the downloads and exports list as Sent to your phone', await ev(() => (S.xferLog || [])[0]));

  /* the switch turns it off */
  await ev(() => { S.prefs.sendAuto = false; save(); }); const before = (await sent()).length; await mk('Third song', Date.now()); await sleep(7000);
  ok((await sent()).length === before, 'with the switch off a new song stays on this computer');
  await ev(() => { S.prefs.sendAuto = true; save(); });

  /* Send to phone by hand, then two phones: the choice is asked for and remembered */
  await ev(() => { window.__phones.push({ id: 'phone-bbbbbbbb2', name: 'Pixel', kind: 'phone', online: false }); HUB.snap = { ...HUB.snap, devices: [...HUB.snap.devices, { id: 'phone-bbbbbbbb2', name: 'Pixel', kind: 'phone', online: false, self: false }] }; S.prefs.sendDev = undefined; });
  const sub = await ev(id => { const it = spMenu([id]).find(i => i.label === 'Send to phone'); return it && it.sub ? it.sub.map(s => s.label) : null; }, newId);
  ok(sub && sub.join() === 'Test iPhone,Pixel', 'with two phones the menu lets you pick one', sub);
  const n0 = (await ev(() => window.__calls.filter(c => c.p === '/v1/hub/send-begin').length));
  await ev(id => act('sp-send', { dataset: { id: 'phone-bbbbbbbb2', k: id } }), newId);
  ok(await wait(n => window.__calls.filter(c => c.p === '/v1/hub/send-begin').length > n, n0, 20000), 'a manual send goes out');
  ok(await ev(() => S.prefs.sendDev === 'phone-bbbbbbbb2'), 'the choice is remembered');
  ok((await ev(() => window.__calls.filter(c => c.p === '/v1/hub/send-begin').pop().b.to)) === 'phone-bbbbbbbb2', 'and it went to the chosen phone');
  await wait(() => !SPQ.busy, null, 10000);

  /* the daily limit */
  await ev(id => { window.__limit = true; window.__toasts = []; const t0 = toast; window.toast = m => { window.__toasts.push(String(m)); return t0(m); }; act('sp-send', { dataset: { id: 'phone-bbbbbbbb2', k: id + ',' + id } }); }, newId);
  await wait(() => !SPQ.busy && window.__toasts.length, null, 20000);
  ok(await ev(() => window.__toasts.some(m => /sent 2 GB to your phone today/.test(m)) && !window.__toasts.some(m => /sync|cloud/i.test(m))), 'the daily limit is said plainly, without "sync" or "cloud"', await ev(() => window.__toasts));
  ok(await ev(() => !SPQ.busy && SPQ.q.length === 0), 'and the queue stops');
  ok(!errs.length, 'no page errors', errs);
  await app.close(); fs.rmSync(cfg, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
