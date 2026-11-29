// Compass online, phase 1: Google sign-in and a profile saved in Firebase.
//
// How sign-in works (the way Google requires for desktop apps):
//   1. Compass Music Player opens the system browser at Google's sign-in page (OAuth 2.0 with PKCE).
//   2. Google redirects back to a one-time local address (http://127.0.0.1:<random port>) that Compass listens on.
//   3. Compass trades the code for a Google ID token, then signs in to Firebase Authentication with it.
//   4. The Firebase refresh token is kept encrypted with the operating system's key store (safeStorage).
// The profile lives in Firestore at users/<uid>; the rules in backend/firestore.rules let only its owner read or write it.
//
// Settings come from online.json next to this file (see backend/SETUP.md). Without it, online features stay hidden.
const { app, shell, safeStorage } = require('electron');
const path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto');

const CFG_FILE = path.join(__dirname, 'online.json');
const URLS = { // overridable for tests only
  auth: process.env.COMPASS_GOOGLE_AUTH || 'https://accounts.google.com/o/oauth2/v2/auth',
  token: process.env.COMPASS_GOOGLE_TOKEN || 'https://oauth2.googleapis.com/token',
  idp: process.env.COMPASS_FB_IDP || 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp',
  refresh: process.env.COMPASS_FB_REFRESH || 'https://securetoken.googleapis.com/v1/token',
  firestore: process.env.COMPASS_FIRESTORE || 'https://firestore.googleapis.com/v1'
};
function config() {
  try { const c = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); return c.googleClientId && c.firebaseApiKey && c.firebaseProjectId ? c : null; } catch (e) { return null; }
}
const sessFile = () => path.join(app.getPath('userData'), 'account.bin');
let S = null; // { uid, email, name, photo, idToken, idExp, refresh }

function saveSession() {
  try {
    if (!S) { fs.rmSync(sessFile(), { force: true }); return; }
    const raw = JSON.stringify({ uid: S.uid, email: S.email, name: S.name, photo: S.photo, refresh: S.refresh });
    if (!safeStorage.isEncryptionAvailable()) return; // never write the login unencrypted
    fs.writeFileSync(sessFile(), safeStorage.encryptString(raw));
  } catch (e) {}
}
function loadSession() {
  try { if (!fs.existsSync(sessFile()) || !safeStorage.isEncryptionAvailable()) return; S = { ...JSON.parse(safeStorage.decryptString(fs.readFileSync(sessFile()))), idToken: null, idExp: 0 }; } catch (e) { S = null; }
}
async function post(url, body, form) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? new URLSearchParams(body).toString() : JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || j.error_description || 'HTTP ' + r.status); return j;
}
const b64url = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* Step 1–2: browser sign-in with PKCE, answered on a one-time local port */
function googleCode(cfg, openUrl) {
  return new Promise((resolve, reject) => {
    const verifier = b64url(crypto.randomBytes(48)), challenge = b64url(crypto.createHash('sha256').update(verifier).digest()), state = b64url(crypto.randomBytes(16));
    let done = false, port = 0;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1'); if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
      const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><title>Compass</title><body style="font:16px system-ui;background:#0d0d0e;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${ok ? 'Signed in' : 'Sign-in did not finish'}</h2><p style="color:#aaa">${ok ? 'You can close this tab and go back to Compass.' : 'Close this tab and try again in Compass.'}</p></div></body>`);
      if (done) return; done = true; clearTimeout(timer); srv.close();
      if (ok) resolve({ code: u.searchParams.get('code'), verifier, redirect: `http://127.0.0.1:${port}` }); else reject(new Error(u.searchParams.get('error') || 'Sign-in was cancelled'));
    });
    const timer = setTimeout(() => { if (!done) { done = true; srv.close(); reject(new Error('Sign-in timed out')); } }, 5 * 60 * 1000);
    srv.listen(0, '127.0.0.1', () => {
      port = srv.address().port; const redirect = `http://127.0.0.1:${port}`;
      const q = new URLSearchParams({ client_id: cfg.googleClientId, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile', code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account' });
      openUrl(`${URLS.auth}?${q}`);
    });
  });
}

