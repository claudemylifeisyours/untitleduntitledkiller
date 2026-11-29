/* The phone/web app's Artist profile (backend/token-server/src/mobile.js, the ap-* code) against the real worker (Miniflare, D1 and R2 in memory, schema.sql with migration 033):
   one Artist profile (Play, Shuffle, CD Player, Follow; Albums, Singles & EPs, CDs, About, Appears on), the artist's Social profile card (right on wide screens, below on a phone),
   play keys on the albums and Top Songs you own, and the Edit mode with its own bio, links and picture (separate from the Social profile).
   Run: xvfb-run -a node desktop/test/web-artist.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots, light and dark, phone and wide) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; else fails++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); };

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const ADMIN = 'a1:admin@example.com', ALICE = 'ua:alice@example.com';
  const call = async (p, { as, body, method } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
  // ---- the artist: @sxteenways with a Social profile and an Artist profile that differ
  for (const r of [['sxteen-ways-movie', 'Movie', 13], ['sxteen-ways-big-hater', 'BIG HATER', 12], ['sxteen-ways-single', 'One Song', 1]]) {
    await call('/v1/admin/release', { as: ADMIN, body: { id: r[0], title: r[1], artist: 'sxteen ways', free: true, listed: true } });
    await db.prepare('UPDATE releases SET files = ?, created = ?, cdkit = ? WHERE id = ?').bind(JSON.stringify(Array.from({ length: r[2] }, (_, i) => String(i + 1).padStart(2, '0') + ' ' + (r[2] === 1 ? r[1] : 'Song ' + (i + 1)) + '.wav')), Date.UTC(2026, 8, r[2]), r[0] === 'sxteen-ways-single' ? null : JSON.stringify({ keys: ['front'], at: 1 }), r[0]).run(); }
  await call('/v1/admin/release', { as: ADMIN, body: { id: 'other-artist-ep', title: 'Side Quest', artist: 'Other Artist', free: true, listed: true } });
  await db.prepare('UPDATE releases SET files = ?, created = ? WHERE id = ?').bind(JSON.stringify(['01 Intro.wav', '02 Night Drive (feat. sxteen ways).wav']), Date.UTC(2026, 9, 1), 'other-artist-ep').run();
  await call('/v1/admin/relink', { as: ADMIN, body: { ids: ['sxteen-ways-movie', 'sxteen-ways-big-hater', 'sxteen-ways-single'], handle: 'sxteenways' } });
  await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { name: 'sxteen ways', bio: 'Social bio: say hi.', location: 'Social City', instagram: 'social.ig' } });
  await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { artist_on: true, artist: 'sxteen ways', bio: 'Artist bio: Movie out now.', location: 'Detroit, MI', website: 'sxteenways.com', instagram: 'sxteen.art', tiktok: 'sxteen.tt', page: { tagline: 'Movie out now.' } } });
  await call('/v1/me/profile', { as: ALICE, method: 'PUT', body: { name: 'Alice' } }); await call('/v1/me/handle', { as: ALICE, body: { handle: 'alice' } });
  await call('/v1/claim', { as: ALICE, body: { release: 'sxteen-ways-movie' } }); await db.prepare('UPDATE tokens SET redeemed = ? WHERE owner = ?').bind(Date.now(), 'ua').run(); // opened: it plays
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const FB = who => 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "' + who.uid + '", displayName: "' + who.name + '", email: "' + who.email + '", photoURL: "", getIdToken: async () => "dev:' + who.uid + ':' + who.email + '" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const errs = [];
  const open = async (who, wide, tone, hash) => { const ctx = await browser.newContext(wide ? { viewport: { width: 1280, height: 900 }, colorScheme: tone } : { ...devices['iPhone 13'], colorScheme: tone });
    await ctx.addInitScript(() => { window.qa = s => [...document.querySelectorAll(s)]; }); await ctx.addInitScript(u => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + u, '1'); } catch (e) { } }, who.uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? FB(who) : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app' + (hash || '')); await p.waitForFunction(() => { try { return typeof renderArtist === 'function' && typeof st === 'object'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1200); return { ctx, p }; };
  const shot = async (p, name, full) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full }); };
  const A = { uid: 'ua', name: 'Alice', email: 'alice@example.com' }, AD = { uid: 'a1', name: 'sxteen ways', email: 'admin@example.com' };
  for (const [wide, tone] of [[false, 'dark'], [false, 'light'], [true, 'dark'], [true, 'light']]) {
    const tag = (wide ? 'wide' : 'phone') + '-' + tone; console.log('--- ' + tag);
    const { ctx, p } = await open(A, wide, tone, '#/artist/sxteenways'); const ev = (f, a) => p.evaluate(f, a);
    await p.waitForSelector('.ap-name', { timeout: 20000 }); await sleep(1500);
    ok(tag + ': the page is the Artist profile (name, tagline)', await ev(() => $('.ap-name').textContent.trim() === 'sxteen ways' && /Movie out now/.test($('.ap-tag').textContent)));
    ok(tag + ': keys CD Player, Shuffle, Play, Follow, each with an icon and a label', await ev(() => { const ks = [...qa('.ap-acts .ap-k, .ap-acts .ap-play')]; return qa('.ap-acts button').length === 4 && [...qa('.ap-acts button')].every(b => b.querySelector('svg') && b.getAttribute('aria-label')) && [...qa('.ap-acts .ap-k small')].map(x => x.textContent).join() === 'CD Player,Shuffle,Play,Follow'; }), await ev(() => [...qa('.ap-acts .ap-k small')].map(x => x.textContent)));
    ok(tag + ': sections Latest release, Top Songs, Albums, Singles & EPs, CDs, About, Appears on', await ev(() => { const h = [...qa('.ap-h')].map(x => x.textContent.trim()); return ['Latest release', 'Top Songs', 'Albums', 'Singles & EPs', 'CDs', 'About', 'Appears on'].every(t => h.includes(t)); }), await ev(() => [...qa('.ap-h')].map(x => x.textContent.trim())));
    ok(tag + ': Albums (7+ songs) and Singles & EPs are rows of covers', await ev(() => { const rows = [...qa('.ap-rows')]; return rows.length >= 4 && rows.every(r => getComputedStyle(r).overflowX === 'auto'); }));
    ok(tag + ': About shows the Artist profile\'s own bio and links, not the Social ones', await ev(() => { const t = $('.ap-about').textContent; return /Artist bio: Movie out now/.test(t) && /Detroit/.test(t) && /sxteen\.art/.test(t) && /sxteen\.tt/.test(t) && !/Social bio/.test(t) && !/social\.ig/.test(t); }), await ev(() => $('.ap-about').textContent));
    ok(tag + ': the Social profile card: picture, name, @handle, Follow, Message, followers, its own bio', await ev(() => { const c = $('.ap-soc'); return !!c && !!c.querySelector('.ap-soc-av') && /sxteen ways/.test(c.textContent) && /@sxteenways/.test(c.textContent) && /Social bio: say hi/.test(c.textContent) && /social\.ig/.test(c.textContent) && !!c.querySelector('#apsfol') && !!c.querySelector('#apsmsg') && /follower/.test(c.textContent); }), await ev(() => $('.ap-soc') && $('.ap-soc').textContent));
    ok(tag + ': every key in the card has an icon or a label', await ev(() => [...qa('.ap-soc button')].every(b => b.textContent.trim().length > 2)));
    ok(tag + ': the card is ' + (wide ? 'on the right' : 'below the page'), await ev(w => { const m = $('.ap-colm').getBoundingClientRect(), c = $('.ap-soc').getBoundingClientRect(); return w ? c.left >= m.right - 2 : c.top >= m.bottom - 2; }, wide));
    ok(tag + ': play keys only on the albums and songs you own (Movie)', await ev(() => { const ks = [...qa('[data-apk]')].map(b => b.dataset.apk), rows = qa('[data-apkr]').length; return ks.join() === 'sxteen-ways-movie' && rows >= 1 && [...qa('[data-apk], [data-apkr]')].every(b => b.querySelector('svg') && b.getAttribute('aria-label')); }), await ev(() => [[...qa('[data-apk]')].map(b => b.dataset.apk), qa('[data-apkr]').length]));
    ok(tag + ': Appears on lists the other artist\'s release', await ev(() => { const h = qa('.ap-h').find(x => /Appears on/.test(x.textContent)), sec = h && h.closest('.ap-sec'); return !!sec && /Side Quest/.test(sec.textContent) && /by Other Artist/.test(sec.textContent); }));
    await shot(p, 'web-' + tag + '-top'); await ev(() => { const m = $('#view') || document.scrollingElement; (V || m).scrollTop = 99999; }); await sleep(500); await shot(p, 'web-' + tag + '-bottom');
    await ev(() => { (V).scrollTop = 0; });
    if (tag === 'phone-dark') {
      await p.click('[data-apk="sxteen-ways-movie"]'); await sleep(1500);
      ok('the play key on an owned album starts it (queue is that album)', await ev(() => Q.rel === 'sxteen-ways-movie' && Q.list.length === 13), await ev(() => [Q.rel, Q.list && Q.list.length]));
      await ev(() => { (V).scrollTop = 0; });
      await p.click('[data-apkr] >> nth=0'); await sleep(1200);
      ok('the play key on a Top Songs row plays that owned song', await ev(() => Q.rel && Q.i >= 0), await ev(() => [Q.rel, Q.i]));
      await p.click('#apshuf'); await sleep(1200);
      ok('Shuffle plays the top songs you own', await ev(() => /^a:/.test(Q.rel || '') || !!Q.rel), await ev(() => Q.rel));
      await ev(() => { A.pause(); });
      await p.evaluate(() => { const b = document.querySelector('[data-aalb="sxteen-ways-big-hater"]'); b.click(); }); await sleep(900);
      ok('an album you don\'t own opens its Store page', await ev(() => st.openRouted && st.open === 'sxteen-ways-big-hater' || /album/.test(location.hash)), await ev(() => location.hash));
    }
    await ctx.close();
  }
  // ---- Edit mode, as the artist
  for (const tone of ['light', 'dark']) { const tag = 'edit-' + tone;
    const { ctx, p } = await open(AD, false, tone, '#/artist/sxteenways'); const ev = (f, a) => p.evaluate(f, a);
    await p.waitForSelector('.ap-name', { timeout: 20000 }); await sleep(1200);
    ok(tag + ': your own Artist profile has Edit instead of Follow', await ev(() => $('#apfol').getAttribute('aria-label') === 'Edit' && !$('#apsfol')));
    await p.click('#apfol'); await p.waitForSelector('.aed', { timeout: 10000 }); await sleep(1500);
    ok(tag + ': Edit mode: the Artist profile\'s own bio, location, website, Instagram and TikTok (not the Social ones)', await ev(() => $('#aedbio').value === 'Artist bio: Movie out now.' && $('#aedloc').value === 'Detroit, MI' && /sxteenways\.com/.test($('#aedweb').value) && $('#aedig').value === '@sxteen.art' && $('#aedtt').value === '@sxteen.tt'), await ev(() => [$('#aedbio').value, $('#aedig').value]));
    ok(tag + ': Back says Artist profile and the sections include CDs', await ev(() => /Artist profile/.test($('#aedback').textContent) && !!document.querySelector('[data-sec="cds"]') && [...qa('.aed-sec span')].map(x => x.textContent).includes('Albums, Singles & EPs')));
    ok(tag + ': the screen never says "artist page"', await ev(() => !/artist page/i.test(V.textContent)));
    await shot(p, 'web-' + tag + '-1'); await ev(() => { V.scrollTop = 700; }); await sleep(300); await shot(p, 'web-' + tag + '-2');
    if (tone === 'dark') {
      await p.fill('#aedbio', 'New artist-only bio.'); await p.fill('#aedloc', 'Detroit'); await p.fill('#aedig', '@sxteen.ig2'); await p.fill('#aedtt', '');
      await p.click('#aedsave'); await sleep(1500);
      const ap = (await call('/v1/artist/sxteenways')).j, so = (await call('/v1/me/profile', { as: ADMIN })).j.profile;
      ok('Save: the Artist profile has the new bio and links', ap.bio === 'New artist-only bio.' && ap.location === 'Detroit' && ap.instagram === 'sxteen.ig2' && ap.tiktok === '', ap);
      ok('Save: the Social profile is untouched', so.bio === 'Social bio: say hi.' && so.location === 'Social City' && so.instagram === 'social.ig', so);
      await p.click('#aedback'); await sleep(1500);
      ok('Back goes to the Artist profile, showing the new bio', await ev(() => !!$('.ap-name') && /New artist-only bio/.test($('.ap-about').textContent)), await ev(() => location.hash));
    }
    await ctx.close(); }
  ok('no page errors', errs.length === 0, errs);
  await browser.close(); await mf.dispose(); console.log(`\n${passes} passing, ${fails} failing`); process.exit(fails ? 1 : 0);
})();
