const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-ideas-')), SHOTS = process.env.SHOTS || '';
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder (it holds "Tamed Player")'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
// The ideas batch end to end in the real Electron app and in the web and phone page (docs/plan-ideas-sean.md): genre chats, official artist communities, Regional and Global,
// "followed by people you follow" in For you, CMP Veterans (badge, playlist, song picker), seasonal themes. A local Miniflare worker.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/stream-ideas.e2e.js     Env: COMPASS_CFG, SHOTS (screenshots, light and dark), ELECTRON, PLAYWRIGHT.
(async () => {
  const { privateKey } = await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await globalThis.crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1',
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('features', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ stream: true, at: Date.now() })).run(); /* The Stream is behind the admin Features switch (off for the launch since 2026-12-01); this suite checks it switched on */
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body !== undefined ? JSON.stringify(body) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com', dave: 'ud:dave@example.com', admin: 'a1:admin@example.com' };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor'], ['cara', U.cara, 'Cara Lin'], ['dave', U.dave, 'Dave Reyes']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  await call(U.admin, '/v1/me/handle', { body: { handle: 'boss' } });
  await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Bob Okafor' WHERE handle = 'bob'").run();
  await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Dave Reyes' WHERE handle = 'dave'").run();
  await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Alice Moreno' WHERE handle = 'alice'").run();
  const now = Date.now(), song = t => JSON.stringify({ key: 'pub/songs/ub/' + t.replace(/\W/g, '') + '.mp3', type: 'audio/mpeg', title: t, duration: 200, size: 1000 });
  const post = (id, uid, text, ago, sg) => db.prepare('INSERT INTO posts (id, uid, text, created, song) VALUES (?, ?, ?, ?, ?)').bind(id, uid, text, now - ago * 1000, sg || null).run();
  const follow = (a, b) => db.prepare("INSERT OR REPLACE INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, now).run();
  await follow('ua', 'ub'); await follow('ub', 'ud'); await follow('uc', 'ud');
  await post('FYdave000000001x', 'ud', 'Dave here: a new demo this week.', 300, song('Dave Demo')); await post('FYbob0000000001x', 'ub', 'Bob mixing all weekend.', 200); await post('RGcara000000001x', 'uc', 'Cara in California today.', 100); await post('RGbob0000000001x', 'ub', 'Bob song from California', 400, song('Golden State'));
  for (const [u, c, s] of [['cara', 'US', 'CA'], ['bob', 'US', 'CA'], ['dave', 'FR', null]]) await call(U[u], '/v1/me/region', { body: { country: c, state: s } });
  await call(U.admin, '/v1/admin/profile/verified', { body: { handle: 'bob', verified: true } }); await sleep(20); await call(U.admin, '/v1/admin/profile/verified', { body: { handle: 'dave', verified: true } });
  await call(U.bob, '/v1/me/veteran/song', { body: { post: 'RGbob0000000001x' } }); await call(U.dave, '/v1/me/veteran/song', { body: { post: 'FYdave000000001x' } });
  const DC = await call(U.dave, '/v1/communities', { body: { name: 'Dave Fans', about: 'Fans of Dave.' } }); await call(U.dave, '/v1/communities/dave-fans', { method: 'PUT', body: { official: true } });
  await call(U.alice, '/v1/communities', { body: { name: 'Alice Lab', about: 'Where Alice tests ideas.' } });
  await call(U.cara, '/v1/stream/global', { body: { text: 'Hello from California' } }); await call(U.bob, '/v1/stream/global', { body: { text: 'Anyone here mixing at night?' } });
  ok('server: seeded (Veterans, official community, regions, the room)', DC.s === 200 && (await call(null, '/v1/veterans')).j.total === 2);

  const apps = [];
  async function open(who, cfgName) {
    const CFG = path.join(TMP, cfgName); fs.rmSync(CFG, { recursive: true, force: true }); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => { UI.socApi = base; await featuresLoad();
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, status: r.status, data: j } : { ok: false, status: r.status, error: j.error || ('HTTP ' + r.status), data: j }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip(); window.open = u => { window.__opened = u; return null; }; }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o; }
  const go = (o, v) => o.w.evaluate(v => act('nav', { dataset: { view: v } }), v);
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 250 }); return true; } catch (e) { return false; } };
  const shots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.w.evaluate(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await o.w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const tab = (o, k) => o.w.click(`#stm-tabs [data-k="${k}"]`);
  const ftab = (o, k) => o.w.click(`#soc-fb .sf-tabs [data-k="${k}"]`);

  if (!process.env.SKIPDESK) { // SKIPDESK=1: only the web and phone pages
  const A = await open('alice', 'cfg-a');
  await go(A, 'social');
  /* ---------- For you: followed by people you follow ---------- */
  ok('feed tabs: For you, Following, Regional, Global, Compass Picks', await until(A, () => [...document.querySelectorAll('#soc-fb .sf-tabs button')].map(b => b.textContent).join() === 'For you,Following,Regional,Global,Compass Picks'));
  ok('For you: Dave\'s post comes in through Bob, and says so', await until(A, () => { const c = [...document.querySelectorAll('#soc-fb .po-circle')].find(n => /Followed by/.test(n.textContent) && /Bob Okafor/.test(n.textContent)); return !!c && !!c.closest('.po') && /Dave Reyes/.test(c.closest('.po').textContent); }));
  ok('For you: the label is not shown on posts of people alice follows', await A.w.evaluate(() => { const p = [...document.querySelectorAll('#soc-fb .po')].find(n => /Bob mixing all weekend/.test(n.textContent)); return !!p && !p.querySelector('.po-circle'); }));
  ok('Veteran badge: next to Dave\'s name in the feed (a silver seal, with its place)', await A.w.evaluate(() => { const p = [...document.querySelectorAll('#soc-fb .po')].find(n => /Dave here/.test(n.textContent)); const b = p && p.querySelector('.pb-vet'); return !!b && /CMP Veteran No\. 2/.test(b.title) && b.getAttribute('aria-label') === 'CMP Veteran' && !!b.querySelector('svg'); }));
  await shots(A, 'ideas-foryou-circle');
  /* ---------- Regional ---------- */
  await ftab(A, 'region');
  ok('Regional: no region yet, so it asks for one (country, then state where there is a list)', await until(A, () => !!document.querySelector('#soc-fb .rg-empty #rg-c') && /Choose your region/.test(document.querySelector('#soc-fb').textContent) && document.querySelector('#rg-c').options.length > 200));
  await shots(A, 'ideas-regional-pick');
  await A.w.selectOption('#rg-c', 'US');
  ok('Regional: picking the United States shows the state list', await A.w.evaluate(() => { const s = document.querySelector('#rg-s'); return !!s && !s.hidden && s.options.length === 52; }));
  await A.w.selectOption('#rg-s', 'CA'); await A.w.click('#soc-fb [data-act="stm-rg-save"]');
  ok('Regional: saved; the header names the region and posts from people in California show', await until(A, () => /Near you:\s*California, United States/.test(document.querySelector('#soc-fb .rg-bar') ? document.querySelector('#soc-fb .rg-bar').textContent : '') && /Cara in California today/.test(document.querySelector('#soc-fb').textContent) && /Bob song from California/.test(document.querySelector('#soc-fb').textContent)));
  ok('Regional: nobody from France, nothing of her own', await A.w.evaluate(() => !/Dave here/.test(document.querySelector('#soc-fb .po-list').textContent)));
  await shots(A, 'ideas-regional');
  await A.w.click('#soc-fb [data-act="stm-rg-change"]');
  ok('Regional: Change region opens the picker with the current choice', await until(A, () => !!document.querySelector('#soc-fb .rg-pop #rg-c') && document.querySelector('#rg-c').value === 'US' && document.querySelector('#rg-s').value === 'CA'));
  /* ---------- Global ---------- */
  await ftab(A, 'global');
  ok('Global: the room shows the messages already there, with a name and a time', await until(A, () => /Hello from California/.test(document.querySelector('#gl-list') ? document.querySelector('#gl-list').textContent : '') && document.querySelectorAll('#gl-list .gl-m').length === 2 && !!document.querySelector('#gl-list .gl-m .po-name')));
  ok('Global: a Veteran carries the seal in the room', await A.w.evaluate(() => !!document.querySelector('#gl-list .gl-m .pb-vet')));
  await A.w.fill('#gl-in', 'Hello everyone, Alice here'); await A.w.click('#soc-fb [data-act="stm-gl-send"]');
  ok('Global: Alice\'s message appears at the bottom, marked as hers, and the box is empty', await until(A, () => { const m = [...document.querySelectorAll('#gl-list .gl-m')]; return m.length === 3 && /Alice here/.test(m[2].textContent) && m[2].classList.contains('mine') && document.querySelector('#gl-in').value === ''; }));
  await A.w.fill('#gl-in', 'second one too fast'); await A.w.press('#gl-in', 'Enter');
  ok('Global: slow mode says to wait (formal text, no error page)', await until(A, () => /Slow mode is on\. You can write again in \d+ seconds?\./.test(document.querySelector('#gl-note').textContent)));
  await shots(A, 'ideas-global');
  ok('Global: a message from someone else shows up by itself (it polls)', await (async () => { await call(U.cara, '/v1/stream/global', { body: { text: 'Late message from Cara' } }); return until(A, () => /Late message from Cara/.test(document.querySelector('#gl-list').textContent), null, 30000); })());
  await call(U.admin, '/v1/admin/stream/global/messages/' + (await db.prepare("SELECT id FROM global_msgs WHERE text = 'Late message from Cara'").first()).id, { body: {} });
  ok('Global: a message an admin took down disappears from the room', await until(A, () => !/Late message from Cara/.test(document.querySelector('#gl-list').textContent), null, 30000));
  await A.w.hover('#gl-list .gl-m.mine'); await A.w.click('#gl-list .gl-m.mine .gl-x');
  ok('Global: Alice deletes her own message', await until(A, () => !/Alice here/.test(document.querySelector('#gl-list').textContent)));
  await call(U.admin, '/v1/admin/stream/global/mute', { body: { handle: 'alice', kind: 'mute', minutes: 30 } });
  ok('Global: when muted, the box is closed and says so', await until(A, () => document.querySelector('#gl-in').disabled && /muted in the Global room/.test(document.querySelector('#gl-note').textContent), null, 15000));
  await call(U.admin, '/v1/admin/stream/global/unmute', { body: { handle: 'alice' } });
  ok('Global: lifted, the box is open again', await until(A, () => !document.querySelector('#gl-in').disabled, null, 15000));
  await call(U.admin, '/v1/admin/stream/global/settings', { body: { on: false } });
  ok('Global: closed by an admin, it says so', await until(A, () => /closed right now/.test(document.querySelector('#gl-note').textContent) && document.querySelector('#gl-in').disabled, null, 15000));
  await call(U.admin, '/v1/admin/stream/global/settings', { body: { on: true, slow: 0 } });
  await ftab(A, 'foryou');
  ok('leaving Global stops it polling', await A.w.evaluate(async () => { await new Promise(r => setTimeout(r, 6500)); return !UI.stm.gl.timer; }));
  /* ---------- Communities: genre chats, official ---------- */
  await tab(A, 'comm');
  ok('Communities: the chips are Discover, Genre chats, Joined, Official', await until(A, () => [...document.querySelectorAll('#soc-fb .stm-chips button')].map(b => b.textContent).join() === 'Discover,Genre chats,Joined,Official'));
  await A.w.click('#soc-fb [data-act="stm-ctab"][data-k="genres"]');
  ok('Genre chats: one per genre, all Official, none with a person\'s name or seal', await until(A, () => document.querySelectorAll('#soc-fb .stm-cc').length === 13 && [...document.querySelectorAll('#soc-fb .stm-cc')].every(c => /Official/.test(c.textContent) && !c.querySelector('.po-seal')) && /Hip-Hop\/Rap/.test(document.querySelector('#soc-fb').textContent)));
  await shots(A, 'ideas-genre-chats');
  await A.w.evaluate(() => document.querySelector('#soc-fb .stm-cc[data-k="genre-jazz"] .btn').click());
  ok('Genre chats: Alice owns a community and still joins Jazz (a chat is not her collective)', await until(A, async () => { const r = await srvJson('GET', '/v1/communities/genre-jazz'); return r.ok && r.data.role === 'member'; }));
  await A.w.evaluate(() => document.querySelector('#soc-fb .stm-cc[data-k="genre-jazz"]').click());
  ok('Genre chat: the page says it is a genre chat by Compass Music Player, with a Leave button and a box to post', await until(A, () => /Genre chat by Compass Music Player/.test(document.querySelector('#soc-fb').textContent) && !!document.querySelector('#soc-fb [data-act="stm-cleave"]') && !!document.querySelector('#stm-cpt')));
  await A.w.fill('#stm-cpt', 'Any Rhodes players here?'); await A.w.click('#soc-fb [data-act="stm-cpost"]');
  ok('Genre chat: posting works and the post shows', await until(A, () => /Any Rhodes players here/.test(document.querySelector('#soc-fb').textContent)));
  await shots(A, 'ideas-genre-chat-open');
  ok('Genre chat: her badge is still her own community, not Jazz', await (async () => { const r = await call(U.alice, '/v1/me/community'); return r.j.community.slug === 'alice-lab'; })());
  /* official, set by the artist */
  await A.w.evaluate(() => { stmCommOpenTab('alice-lab'); });
  ok('Official: the artist opens her community and edits it', await until(A, () => !!document.querySelector('#soc-fb [data-act="stm-cedit"]')));
  await A.w.click('#soc-fb [data-act="stm-cedit"]');
  ok('Official: the edit window has the checkbox for artist owners', await until(A, () => !!document.querySelector('.ced #ced-o') && !document.querySelector('.ced #ced-o').checked));
  await A.w.check('.ced #ced-o'); await shots(A, 'ideas-official-edit'); await A.w.click('[data-act="stm-cesave"]');
  ok('Official: saved; the community is Official with her seal and the profile links to it', await until(A, async () => { const r = await srvJson('GET', '/v1/u/alice'); return r.ok && r.data.profile.official_community && r.data.profile.official_community.slug === 'alice-lab'; }) && await until(A, () => /Official/.test(document.querySelector('#soc-fb .stm-ctop').textContent)));
  await shots(A, 'ideas-official-detail');
  await A.w.evaluate(() => { openProfile('dave'); });
  ok('Profile: Dave\'s profile has a link to his official community, the Veteran seal and the verified seal', await until(A, () => { const b = document.querySelector('#modal [data-act="stm-ocopen"]'); return !!b && /Official community/.test(b.textContent) && !!document.querySelector('#modal .pfx-nm .pb-vet') && !!document.querySelector('#modal .pfx-nm .pb-verified'); }));
  await shots(A, 'ideas-profile-link');
  await A.w.click('#modal [data-act="stm-ocopen"]');
  ok('Profile: the link opens Dave\'s community', await until(A, () => /Dave Fans/.test(document.querySelector('#soc-fb .stm-ctop') ? document.querySelector('#soc-fb .stm-ctop').textContent : '') && /Official/.test(document.querySelector('#soc-fb .stm-ctop').textContent)));
  /* ---------- Stream tab: the CMP Veterans playlist ---------- */
  await tab(A, 'stream');
  ok('Stream: a CMP Veterans row sits with the others', await until(A, () => [...document.querySelectorAll('#soc-fb .stm-chips button')].some(b => b.textContent === 'CMP Veterans')));
  await A.w.click('#soc-fb [data-act="stm-row"][data-k="veterans"]');
  ok('Stream: the official playlist lists the Veterans\' songs, in order, each with the badge', await until(A, () => { const ps = [...document.querySelectorAll('#soc-fb .po-list .po')]; return ps.length === 2 && /Golden State/.test(ps[0].textContent) && /Dave Demo/.test(ps[1].textContent) && ps.every(p => !!p.querySelector('.pb-vet')) && /first 100 artists/.test(document.querySelector('#soc-fb .stm-vnote').textContent); }));
  ok('Stream: Play all is there', await A.w.evaluate(() => !!document.querySelector('#soc-fb [data-act="stm-playall"]')));
  await shots(A, 'ideas-veterans-playlist');
  /* ---------- Settings: region and Veteran song (Dave) ---------- */
  await go(A, 'settings');
  ok('Settings: The Stream card has the region (saved: California) and no Veteran row for Alice', await until(A, () => { const c = document.querySelector('#stmcard'); return !!c && /Region/.test(c.textContent) && /California, United States/.test(c.textContent) && !/CMP Veteran song/.test(c.textContent) && document.querySelector('#stmcard #rg-c').value === 'US'; }));
  await A.w.selectOption('#stmcard #rg-c', 'FR'); ok('Settings: France has no state list', await A.w.evaluate(() => document.querySelector('#rg-s').hidden));
  await A.w.click('#stmcard [data-act="stm-rg-save"]');
  ok('Settings: saved France', await until(A, async () => { const r = await srvJson('GET', '/v1/me/region'); return r.ok && r.data.region.country === 'FR' && r.data.region.state === null; }));
  await A.w.evaluate(() => { const c = document.querySelector('#stmcard'); if (c) c.scrollIntoView({ block: 'center' }); }); await shots(A, 'ideas-settings-region');
  await A.w.click('#stmcard [data-act="stm-rg-clear"]');
  ok('Settings: cleared', await until(A, async () => { const r = await srvJson('GET', '/v1/me/region'); return r.ok && r.data.region === null; }));
  /* ---------- seasonal themes ---------- */
  await A.w.evaluate(() => { UI.seasonNow = Date.UTC(2026, 11, 15); openModal('themes'); });
  const names = () => A.w.evaluate(() => [...document.querySelectorAll('.th-grid:not(.th-mine) .th-card b')].map(b => b.textContent).join());
  ok('Themes in December: Winter is offered, the other seasons are not', await until(A, () => { const n = [...document.querySelectorAll('.th-grid:not(.th-mine) .th-card b')].map(b => b.textContent); return n.includes('Winter') && !n.includes('Summer') && !n.includes('Halloween') && !n.includes('Spring'); }));
  await A.w.evaluate(() => { document.querySelectorAll('#modal, #modal *').forEach(e => { if (e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible') e.scrollTop = e.scrollHeight; }); });
  await shots(A, 'ideas-themes-winter');
  await A.w.click('.th-card:has(b:text-is("Winter")) [data-act="pref-skin"]');
  ok('Winter is applied: its own colours (an icy accent) in dark and a pale light mode', await A.w.evaluate(() => { const r = document.documentElement, t = r.getAttribute('data-tone'); r.setAttribute('data-theme', 'dark'); applySkin(); const dark = getComputedStyle(r).getPropertyValue('--accent').trim().toLowerCase(); r.setAttribute('data-theme', 'light'); applySkin(); const light = getComputedStyle(r).getPropertyValue('--accent').trim().toLowerCase(); r.removeAttribute('data-theme'); S.prefs.theme && applyPrefs(); return r.getAttribute('data-look') === 'winter' && dark === '#8fd3ff' && light === '#1b6aa5'; }));
  ok('Winter is saved with the choice (it stays yours)', await A.w.evaluate(() => (S.prefs.keptSeasons || []).includes('winter') && S.prefs.skin === 'winter'));
  await shots(A, 'ideas-winter-applied');
  await A.w.evaluate(() => { UI.seasonNow = Date.UTC(2027, 6, 4); closeModal(); applySkin(); openModal('themes'); });
  ok('Themes in July: Summer is offered, Winter stays because it was saved, Halloween is not', await until(A, () => { const n = [...document.querySelectorAll('.th-grid:not(.th-mine) .th-card b')].map(b => b.textContent); return n.includes('Summer') && n.includes('Winter') && !n.includes('Halloween') && !n.includes('Spring'); }));
  ok('Winter stays in the list as one of hers and the app still wears it', await A.w.evaluate(() => { const c = [...document.querySelectorAll('.th-grid:not(.th-mine) .th-card')].find(x => x.querySelector('b').textContent === 'Winter'); return !!c && !c.classList.contains('locked') && c.classList.contains('on') && document.documentElement.getAttribute('data-look') === 'winter'; }));
  await A.w.evaluate(() => { S.prefs.skin = 'halloween'; save(); applySkin(); });
  ok('A seasonal style that was never saved falls back to Crystal when its season ends', await A.w.evaluate(() => curSkin() === 'crystal' && document.documentElement.getAttribute('data-look') !== 'halloween'));
  await A.w.evaluate(() => { UI.seasonNow = Date.UTC(2026, 9, 31); S.prefs.skin = 'crystal'; save(); applySkin(); closeModal(); openModal('themes'); });
  ok('Themes at Halloween: Halloween is offered', await until(A, () => [...document.querySelectorAll('.th-grid:not(.th-mine) .th-card b')].some(b => b.textContent === 'Halloween')));
  await A.w.click('.th-card:has(b:text-is("Halloween")) [data-act="pref-skin"]'); await sleep(400); await shots(A, 'ideas-halloween-applied');
  await A.w.evaluate(() => { closeModal(); S.prefs.skin = 'crystal'; S.prefs.keptSeasons = []; save(); applySkin(); delete UI.seasonNow; });
  ok('the app has no page errors so far', A.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|status of 40[34]/.test(x)).length === 0, A.errs);

  /* ---------- Dave: his Veteran song picker in Settings ---------- */
  const D = await open('dave', 'cfg-d'); await go(D, 'settings');
  ok('Dave (Veteran No. 2): Settings has the song picker with his song chosen', await until(D, () => { const s = document.querySelector('#stmcard #vet-song'); return !!s && s.value === 'FYdave000000001x' && /No\. 2 · Dave Demo/.test(document.querySelector('#stmcard').textContent); }));
  await D.w.evaluate(() => { const c = document.querySelector('#stmcard'); if (c) c.scrollIntoView({ block: 'center' }); }); await shots(D, 'ideas-settings-veteran');
  await D.w.selectOption('#vet-song', ''); await D.w.click('#stmcard [data-act="stm-vet-save"]');
  ok('Dave: clearing the song takes him off the playlist', await until(D, async () => { const r = await srvJson('GET', '/v1/veterans/playlist'); return r.ok && r.data.posts.length === 1 && r.data.posts[0].id === 'RGbob0000000001x'; }));
  await call(U.admin, '/v1/admin/veterans/ud', { body: { post: 'FYdave000000001x' } });
  await D.w.evaluate(() => { UI.vet = { loaded: false, v: null, busy: false }; }); await go(D, 'library'); await go(D, 'settings');
  ok('Dave: when an admin picks his song the picker is locked and says so', await until(D, () => { const s = document.querySelector('#stmcard #vet-song'); return !!s && s.disabled && /Chosen by Compass Music Player: Dave Demo/.test(document.querySelector('#stmcard').textContent); }));

  }
  /* ---------- web and phone ---------- */
  const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const browser = await chromium.launch();
  const fb = who => { const [uid, email] = U[who].split(':'); return 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: ' + JSON.stringify(uid) + ', displayName: ' + JSON.stringify(who) + ', email: ' + JSON.stringify(email) + ', photoURL: "", getIdToken: async () => ' + JSON.stringify('dev:' + uid + ':' + email) + ' }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };'; };
  const webs = [];
  const wopen = async (who, kind, url) => { const ctx = await browser.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: 'dark' } : { viewport: { width: 1400, height: 880 }, colorScheme: 'dark' }); const [uid] = U[who].split(':');
    await ctx.addInitScript(uid => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + uid, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(who) : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('response', r => { if (r.status() >= 500) errs.push(r.status() + ': ' + r.url().slice(-80)); });
    await p.goto(base + url); await p.waitForFunction(() => typeof stmRender === 'function'); const o = { p, ctx, errs, who, kind }; webs.push(o); return o; };
  const wuntil = async (o, fn, arg, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await o.p.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(250); } };
  const wshots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.p.emulateMedia({ colorScheme: t }); await o.p.evaluate(t => { document.documentElement.dataset.tone = t; }, t); await sleep(500); await o.p.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const wc = (o, sel) => o.p.evaluate(s => document.querySelector(s).click(), sel);
  await call(U.admin, '/v1/admin/stream/global/mute', { body: { handle: 'alice', kind: 'mute', minutes: 1 } }); await call(U.admin, '/v1/admin/stream/global/unmute', { body: { handle: 'alice' } });
  await call(U.alice, '/v1/me/region', { body: { country: null } });
  await call(U.admin, '/v1/admin/stream/global/settings', { body: { on: true, slow: 0 } });
  for (const kind of ['phone', 'web']) {
    const P = await wopen('alice', kind, '/app#/stream'), k = kind + ': ';
    ok(k + 'Feed chips: For you, Following, Regional, Global, Compass Picks', await wuntil(P, () => [...document.querySelectorAll('.stm .stm-chip')].map(b => b.textContent).join() === 'For you,Following,Regional,Global,Compass Picks'));
    ok(k + 'For you: Dave\'s post says "Followed by Bob Okafor", with the Veteran seal', await wuntil(P, () => { const c = [...document.querySelectorAll('.mp-ctx')].find(n => /Followed by/.test(n.textContent) && /Bob Okafor/.test(n.textContent)); const a = c && c.closest('article'); return !!a && /Dave Reyes/.test(a.textContent) && !!a.querySelector('.wb-vet'); }));
    await wshots(P, 'ideas-' + kind + '-foryou');
    await wc(P, '.stm-chip[data-k="region"]');
    ok(k + 'Regional: asks for a region (no region saved)', await wuntil(P, () => !!document.querySelector('.stm #rg-c') && /Choose your region/.test(document.querySelector('.stm').textContent)));
    await P.p.selectOption('#rg-c', 'US'); await P.p.selectOption('#rg-s', 'CA'); await wc(P, '[data-stm="rgsave"]');
    ok(k + 'Regional: saved; posts from California people show', await wuntil(P, () => /Near you:\s*California, United States/.test(document.querySelector('.rg-bar') ? document.querySelector('.rg-bar').textContent : '') && /Cara in California today/.test(document.querySelector('.stm').textContent)));
    await wshots(P, 'ideas-' + kind + '-regional');
    await wc(P, '.stm-chip[data-k="global"]');
    ok(k + 'Global: the room and its messages', await wuntil(P, () => document.querySelectorAll('#gl-list .gl-m').length >= 2 && /Anyone here mixing at night/.test(document.querySelector('#gl-list').textContent)));
    await P.p.fill('#gl-in', 'Hello from the ' + kind + ' page'); await wc(P, '[data-stm="glsend"]');
    ok(k + 'Global: sent; it shows as hers', await wuntil(P, () => { const m = [...document.querySelectorAll('#gl-list .gl-m.mine')]; return m.length === 1 && new RegExp('Hello from the ').test(m[0].textContent); }));
    await wshots(P, 'ideas-' + kind + '-global');
    await P.p.fill('#gl-in', 'Hello from the ' + kind + ' page'); await P.p.press('#gl-in', 'Enter');
    ok(k + 'Global: saying the same thing twice is answered in words', await wuntil(P, () => /You just said that/.test(document.querySelector('#gl-note').textContent)));
    await call(U.alice, '/v1/stream/global/' + (await db.prepare("SELECT id FROM global_msgs WHERE text LIKE 'Hello from the %' ORDER BY created DESC LIMIT 1").first()).id, { method: 'DELETE' });
    await wc(P, '#stm-seg [data-k="comm"]'); await wuntil(P, () => !!document.querySelector('.stm .stm-chips'));
    ok(k + 'Communities: Discover, Genre chats, Joined, Official', await wuntil(P, () => [...document.querySelectorAll('.stm .stm-chips .stm-chip')].map(b => b.textContent).join() === 'Discover,Genre chats,Joined,Official'));
    await wc(P, '.stm-chip[data-k="genres"]');
    ok(k + 'Genre chats: 13, official, no person seal', await wuntil(P, () => document.querySelectorAll('.stm .stm-cc').length === 13 && [...document.querySelectorAll('.stm .stm-cc')].every(c => /Official/.test(c.textContent) && !c.querySelector('.wb'))));
    await wshots(P, 'ideas-' + kind + '-genres');
    await wc(P, '.stm .stm-cc[data-k="genre-pop"]');
    ok(k + 'Genre chat: opens, says it is by Compass Music Player, can be joined', await wuntil(P, () => /Genre chat by Compass Music Player/.test(document.querySelector('.stm').textContent) && !!document.querySelector('.stm [data-stm="cjoin"]')));
    await wc(P, '.stm [data-stm="cjoin"]');
    ok(k + 'Genre chat: joined while she owns Alice Lab (no "leave first" question)', await wuntil(P, () => !!document.querySelector('.stm [data-stm="cleave"]') && !!document.querySelector('#stm-cpt')));
    await wshots(P, 'ideas-' + kind + '-genre-open');
    await wc(P, '#stm-seg [data-k="stream"]'); await wuntil(P, () => !!document.querySelector('.stm .stm-chips'));
    await wc(P, '.stm-chip[data-k="veterans"]');
    ok(k + 'Veterans playlist: two songs in order, each with the seal, with its note', await wuntil(P, () => { const a = [...document.querySelectorAll('.stm article.pf-post')]; return a.length === 2 && /Golden State/.test(a[0].textContent) && a.every(x => !!x.querySelector('.wb-vet')) && /first 100 artists/.test(document.querySelector('.stm').textContent); }));
    await wshots(P, 'ideas-' + kind + '-veterans');
    /* a profile with an official community */
    await P.p.evaluate(() => { location.hash = '#/u/dave'; });
    ok(k + 'Profile: Dave has the Veteran seal and a link to his official community', await wuntil(P, () => !!document.querySelector('.pf [data-stm="ocopen"]') && /Official community/.test(document.querySelector('.pf').textContent) && !!document.querySelector('.pf-name .wb-vet')));
    await wshots(P, 'ideas-' + kind + '-profile');
    await wc(P, '.pf [data-stm="ocopen"]');
    ok(k + 'Profile: the link opens his community', await wuntil(P, () => /Dave Fans/.test(document.querySelector('.stm') ? document.querySelector('.stm').textContent : '')));
    /* seasonal themes: the availability rules and the look */
    ok(k + 'Seasons: Winter is on offer in December, not Summer; ' + (kind === 'phone' ? 'the page wears it' : 'a computer browser keeps the plain look'), await P.p.evaluate(isPhone => { window.__seasonNow = Date.UTC(2026, 11, 15); const ok1 = seasonOk('winter') && !seasonOk('summer') && !seasonOk('halloween') && seasonOk('crystal'); localStorage.setItem('skin', 'winter'); seasonKeep('winter'); applyTheme(); return ok1 && document.documentElement.dataset.skin === (isPhone ? 'winter' : 'classic'); }, kind === 'phone'));
    await wshots(P, 'ideas-' + kind + '-winter');
    ok(k + 'Seasons: in July the saved Winter stays, an unsaved Halloween falls back to ' + (kind === 'phone' ? 'Crystal' : 'the plain look'), await P.p.evaluate(isPhone => { window.__seasonNow = Date.UTC(2027, 6, 4); const keep = seasonOk('winter') && seasonOk('summer') && !seasonOk('spring'); localStorage.setItem('skin', 'halloween'); applyTheme(); const fall = document.documentElement.dataset.skin === (isPhone ? 'crystal' : 'classic'); localStorage.removeItem('skin'); localStorage.removeItem('keptSeasons'); delete window.__seasonNow; applyTheme(); return keep && fall; }, kind === 'phone'));
    ok(k + 'no page errors', P.errs.filter(x => !/ERR_|status of 40[34]|gstatic|favicon|\/v1\/(msg|me|hub)/.test(x)).length === 0, P.errs);
    await call(U.alice, '/v1/me/region', { body: { country: null } }); await call(U.alice, '/v1/communities/genre-pop/leave', { body: {} });
  }
  await browser.close();
  /* ---------- the admin panel has the controls ---------- */
  const pg = await call(U.admin, '/admin'); ok('admin: the Stream page has Global room, Regions, Genre chats, Seasonal themes and CMP Veterans', pg.s === 200 && ['st-glob', 'st-reg', 'st-gen', 'st-sea', 'st-vet'].every(k => pg.t.includes('id="sec-' + k + '"')));

  for (const o of apps) { const e = o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|status of 40[34]/.test(x)); ok(`no page errors (${o.who})`, e.length === 0, e); }
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} failed` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