/* Step 3: Google code → Google ID token → Firebase session */
async function signIn(openUrl = u => shell.openExternal(u)) {
  const cfg = config(); if (!cfg) throw new Error('Online features are not set up yet');
  const g = await googleCode(cfg, openUrl);
  const tok = await post(URLS.token, { client_id: cfg.googleClientId, ...(cfg.googleClientSecret ? { client_secret: cfg.googleClientSecret } : {}), code: g.code, code_verifier: g.verifier, redirect_uri: g.redirect, grant_type: 'authorization_code' }, true);
  if (!tok.id_token) throw new Error('Google did not return an ID token');
  const fb = await post(`${URLS.idp}?key=${encodeURIComponent(cfg.firebaseApiKey)}`, { postBody: `id_token=${tok.id_token}&providerId=google.com`, requestUri: 'http://localhost', returnIdpCredential: true, returnSecureToken: true });
  S = { uid: fb.localId, email: fb.email || '', name: fb.displayName || '', photo: fb.photoUrl || '', idToken: fb.idToken, idExp: Date.now() + (+fb.expiresIn || 3600) * 1000 - 60000, refresh: fb.refreshToken };
  saveSession();
  const prof = await getProfile().catch(() => null);
  return { ...status(), profile: prof };
}
async function idToken() {
  if (!S) throw new Error('Not signed in');
  if (S.idToken && Date.now() < S.idExp) return S.idToken;
  const cfg = config(); const r = await post(`${URLS.refresh}?key=${encodeURIComponent(cfg.firebaseApiKey)}`, { grant_type: 'refresh_token', refresh_token: S.refresh }, true);
  S.idToken = r.id_token; S.idExp = Date.now() + (+r.expires_in || 3600) * 1000 - 60000; if (r.refresh_token && r.refresh_token !== S.refresh) { S.refresh = r.refresh_token; saveSession(); }
  return S.idToken;
}
function signOut() { S = null; saveSession(); return status(); }
function status() { const cfg = config(); return { available: !!cfg, signedIn: !!S, uid: S && S.uid, email: S && S.email, name: S && S.name, photo: S && S.photo }; }

/* Profile in Firestore: users/<uid> with plain string fields */
const docUrl = () => `${URLS.firestore}/projects/${encodeURIComponent(config().firebaseProjectId)}/databases/(default)/documents/users/${encodeURIComponent(S.uid)}`;
const PROFILE_KEYS = ['artist', 'name', 'email', 'photo', 'updated', 'username', 'roles', 'avatar', 'skin', 'tone'];
/* the profile is also kept on this computer, so a failed read never makes Compass think you have no username */
const profCacheFile = () => path.join(app.getPath('userData'), 'profile-' + (S && S.uid || 'x') + '.json');
const profCacheRead = () => { try { return JSON.parse(fs.readFileSync(profCacheFile(), 'utf8')); } catch (e) { return null; } };
const profCacheWrite = p => { try { const { avatar, ...rest } = p || {}; fs.writeFileSync(profCacheFile(), JSON.stringify(rest)); } catch (e) { } };
async function nameFromList() { // the username list is public: the newest name this account holds
  const r = await fetch(`${URLS.firestore}/projects/${encodeURIComponent(config().firebaseProjectId)}/databases/(default)/documents:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'usernames' }], where: { fieldFilter: { field: { fieldPath: 'uid' }, op: 'EQUAL', value: { stringValue: S.uid } } } } }) });
  const j = await r.json().catch(() => []); const all = (Array.isArray(j) ? j : []).filter(x => x.document).map(x => ({ n: x.document.name.split('/').pop(), at: ((x.document.fields || {}).at || {}).stringValue || '', held: (((x.document.fields || {}).held || {}).stringValue) === '1' }));
  const names = all.filter(x => !x.held), prev = (profCacheRead() || {}).username; if (prev && names.some(x => x.n === prev)) return prev; // the same name every time
  names.sort((a, b) => a.at.localeCompare(b.at) || a.n.localeCompare(b.n)); return names.length ? names[0].n : null; // reserved (held) names are never shown as yours
}
async function getProfile() {
  let r = null; try { r = await fetch(docUrl(), { headers: { Authorization: 'Bearer ' + await idToken() } }); } catch (e) { r = null; }
  if (r && r.status === 404) { const n = await nameFromList().catch(() => null); return n ? { ...(profCacheRead() || {}), username: n } : null; }
  const j = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) { const p = Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, v.stringValue ?? v.integerValue ?? null])); if (!p.username) { const n = await nameFromList().catch(() => null); if (n) p.username = n; } profCacheWrite(p); return p; }
  // couldn't read it (offline, or the database rules): use the copy on this computer and the public username list
  const c = profCacheRead() || {}, n = await nameFromList().catch(() => null); return { ...c, ...(n ? { username: n } : {}), _partial: true };
}
async function saveProfile(p) {
  const fields = {}, keys = [];
  for (const k of PROFILE_KEYS) { const v = k === 'updated' ? new Date().toISOString() : k === 'email' ? S.email : k === 'photo' ? S.photo : p && p[k] != null ? String(p[k]).slice(0, k === 'avatar' ? 140000 : 200) : (k === 'name' ? S.name : null); if (v == null) continue; fields[k] = { stringValue: v }; keys.push(k); }
  const q = keys.map(k => 'updateMask.fieldPaths=' + k).join('&');
  const r = await fetch(`${docUrl()}?${q}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status); profCacheWrite({ ...(profCacheRead() || {}), ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.stringValue])) }); return true;
}

