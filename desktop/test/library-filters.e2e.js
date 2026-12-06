// Library filters, artist profiles and the menu step of the setup (bh-libfilters), end to end in the real Electron app:
// All songs › Filter (Projects, Local albums, Verified music, Archived, Hide album songs) changes the list and every count and is
// remembered after a restart; Library › Artists takes the picture, name and header of a linked Compass artist profile (the server is
// stubbed in the page with UI.tokTest, the Store list with a routed /v1/store), looks each artist up at most once a day, opens the
// artist page and falls back to the letter picture offline; the setup's Your menu step hides pages from the sidebar, hidden pages
// still open from links, and Settings › Sidebar brings them back; a project card's date is never cut off.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/library-filters.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; the test replaces its library), SHOTS (screenshots folder, optional),
// ELECTRON, PLAYWRIGHT as in cd-creator.e2e.js.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), API = 'https://compass-tokens.compassmusicplayer.workers.dev';
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
const errs = [];
const STORE = { releases: [{ id: 'lfrel', title: 'Night Bus', artist: 'Luna Park', artist_user: 'lunapark_official', cover: null, free: true, price: 0, size: 0, created: Date.UTC(2026, 9, 1), songs: ['01 Night Bus.mp3'] }], front: {} };
async function open() {
  const app = await launch(), w = await app.firstWindow();
  w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.route(API + '/v1/store', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STORE) }));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000); return { app, w };
}
(async () => {
  let { app, w } = await open(); let ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(200); };
  try {
    /* ---------- a library made for the test: a project, a local album, a verified album, an archived project, a song in no project ---------- */
    await ev(() => { const T = (title, artist, status, i) => newTrack(null, title, artist, { ext: 'mp3', status, dur: 150 + i * 7, added: Date.now() - i * 6e4, file: false });
      const t = { p1: T('Proj One', 'sxteen ways', 'demo', 1), p2: T('Proj Two', 'Luna Park', 'final', 2), sh: T('Shared Song', 'sxteen ways', 'unmixed', 3), l1: T('Local One', 'Tom Ray', 'final', 4),
        v1: T('Verified One', 'Luna Park', 'demo', 5), v2: T('Verified Two', 'Luna Park', 'final', 6), a1: T('Archived One', 'Tom Ray', 'demo', 7), x: T('Loose One', 'Tom Ray', 'demo', 8) };
      const P = (name, ids, x) => ({ ...newProject(name), tracks: ids.map(k => t[k].id), ...x });
      S.tracks = Object.values(t); S.cols = [P('LF Project', ['p1', 'p2', 'sh'], { targetDate: '2026-10-24', artists: ['A Very Long Artist Name Here'] }), P('LF Local', ['l1', 'sh'], { mine: true }),
        P('LF Verified', ['v1', 'v2'], { mine: true, srvTok: { id: 'lftok', rel: 'lfrel', sealed: false } }), P('LF Old', ['a1'], { archived: true })];
      S.songDirs = []; S.songDir = null; S.filter = 'all'; S.q = ''; Reflect.deleteProperty(S.prefs, 'songSrc'); Reflect.deleteProperty(S.prefs, 'artLinks'); Reflect.deleteProperty(S, 'navVis'); Reflect.deleteProperty(S, 'navOrder');
      window.__T = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.id])); save(); S.view = 'library'; S.libTab = 'tracks'; refresh(); });
    await sleep(500);
    const seen = () => ev(() => { const by = { 'Proj One': 'p1', 'Proj Two': 'p2', 'Shared Song': 'sh', 'Local One': 'l1', 'Verified One': 'v1', 'Verified Two': 'v2', 'Archived One': 'a1', 'Loose One': 'x' }; /* by title: an album can keep its own copy of a song */
      return [...document.querySelectorAll('#list .row[data-id]')].map(r => by[(trk(r.dataset.id) || {}).title]).filter(Boolean).sort().join(','); });
    const counts = () => ev(() => { const n = s => { const e = document.querySelector(s); return e ? +e.textContent : null; };
      return { all: n('.sdir[data-k=""] em'), loose: n('.sdir[data-k="loose"] em'), st: n('.chip[data-k="all"] em'), demo: n('.chip[data-k="demo"] em'), final: n('.chip[data-k="final"] em'), unmixed: n('.chip[data-k="unmixed"] em'), head: document.querySelector('#main .head .faint').textContent }; });
    const tog = async k => { await w.locator(`.lf-pop [data-act="lf-tog"][data-k="${k}"]`).click(); await sleep(250); };
    const checked = () => ev(() => Object.fromEntries([...document.querySelectorAll('.lf-pop .lf-i')].map(b => [b.dataset.k, b.getAttribute('aria-checked') === 'true'])));

    console.log('All songs › Filter');
    let c = await counts();
    ok(await seen() === 'l1,p1,p2,sh,v1,v2,x', 'by default every song shows except archived ones', await seen());
    ok(c.all === 7 && c.st === 7 && c.loose === 1 && c.demo === 3 && c.final === 3 && c.unmixed === 1 && /^7 songs/.test(c.head), 'the counts agree', c);
    ok(await w.locator('.lf-btn').count() === 1 && !(await w.locator('.lf-pop').isVisible()), 'one Filter button, its menu shut');
    await w.locator('.lf-btn').click(); await sleep(400);
    ok(await w.locator('.lf-pop').isVisible(), 'Filter opens its menu');
    ok(JSON.stringify(await checked()) === JSON.stringify({ projects: true, local: true, verified: true, archived: false, noalb: false }), 'Projects, Local albums and Verified music ticked; Archived and Hide album songs not', await checked());
    await shot('lf-filter-menu');
    await tog('projects'); c = await counts();
    ok(await seen() === 'l1,sh,v1,v2,x', 'Projects off: project songs go; a song also on a shown album stays; songs in no project stay', await seen());
    ok(c.all === 5 && c.st === 5 && c.demo === 2 && c.final === 2 && c.unmixed === 1, 'and the counts follow', c);
    ok(await w.locator('.lf-pop').isVisible(), 'the menu stays open while you tick');
    await tog('projects'); await tog('local');
    ok(await seen() === 'p1,p2,sh,v1,v2,x', 'Local albums off: their songs go, the shared song stays (it is in a project too)', await seen());
    await tog('verified'); c = await counts();
    ok(await seen() === 'p1,p2,sh,x' && c.all === 4 && c.final === 1, 'Verified music off: the Store album songs go', [await seen(), c]);
    ok((await checked()).noalb === true, 'with both album kinds off, Hide album songs shows ticked');
    await tog('noalb');
    ok(await seen() === 'l1,p1,p2,sh,v1,v2,x' && (await checked()).local && (await checked()).verified, 'unticking Hide album songs brings both album kinds back', await seen());
    await tog('noalb');
    ok(await seen() === 'p1,p2,sh,x' && !(await checked()).local && !(await checked()).verified, 'Hide album songs unticks Local albums and Verified music', await seen());
    await tog('archived'); c = await counts();
    ok(await seen() === 'a1,p1,p2,sh,x' && c.all === 5 && c.demo === 3, 'Archived on: songs of archived projects show', [await seen(), c]);
    ok(await ev(() => document.querySelector('.lf-btn em') && document.querySelector('.lf-btn em').textContent) === '3', 'the Filter button counts the changed boxes');
    await w.keyboard.press('Escape'); await sleep(700);
    ok(!(await w.locator('.lf-pop').isVisible()) && await w.locator('.lf-pop.open').count() === 0, 'Esc shuts the menu');
    await w.locator('.lf-btn').click(); await sleep(300); await w.mouse.click(700, 120); await sleep(700);
    ok(!(await w.locator('.lf-pop').isVisible()) && await w.locator('.lf-pop.open').count() === 0, 'a click elsewhere shuts it');
    await ev(() => { act('filter', { dataset: { k: 'demo' } }); }); await sleep(200);
    ok(await seen() === 'a1,p1,x', 'the status chips work on what the filter shows', await seen());
    await ev(() => { act('filter', { dataset: { k: 'all' } }); }); await sleep(200);

    console.log('Remembered after a restart');
    await ev(() => save()); await app.close(); ({ app, w } = await open()); ev = (f, a) => w.evaluate(f, a);
    await ev(() => { const T = { 'Proj One': 'p1', 'Proj Two': 'p2', 'Shared Song': 'sh', 'Local One': 'l1', 'Verified One': 'v1', 'Verified Two': 'v2', 'Archived One': 'a1', 'Loose One': 'x' }; window.__T = Object.fromEntries(S.tracks.filter(t => T[t.title]).map(t => [T[t.title], t.id])); S.view = 'library'; S.libTab = 'tracks'; refresh(); }); await sleep(500);
    ok(JSON.stringify(await ev(() => S.prefs.songSrc)) === JSON.stringify({ projects: true, local: false, verified: false, archived: true }), 'the filter is saved', await ev(() => S.prefs.songSrc));
    ok(await seen() === 'a1,p1,p2,sh,x' && (await counts()).all === 5, 'and the list and counts come back filtered', [await seen(), await counts()]);
    await w.locator('.lf-btn').click(); await sleep(300); await w.locator('.lf-reset').click(); await sleep(300);
    ok(await seen() === 'l1,p1,p2,sh,v1,v2,x' && !(await ev(() => S.prefs.songSrc)), 'Reset filter puts the defaults back', await seen());
    await w.keyboard.press('Escape');

    console.log('Project cards: the date is never cut off');
    await ev(() => { S.libTab = 'projects'; refresh(); }); await sleep(600);
    const card = await ev(() => { const c = S.cols.find(x => x.name === 'LF Project'), el = document.querySelector(`.acard[data-id="${c.id}"]`), d = el && el.querySelector('.acard-d');
      return d ? { text: d.textContent, want: fdate(c.targetDate), whole: d.scrollWidth <= d.clientWidth + 1, sub: el.querySelector('.acard-s').textContent } : null; });
    ok(card && (card.text === card.want || card.text.endsWith(' · ' + card.want)) && card.whole && !card.sub.includes(card.want), 'the date line (with the song count in front) shows whole', card);
    await shot('lf-cards');

    console.log('Your menu (setup)');
    await ev(() => { obStart(true); OB.i = OB_STEPS.findIndex(s => s.k === 'menu'); obEnter(); }); await sleep(700);
    ok(await w.locator('.ob-card h2', { hasText: 'Your menu' }).count() === 1, 'the setup has a Your menu step');
    const pk = () => ev(() => Object.fromEntries([...document.querySelectorAll('.ob-card .navpk-i')].map(b => [b.dataset.k, [b.getAttribute('aria-checked') === 'true', b.disabled]])));
    let p = await pk();
    ok(p.library && p.library[0] && p.library[1] && p.settings && p.settings[0] && p.settings[1], 'Library and Settings are always on', p);
    ok(p.social && p.social[0] && !p.social[1] && p.cd && p.cd[0] && !p.cd[1] && !p.market, 'every other page has its own box (CD Creator is on by default; the Marketplace is inside the Music Store)', p);
    for (const k of ['social', 'store']) { await w.locator(`.ob-card .navpk-i[data-k="${k}"]`).click(); await sleep(350); }
    const side = () => ev(() => [...document.querySelectorAll('#side .navbtn')].map(b => b.dataset.view).join(','));
    p = await pk(); ok(!p.social[0] && !p.store[0], 'unticked in the step', p);
    ok(!/social|store/.test(await side()) && /library/.test(await side()), 'unticked pages leave the sidebar (Settings opens from the account card now)', await side());
    await w.locator('.ob-card .navpk-i[data-k="library"]').click({ force: true }).catch(() => { }); await sleep(200);
    ok(/library/.test(await side()), 'Library cannot be hidden');
    await shot('lf-onboard-menu');
    await ev(() => obClose('skip')); await sleep(300);
    await ev(() => act('nav', { dataset: { view: 'market' } })); await sleep(700);
    ok(await ev(() => S.view === 'store' && S.storeSide === 'market' && $('#main').children.length > 0), 'a hidden page still opens another way (the Marketplace opens on the Music Store\'s Marketplace side)');

    console.log('Artists and Compass artist profiles');
    await ev(async () => { const pic = (a, b) => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 200, 200); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 200, 200); x.fillStyle = '#f3d6b8'; x.beginPath(); x.arc(100, 80, 44, 0, 7); x.fill(); x.fillStyle = '#20314f'; x.beginPath(); x.arc(100, 220, 90, 0, 7); x.fill(); return c.toDataURL('image/png'); };
      const hero = (() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 500; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 1200, 0); g.addColorStop(0, '#14325c'); g.addColorStop(1, '#5a2a40'); x.fillStyle = g; x.fillRect(0, 0, 1200, 500); return c.toDataURL('image/jpeg', .85); })();
      const pages = { sxteenways: { handle: 'sxteenways', profile: true, self: false, name: 'sxteen ways', verified: true, avatar: pic('#2a77d6', '#5fb0ff'), hero, page: {}, releases: [], top: [], followers: 1288 },
        lunapark_official: { handle: 'lunapark_official', profile: true, self: false, name: 'Luna Park', verified: false, avatar: pic('#7a3a8c', '#e07ab0'), hero: null, page: {}, releases: [], top: [], followers: 40 } };
      window.__calls = []; window.__offline = false;
      UI.tokTest = { json: async (m, p) => { if (/^\/v1\/artist\//.test(p)) __calls.push(m + ' ' + p); /* only the artist lookups: the app polls presence now and then */ await new Promise(r => setTimeout(r, 20)); if (__offline) return { ok: false, error: "Couldn't reach Compass" };
        const a = p.match(/^\/v1\/artist\/([^/?]+)$/); if (a && pages[decodeURIComponent(a[1])]) return { ok: true, data: JSON.parse(JSON.stringify(pages[decodeURIComponent(a[1])])) }; return { ok: false, error: 'Not found' }; } };
      UI.srv = null; UI.srvAt = 0; UI.agCache = {}; UI.artImg = {}; S.view = 'library'; S.libTab = 'artists'; UI.libArtist = 'sxteen ways'; refresh(); });
    await w.waitForFunction(() => document.querySelectorAll('.art-list .art-pf').length >= 2, null, { timeout: 15000 }).catch(() => { }); await sleep(400);
    const arts = () => ev(() => [...document.querySelectorAll('.art-list .art-li')].map(b => ({ k: b.dataset.k, name: b.querySelector('b').textContent, pf: !!b.querySelector('.art-pf'), letter: b.querySelector('.art-sm').textContent })));
    let A = await arts(); const by = Object.fromEntries(A.map(a => [a.k, a]));
    ok(by['sxteen ways'] && by['sxteen ways'].pf && !by['sxteen ways'].letter, 'an artist whose name is a profile\'s artist name takes its picture', A);
    ok(by['Luna Park'] && by['Luna Park'].pf, 'an artist linked through a Store release (artist_user) takes its picture', A);
    ok(by['Tom Ray'] && !by['Tom Ray'].pf && by['Tom Ray'].letter === 'T', 'an artist with no profile keeps the letter picture', A);
    const hd = await ev(() => ({ big: !!document.querySelector('.art-hero .art-big.art-pf'), bg: document.querySelector('.art-hero').classList.contains('has-bg'), h: document.querySelector('.art-hd') && document.querySelector('.art-hd').textContent, btn: !!document.querySelector('.art-acts [data-act="art-page"]') }));
    ok(hd.big && hd.bg && hd.h === '@sxteenways' && hd.btn, 'the header takes the profile picture and header, its @handle and an Artist profile button', hd);
    const calls0 = await ev(() => __calls.slice());
    ok(calls0.filter(c => c === 'GET /v1/artist/sxteenways').length === 1 && calls0.filter(c => c === 'GET /v1/artist/lunapark_official').length === 1 && calls0.filter(c => c === 'GET /v1/artist/tomray').length === 1 && calls0.length === 3, 'one lookup per artist', calls0);
    await shot('lf-artists');
    await w.locator('.art-li[data-k="Luna Park"]').click(); await sleep(400); await w.locator('.art-li[data-k="Tom Ray"]').click(); await sleep(400);
    await ev(() => { S.libTab = 'tracks'; refresh(); }); await sleep(200); await ev(() => { S.libTab = 'artists'; UI.libArtist = 'Luna Park'; refresh(); }); await sleep(600);
    ok((await ev(() => __calls.length)) === 3, 'coming back the same day asks the server nothing', await ev(() => __calls));
    ok(await ev(() => !!document.querySelector('.art-hd') && !document.querySelector('.art-hero').classList.contains('has-bg')), 'a profile without a header keeps the made-up one');
    await ev(() => { const L = S.prefs.artLinks; Object.values(L).forEach(e => { e.at -= 2 * 864e5; }); UI.agCache = {}; renderMain(); }); await sleep(1200);
    ok((await ev(() => __calls.length)) === 6, 'a day later each artist is looked up once more', await ev(() => __calls));
    await ev(() => { UI.libArtist = 'sxteen ways'; renderMain(); }); await sleep(300);
    await w.locator('.art-acts [data-act="art-page"]').click(); await sleep(900);
    ok(await ev(() => S.view === 'store' && UI.ag && UI.ag.h === 'sxteenways'), 'Artist profile opens their Artist profile (the Store is hidden from the menu, it opens anyway)', await ev(() => [S.view, UI.ag && UI.ag.h]));
    await w.locator('[data-act="ag-back"]').first().click().catch(() => ev(() => agBack())); await sleep(600);
    ok(await ev(() => S.view === 'library' && S.libTab === 'artists'), 'Back returns to Artists', await ev(() => [S.view, S.libTab]));
    await ev(() => { Reflect.deleteProperty(S.prefs, 'artLinks'); UI.artImg = {}; UI.agCache = {}; __offline = true; __calls.length = 0; UI.libArtist = 'sxteen ways'; renderMain(); }); await sleep(1200);
    A = await arts();
    ok(A.every(a => !a.pf) && A.find(a => a.k === 'sxteen ways').letter === 'S' && (await ev(() => __calls.length)) === 3, 'offline: the letter pictures stay', [A, await ev(() => __calls)]);
    ok(await ev(() => !document.querySelector('.art-hd') && !document.querySelector('[data-act="art-page"]')), 'and there is no Artist profile link');

    console.log('Settings › Sidebar');
    await ev(() => { UI.tokTest = null; act('nav', { dataset: { view: 'settings' } }); }); await sleep(800);
    ok(await w.locator('#set-sidebar .navpk-i').count() >= 7, 'Settings › Sidebar lists the menu\'s pages');
    ok(await ev(() => ['social', 'store'].every(k => document.querySelector(`#set-sidebar .navpk-i[data-k="${k}"]`).getAttribute('aria-checked') === 'false') && document.querySelector('#set-sidebar .navpk-i[data-k="library"]').disabled), 'it shows what the setup hid; Library stays on');
    await w.locator('#set-sidebar').scrollIntoViewIfNeeded(); await shot('lf-settings-sidebar');
    for (const k of ['social', 'store']) { await w.locator(`#set-sidebar .navpk-i[data-k="${k}"]`).click(); await sleep(350); }
    ok(/social/.test(await side()) && /store/.test(await side()) && !/market/.test(await side()), 'ticking them brings them back to the sidebar (no Marketplace item: it is inside the Music Store)', await side());
    await w.locator(`#set-sidebar .navpk-i[data-k="cd"]`).click(); await sleep(300);
    ok(!/(^|,)cd(,|$)/.test(await side()), 'and the CD Creator (on by default) can be taken out there', await side());
    await w.locator(`#set-sidebar .navpk-i[data-k="cd"]`).click(); await sleep(300);
    ok(/(^|,)cd(,|$)/.test(await side()), 'and put back', await side());
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
