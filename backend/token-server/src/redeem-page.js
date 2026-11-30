// The page a code-pack QR opens: /redeem?code=ABCD-EFGH-JKLM. Sign in with the Compass account, press Redeem, and the copy goes into the library.
// Compass Movie theme (dark gunmetal, #78bcff accent, chrome buttons, Arial); light mode is Movie's silver.
const CSS = String.raw`
:root { --bg: #06080c; --panel: #0f131a; --panel2: #151b25; --line: #2a3340; --ink: #eef3fa; --ink2: #b9c4d3; --ink3: #8d9aac; --acc: #78bcff; --bad: #ff8b8b; --ok: #6fe0a0; --btn1: #3a4352; --btn2: #1d232e; --btnl: #5a6577; --btnk: #eef3fa; --pb1: #f4f7fb; --pb2: #aab4c2; --pbk: #0b0f16; }
@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) { --bg: #dfe3e9; --panel: #f3f5f8; --panel2: #e6e9ee; --line: #b5bdc9; --ink: #10151d; --ink2: #3a4452; --ink3: #5d6878; --acc: #0b5fc4; --bad: #b3261e; --ok: #11713f; --btn1: #fbfcfd; --btn2: #c4cad3; --btnl: #8f99a8; --btnk: #10151d; --pb1: #5f6b7c; --pb2: #2c3440; --pbk: #ffffff; } }
:root[data-theme="light"] { --bg: #dfe3e9; --panel: #f3f5f8; --panel2: #e6e9ee; --line: #b5bdc9; --ink: #10151d; --ink2: #3a4452; --ink3: #5d6878; --acc: #0b5fc4; --bad: #b3261e; --ok: #11713f; --btn1: #fbfcfd; --btn2: #c4cad3; --btnl: #8f99a8; --btnk: #10151d; --pb1: #5f6b7c; --pb2: #2c3440; --pbk: #ffffff; }
* { box-sizing: border-box; } html { color-scheme: dark light; } body { margin: 0; background: var(--bg); color: var(--ink); font: 18px/1.5 Arial, Helvetica, sans-serif; }
.wrap { max-width: 560px; margin: 0 auto; padding: 40px 16px; } .card { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 22px; } h1 { margin: 0 0 6px; font-size: 28px; } .faint { color: var(--ink3); }
label { display: block; font-weight: 700; margin: 16px 0 4px; } input { font: inherit; font-family: monospace; font-size: 20px; letter-spacing: .06em; color: var(--ink); background: var(--panel2); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; width: 100%; min-height: 46px; }
button { font: inherit; font-weight: 700; color: var(--btnk); background: linear-gradient(180deg, var(--btn1), var(--btn2)); border: 1px solid var(--btnl); border-radius: 10px; padding: 10px 18px; min-height: 46px; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255,255,255,.25), 0 2px 4px rgba(0,0,0,.35); }
button.main { color: var(--pbk); background: linear-gradient(180deg, var(--pb1), var(--pb2)); } button:disabled { opacity: .5; } button:focus-visible, input:focus-visible { outline: 3px solid var(--acc); outline-offset: 2px; }
.row { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; } .msg { min-height: 26px; margin-top: 14px; font-weight: 700; color: var(--ok); } .msg.bad { color: var(--bad); } [hidden] { display: none !important; }
`;
const JS = String.raw`
var CFG = window.__CFG, DEV = window.__DEV, $ = function (s) { return document.querySelector(s); }, auth;
if (DEV) { var L = [], mk = function (u) { return u && u.uid ? { uid: u.uid, email: u.email, getIdToken: function () { return Promise.resolve('dev:' + u.uid + ':' + u.email); } } : null; }, saved = null; try { saved = JSON.parse(sessionStorage.getItem('cpDevUser') || 'null'); } catch (e) { }
  auth = { currentUser: mk(saved), onAuthStateChanged: function (f) { L.push(f); setTimeout(function () { f(auth.currentUser); }, 0); }, devSignIn: function (uid, email) { var u = { uid: uid, email: email }; try { sessionStorage.setItem('cpDevUser', JSON.stringify(u)); } catch (e) { } auth.currentUser = mk(u); L.forEach(function (f) { f(auth.currentUser); }); } };
} else { firebase.initializeApp(CFG); auth = firebase.auth(); }
var say = function (t, bad) { var e = $('#msg'); e.textContent = t || ''; e.className = 'msg' + (bad ? ' bad' : ''); };
try { var q = new URLSearchParams(location.search).get('code'); if (q) $('#code').value = q.toUpperCase().slice(0, 20); } catch (e) { }
auth.onAuthStateChanged(function (u) { $('#in').hidden = !!u; $('#go-box').hidden = !u; $('#who').textContent = u ? 'Signed in as ' + (u.email || u.uid) : ''; });
$('#signin').onclick = function () { DEV ? auth.devSignIn($('#dev-uid').value.trim(), $('#dev-email').value.trim()) : auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(function (e) { say(e.message, true); }); };
$('#go').onclick = async function () { var code = $('#code').value.trim(); if (code.replace(/[^A-Za-z0-9]/g, '').length < 8) return say('Type the whole code from the card', true); $('#go').disabled = true; say('Checking…');
  try { var t = await auth.currentUser.getIdToken(), r = await fetch('/v1/redeem', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code }) }), j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.error || 'That did not work (' + r.status + ')'); say(j.already ? 'You already have this album. It is in your library in Compass Music Player.' : 'It is yours. The album is now in your library in Compass Music Player.'); }
  catch (e) { say(e.message, true); } $('#go').disabled = false; };
`;
export const redeemPage = (cfg, dev = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Redeem your code</title><style>${CSS}</style></head><body><div class="wrap"><div class="card">
<h1>Redeem your code</h1><p class="faint">Type the code from your card (or scan its QR) to add the album to your Compass Music Player library. Each code works once.</p>
<div id="in"><p>Sign in with your Compass account first.</p>${dev ? '<label for="dev-uid">Account ID</label><input id="dev-uid" value="fan1" autocomplete="off"><label for="dev-email">Email</label><input id="dev-email" value="fan@example.com" autocomplete="off">' : ''}<div class="row"><button class="main" id="signin">Sign in</button></div></div>
<div id="go-box" hidden><p class="faint" id="who"></p><label for="code">Code</label><input id="code" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EFGH-JKLM"><div class="row"><button class="main" id="go">Redeem</button></div></div>
<div class="msg" id="msg" role="status"></div></div></div>
${dev ? '' : '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>'}
<script>window.__CFG=${JSON.stringify(cfg).replace(/</g, '\\u003c')};window.__DEV=${dev ? 'true' : 'false'};</script><script>${JS}</script></body></html>`;