/* Library list: users/<uid>/library/manifest holds what is in this person's Compass (no audio) as JSON text */
async function saveLibrary(manifest, counts, app) {
  const url = docUrl() + '/library/manifest', fields = { manifest: { stringValue: String(manifest).slice(0, 899000) }, counts: { stringValue: String(counts || '').slice(0, 200) }, updated: { stringValue: new Date().toISOString() }, app: { stringValue: String(app || '').slice(0, 20) } };
  const r = await fetch(url, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status); return fields.updated.stringValue;
}
/* Usernames: usernames/<name> = { uid, at }. Creating the document claims the name; Firestore refuses a name that exists. */
const nameUrl = n => `${URLS.firestore}/projects/${encodeURIComponent(config().firebaseProjectId)}/databases/(default)/documents/usernames/${encodeURIComponent(n)}`;
const cleanName = n => String(n || '').trim().replace(/^@+/, '').toLowerCase();
async function claimName(raw, forUid) {
  const n = cleanName(raw); if (!/^[a-z0-9_.]{2,20}$/.test(n)) throw new Error('Use 2 to 20 letters, numbers, _ or .');
  // reserved names are held on the release site (usernames/<name> owned by the developer account), so taking one fails with 409 below
  const base = nameUrl('').replace(/\/$/, ''), url = `${base.slice(0, base.lastIndexOf('/'))}/usernames?documentId=${encodeURIComponent(n)}`;
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { uid: { stringValue: forUid || S.uid }, at: { stringValue: new Date().toISOString() } } }) });
  const j = await r.json().catch(() => ({})); if (r.status === 409) { // already yours (claimed earlier)? then it's fine
    const g = await fetch(nameUrl(n), { headers: { Authorization: 'Bearer ' + await idToken() } }); const d = await g.json().catch(() => ({})); if (d.fields && d.fields.uid && d.fields.uid.stringValue === (forUid || S.uid)) return n; throw new Error('@' + n + ' is taken'); }
  if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status); return n;
}
async function releaseName(raw) { const r = await fetch(nameUrl(cleanName(raw)), { method: 'DELETE', headers: { Authorization: 'Bearer ' + await idToken() } }); if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status); }
/* album tokens: the Compass token server makes them; each comes with a certificate signed by the server */
const TOKEN_API = process.env.COMPASS_TOKEN_API || 'https://compass-tokens.compassmusicplayer.workers.dev';
const TOKEN_PUB = {"kty":"OKP","crv":"Ed25519","x":"T68hSarsZy9wsBWYXAd87LV1vKSNxXrm-6Xgf4qWsb4"};
let tokKey = null;
function certOk(c) { try { tokKey = tokKey || require('crypto').createPublicKey({ key: TOKEN_PUB, format: 'jwk' }); return require('crypto').verify(null, Buffer.from(c.payload), tokKey, Buffer.from(c.sig, 'base64url')); } catch (e) { return false; } }
async function tokApi(path, body, raw) {
  if (!S) throw new Error('Sign in to use Compass albums'); const r = await fetch(TOKEN_API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (raw && r.ok) return r; const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The server said ' + r.status); return j;
}
const withCert = t => ({ ...t, verified: !!(t && t.cert && certOk(t.cert)) });
/* the sign-in token only ever goes to the Compass server's own /v1/ addresses */
const apiPath = p => { if (typeof p !== 'string' || !/^\/v1\/[A-Za-z0-9_\-./:%?=&]*$/.test(p) || p.includes('..') || p.includes('//')) throw new Error('Bad address'); const u = new URL(p, TOKEN_API); if (u.origin !== new URL(TOKEN_API).origin) throw new Error('Bad address'); return p; };
function register(ipcMain) {
  loadSession();
  const wrap = f => async (...a) => { try { return { ok: true, ...(await f(...a)) }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; } };
  ipcMain.handle('tp-acct-status', () => status());
  ipcMain.handle('tp-tok-list', wrap(async () => ({ tokens: ((await tokApi('/v1/tokens')).tokens || []).map(withCert) })));
  ipcMain.handle('tp-tok-claim', wrap(async (e, release) => withCert(await tokApi('/v1/claim', { release: String(release) }))));
  ipcMain.handle('tp-tok-redeem', wrap(async (e, code) => withCert(await tokApi('/v1/redeem', { code: String(code) }))));
  // cloud library: JSON calls, and file uploads and downloads
  ipcMain.handle('tp-cloud-json', wrap(async (e, method, path, body) => { if (!S) throw new Error('Sign in first'); apiPath(path); if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new Error('Bad request'); const r = await fetch(TOKEN_API + path, { method, headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': 'application/json' }, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The cloud said ' + r.status); return { data: /^\/v1\/cloud\/(library|edits)/.test(path) ? require('./guard').cleanCloudPaths(j) : j }; })); // paths from the cloud: local ones only (never a network share)
  ipcMain.handle('tp-cloud-big', wrap(async (e, key, data, type) => { // over ~40 MB: send in parts (a request can't be over 100 MB)
    if (!S) throw new Error('Sign in first'); const buf = Buffer.from(data), PART = 32 * 1024 * 1024, auth = async () => ({ Authorization: 'Bearer ' + await idToken() });
    const call = async (path, opt) => { apiPath(path); const r = await fetch(TOKEN_API + path, opt); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The server said ' + r.status); return j; };
    const st = await call('/v1/cloud/mpu', { method: 'POST', headers: { ...(await auth()), 'Content-Type': 'application/json' }, body: JSON.stringify({ key, size: buf.length, type }) });
    const parts = [];
    try { for (let n = 1, off = 0; off < buf.length; n++, off += PART) {
        parts.push(await call('/v1/cloud/mpu/' + n + '?key=' + encodeURIComponent(key) + '&id=' + encodeURIComponent(st.id), { method: 'PUT', headers: { ...(await auth()), 'Content-Type': 'application/octet-stream' }, body: buf.subarray(off, Math.min(buf.length, off + PART)) }));
        try { e.sender.send('tp-cloud-progress', key, Math.min(buf.length, off + PART), buf.length); } catch (x) { } } }
    catch (err) { await call('/v1/cloud/mpu/abort', { method: 'POST', headers: { ...(await auth()), 'Content-Type': 'application/json' }, body: JSON.stringify({ key, id: st.id }) }).catch(() => {}); throw err; }
    return call('/v1/cloud/mpu/done', { method: 'POST', headers: { ...(await auth()), 'Content-Type': 'application/json' }, body: JSON.stringify({ key, id: st.id, parts }) });
  }));
  ipcMain.handle('tp-cloud-put', wrap(async (e, key, data, type) => { if (!S) throw new Error('Sign in first'); const r = await fetch(TOKEN_API + '/v1/cloud/file/' + encodeURIComponent(key), { method: 'PUT', headers: { Authorization: 'Bearer ' + await idToken(), 'Content-Type': type || 'application/octet-stream' }, body: Buffer.from(data) }); const j = await r.json().catch(() => ({})); if (!r.ok) { const err = new Error(j.error || 'The cloud said ' + r.status); err.status = r.status; throw err; } return { data: j }; }));
  ipcMain.handle('tp-cloud-get', wrap(async (e, key) => { if (!S) throw new Error('Sign in first'); const r = await fetch(TOKEN_API + '/v1/cloud/file/' + encodeURIComponent(key), { headers: { Authorization: 'Bearer ' + await idToken() } }); if (!r.ok) throw new Error('Not in the cloud'); return { type: r.headers.get('content-type') || '', data: new Uint8Array(await r.arrayBuffer()) }; }));
  ipcMain.handle('tp-tok-file', wrap(async (e, release, name) => { const r = await tokApi('/v1/files/' + encodeURIComponent(release) + '/' + encodeURIComponent(name), null, true); return { type: r.headers.get('content-type') || '', data: new Uint8Array(await r.arrayBuffer()) }; }));
  ipcMain.handle('tp-acct-signin', wrap(() => signIn(process.env.COMPASS_TEST_OPEN ? u => fetch(u, { redirect: 'follow' }).catch(() => {}) : undefined)));
  ipcMain.handle('tp-acct-signout', () => signOut());
  ipcMain.handle('tp-acct-profile', wrap(async () => ({ profile: await getProfile() })));
  ipcMain.handle('tp-acct-save', wrap(async (e, p) => ({ saved: await saveProfile(p) })));
  ipcMain.handle('tp-acct-username', wrap(async (e, name, old) => { if (!S) throw new Error('Not signed in'); const n = await claimName(name); if (old && cleanName(old) !== n) await releaseName(old).catch(() => {}); await saveProfile({ username: n }); return { username: n }; }));
  ipcMain.handle('tp-acct-library', wrap(async (e, m, c, v) => { if (!S) throw new Error('Not signed in'); return { at: await saveLibrary(m, c, v) }; }));
}
module.exports = { register };
