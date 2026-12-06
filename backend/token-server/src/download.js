/* The download site (GET /download): Compass Music Player for Windows and Mac. The buttons use the /download/<kind> redirects,
   which always point at the newest installer, so this page never needs a new link. The Mac build is not notarized yet, so the page
   says how to open it the first time. Movie look: dark gunmetal, chrome buttons, a silver main button, Arial, large text. */
export function downloadPage(info) {
  const v = info || {}, esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const win = v.win ? esc(alphaLabel(v.win)) : '', mac = v.mac ? esc(alphaLabel(v.mac)) : ''; /* owner: versions read Alexis 0.<n> (0.1.0 = Alexis 0.1; the old 2.0.<n> line reads Alpha 0.2.<n>), the newest update, not the installer's own number */
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Download Compass Music Player</title><meta name="description" content="Compass Music Player for Windows, Mac and phones: your music, your CDs and vinyl in 3D, the Creator and the Music Store.">
<meta name="theme-color" content="#06080c"><link rel="icon" href="${ICON_URL}">
<style>
:root { --bg: #06080c; --panel: #0f131a; --panel2: #161b24; --line: #273041; --ink: #eef3fa; --ink2: #b9c4d4; --acc: #78bcff; color-scheme: dark; }
@media (prefers-color-scheme: light) { :root { --bg: #d9dee4; --panel: #eef1f4; --panel2: #e2e6eb; --line: #b8c0cb; --ink: #0d1117; --ink2: #3b4452; --acc: #1a5fbf; color-scheme: light; } }
* { box-sizing: border-box; } html, body { margin: 0; } body { background: radial-gradient(1200px 700px at 50% -10%, color-mix(in srgb, var(--acc) 16%, transparent), transparent 70%), var(--bg); color: var(--ink); font: 18px/1.5 Arial, Helvetica, sans-serif; min-height: 100vh; }
a { color: var(--acc); } .wrap { max-width: 980px; margin: 0 auto; padding: 48px 20px 64px; }
header { display: flex; align-items: center; gap: 14px; } header img { width: 44px; height: 44px; } header b { font-size: 22px; letter-spacing: .2px; }
h1 { font-size: clamp(34px, 6vw, 56px); line-height: 1.05; margin: 56px 0 14px; letter-spacing: -.5px; } .lead { font-size: 21px; color: var(--ink2); max-width: 640px; margin: 0 0 32px; }
.main { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
.btn { display: inline-flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 24px; border-radius: 999px; font: 700 18px Arial, Helvetica, sans-serif; text-decoration: none; color: var(--ink); border: 1px solid var(--line);
  background: linear-gradient(180deg, color-mix(in srgb, var(--panel2) 70%, #fff 10%), var(--panel)); box-shadow: inset 0 1px 0 rgba(255,255,255,.14), inset 0 -2px 3px rgba(0,0,0,.35), 0 6px 18px -8px rgba(0,0,0,.7); }
.btn:hover { filter: brightness(1.08); } .btn:active { transform: translateY(1px); } .btn:focus-visible { outline: 3px solid var(--acc); outline-offset: 3px; }
.btn.primary { color: #0b0f17; border-color: #8792a3; background: linear-gradient(180deg, #ffffff, #d6dce4 48%, #b5bfcb 52%, #e6eaef); }
.btn svg { width: 22px; height: 22px; flex: none; } .note { color: var(--ink2); font-size: 16px; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 48px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 20px; padding: 22px; display: flex; flex-direction: column; gap: 10px; }
.card h2 { margin: 0; font-size: 22px; display: flex; align-items: center; gap: 10px; } .card h2 svg { width: 26px; height: 26px; } .card p { margin: 0; color: var(--ink2); font-size: 16px; } .card .btn { align-self: flex-start; margin-top: auto; }
.card.on { border-color: var(--acc); box-shadow: 0 0 0 1px var(--acc); }
details { margin-top: 40px; background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 16px 20px; } summary { cursor: pointer; font-weight: 700; } details ol { color: var(--ink2); margin: 10px 0 0; padding-left: 22px; } details li { margin: 6px 0; }
footer { margin-top: 48px; color: var(--ink2); font-size: 15px; display: flex; flex-wrap: wrap; gap: 18px; }
@media (prefers-reduced-motion: reduce) { .btn:active { transform: none; } }
</style></head><body><div class="wrap">
<header><img src="${ICON_URL}" alt="" width="44" height="44"><b>Compass Music Player</b></header>
<h1>Make it. Keep it. Release it.</h1>
<p class="lead">Every song, version and project file in one place. Design real CDs and vinyl in the Creator, take your music to your phone, and put your albums on the Music Store. Free for Windows and Mac.</p>
<div class="main" id="main">
  <a class="btn primary" id="dl" href="/download/windows">${ICON.win} Download for Windows${win ? ' · ' + win : ''}</a>
  <span class="note" id="dlnote"></span>
</div>
<div class="cards">
  <section class="card" data-os="win"><h2>${ICON.win} Windows</h2><p>Windows 10 and 11, 64-bit. ${win}</p><a class="btn" href="/download/windows">Download${win ? ' ' + win : ''}</a></section>
  <section class="card" data-os="mac-arm"><h2>${ICON.mac} Mac with Apple silicon</h2><p>M1, M2, M3 and newer. ${mac}</p><a class="btn" href="/download/mac-arm">Download${mac ? ' ' + mac : ''}</a></section>
  <section class="card" data-os="mac-intel"><h2>${ICON.mac} Mac with Intel</h2><p>Intel Macs. ${mac}</p><a class="btn" href="/download/mac-intel">Download${mac ? ' ' + mac : ''}</a></section>
  ${v.android ? `<section class="card" data-os="android" id="android"><h2>${ICON.phone} Android phone or Fire TV</h2><p>The APK. Your phone asks once to allow installing apps from your browser.</p><a class="btn" href="/download/android">Download APK</a></section>` : ''}
  ${v.iphone ? `<section class="card" data-os="iphone" id="iphone"><h2>${ICON.phone} iPhone (TestFlight)</h2><p>Install Apple's TestFlight app, then open the invite.</p><a class="btn" href="/download/iphone">Join on TestFlight</a></section>` : ''}
</div>
<details id="macopen"><summary>Opening it on a Mac the first time</summary><p class="note">This test build isn't notarized by Apple yet, so macOS asks once before opening it.</p><ol>
  <li>Open the downloaded file and drag Compass Music Player into Applications, then open it. macOS says it can't verify it: choose Done (not Move to Trash).</li>
  <li>Open System Settings › Privacy &amp; Security, scroll down, and choose Open Anyway next to Compass Music Player.</li>
  <li>Confirm with your password or Touch ID. After that it opens normally.</li>
  <li>On macOS 14 or older you can instead right-click Compass Music Player in Applications and choose Open.</li></ol></details>
<details><summary>Windows says "Windows protected your PC" or flags the installer</summary><p class="note">The installer isn't code-signed yet, so Windows doesn't recognise its publisher. It's safe; signing is on the way.</p><ol>
  <li>If SmartScreen appears: choose More info, then Run anyway.</li>
  <li>If your browser or Microsoft Defender blocks the download: in the browser's downloads list choose Keep (Edge: … › Keep › Show more › Keep anyway).</li>
  <li>After installing, Compass Music Player keeps itself up to date.</li></ol></details>
<footer><a href="/app">Use it in your browser or on your phone</a><span>Not sure which Mac you have? Apple menu › About This Mac: "Chip" means Apple silicon, "Processor" means Intel.</span></footer>
</div>
<script>
(function () { /* show the right download first */
  var ua = navigator.userAgent || '', phone = /iPhone|iPad|iPod|Android|Mobile/i.test(ua), mac = !phone && (/Macintosh|Mac OS X/i.test(ua) || /Mac/i.test(navigator.platform || '')), dl = document.getElementById('dl'), note = document.getElementById('dlnote'), pick = 'win';
  function done(arm) { pick = mac ? (arm === false ? 'mac-intel' : 'mac-arm') : 'win';
    var card = document.querySelector('.card[data-os="' + pick + '"]'); if (card) card.classList.add('on');
    if (mac) { dl.href = '/download/' + pick; dl.innerHTML = ${JSON.stringify(ICON.mac)} + (pick === 'mac-arm' ? ' Download for Mac (Apple silicon)' : ' Download for Mac (Intel)') + (${JSON.stringify(mac)} ? ' · ' + ${JSON.stringify(mac)} : ''); note.textContent = ''; document.getElementById('macopen').open = true; } }
  if (phone) { dl.href = '/app'; dl.textContent = 'Open Compass Music Player on your phone'; note.textContent = 'The desktop app is for Windows and Mac: open this page on your computer to download it.'; return; }
  if (!mac) return done();
  try { if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) return navigator.userAgentData.getHighEntropyValues(['architecture']).then(function (h) { done(h.architecture !== 'x86'); }, function () { done(); }); } catch (e) { }
  try { var c = document.createElement('canvas').getContext('webgl'), d = c && c.getExtension('WEBGL_debug_renderer_info'), r = d ? String(c.getParameter(d.UNMASKED_RENDERER_WEBGL)) : ''; if (/Intel|AMD|Radeon/i.test(r) && !/Apple/i.test(r)) return done(false); } catch (e) { }
  done(true);
})();
</script></body></html>`;
}
const ICON_URL = '/dl/icon.png'; /* Compass's own copy (was on GitHub) */
const ICON = {
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>',
  win: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M3 5.5 10.5 4.5v7H3zM11.5 4.4 21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.4z"/></svg>',
  mac: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.4 12.6c0-2.4 2-3.5 2-3.6-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.9-3-.8-1.6 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.7zM14.1 5.7c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z"/></svg>'
};
const alphaLabel = v => { const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return m ? (m[1] === '2' && m[2] === '0' ? 'Alpha 0.2.' + m[3] : 'Alexis ' + m[1] + '.' + m[2] + (m[3] !== '0' ? '.' + m[3] : '')) : String(v || ''); }; /* 2.0.<n> = the old Alpha line; from Alexis 0.1 (0.1.0) the build is named Alexis */
/* versions for the page: Windows from the updater's latest.json, Mac from the newest mac-v* release (both cached 10 minutes) */
export async function downloadInfo(repo, macRelease, env) {
  const cache = caches.default, key = new Request('https://compass-cache.invalid/download-info-v4');
  try { const hit = await cache.match(key); if (hit) return await hit.json(); } catch (e) { }
  const out = {};
  try { const o = env && env.FILES && await env.FILES.get('dl/latest.json'); if (o) { const j = JSON.parse(await o.text()); out.win = j.build || j.version || j.installerVersion || ''; /* the installer updates itself to this on first open */ } } catch (e) { } /* Compass's own copy first */
  if (!out.win) try { const r = await fetch('https://raw.githubusercontent.com/' + repo + '/main/installer/latest.json', { headers: { 'user-agent': 'Compass Music Player' } }); if (r.ok) { const j = await r.json(); out.win = j.build || j.version || j.installerVersion || ''; /* the installer updates itself to this on first open */ } } catch (e) { }
  try { const m = macRelease && await macRelease(); if (m) out.mac = m.version; } catch (e) { }
  try { await cache.put(key, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=600' } })); } catch (e) { }
  return out;
}
