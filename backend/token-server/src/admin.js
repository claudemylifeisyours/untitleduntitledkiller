// The Compass admin panel (/admin): laid out like Compass Music Player, a left sidebar and one page per item. Sign in with Google
// (or, only when the Worker runs with DEV_AUTH=1 for local tests, a dev:<uid>:<email> token). Pages use hash routes (#/releases/<id>).
// Pages: Overview, Releases (album folders, the release editor: details, songs, cover, CD kit, chart codes, checkout), Artists,
// Store front, Codes, Accounts, Profiles (verified, and the founders read-only), Posts (take down or put back; song files and storage), Reports, Messages, Sales & charts, Logs, Audit, Settings. Its own routes are in src/panel-api.js.
// Movie look: gunmetal panels, chrome buttons, silver main button; light mode is Movie's silver version.
import { checkUpc, checkIsrc, gtinOk, isrcDash, chartStatus, songsOf, jparse, AUDIO, PRICE_FLOOR } from './charts.js';
const SHARED = [gtinOk, checkUpc, checkIsrc, chartStatus].map(f => f.toString()).join('\n') + `\nconst isrcDash = ${isrcDash}, songsOf = ${songsOf}, jparse = ${jparse}, AUDIO = ${AUDIO}, PRICE_FLOOR = ${PRICE_FLOOR};`; // the same checks as the server
const LOGO = '<path d="M50.73 81.62 L49.15 80.91 L47.57 80.14 L46.00 79.31 L44.43 78.42 L42.87 77.47 L41.33 76.47 L39.81 75.41 L38.31 74.30 L36.83 73.13 L35.38 71.92 L33.96 70.67 L32.57 69.37 L31.22 68.04 L29.90 66.67 L28.63 65.26 L27.40 63.82 L26.22 62.35 L25.08 60.86 L24.00 59.35 L22.97 57.82 L22.00 56.27 L21.08 54.70 L20.22 53.13 L19.42 51.55 L18.69 49.97 L18.02 48.39 L17.41 46.81 L16.88 45.24 L16.41 43.68 L16.01 42.13 L15.67 40.60 L15.41 39.09 L15.22 37.59 L15.10 36.13 L15.06 34.69 L15.08 33.29 L15.18 31.91 L15.34 30.58 L15.58 29.28 L15.89 28.03 L16.27 26.83 L16.72 25.67 L17.23 24.56 L17.82 23.50 L18.47 22.49 L19.18 21.55 L19.96 20.66 L20.79 19.83 L21.69 19.06 L22.65 18.36 L23.66 17.72 L24.73 17.15 L25.84 16.64 L27.01 16.21 L28.23 15.84 L29.48 15.54 L30.79 15.31 L32.13 15.16 L33.50 15.07 L34.91 15.06 L36.36 15.12 L37.83 15.25 L39.32 15.45 L40.84 15.72 M49.27 18.38 L50.85 19.09 L52.43 19.86 L54.00 20.69 L55.57 21.58 L57.13 22.53 L58.67 23.53 L60.19 24.59 L61.69 25.70 L63.17 26.87 L64.62 28.08 L66.04 29.33 L67.43 30.63 L68.78 31.96 L70.10 33.33 L71.37 34.74 L72.60 36.18 L73.78 37.65 L74.92 39.14 L76.00 40.65 L77.03 42.18 L78.00 43.73 L78.92 45.30 L79.78 46.87 L80.58 48.45 L81.31 50.03 L81.98 51.61 L82.59 53.19 L83.12 54.76 L83.59 56.32 L83.99 57.87 L84.33 59.40 L84.59 60.91 L84.78 62.41 L84.90 63.87 L84.94 65.31 L84.92 66.71 L84.82 68.09 L84.66 69.42 L84.42 70.72 L84.11 71.97 L83.73 73.17 L83.28 74.33 L82.77 75.44 L82.18 76.50 L81.53 77.51 L80.82 78.45 L80.04 79.34 L79.21 80.17 L78.31 80.94 L77.35 81.64 L76.34 82.28 L75.27 82.85 L74.16 83.36 L72.99 83.79 L71.77 84.16 L70.52 84.46 L69.21 84.69 L67.87 84.84 L66.50 84.93 L65.09 84.94 L63.64 84.88 L62.17 84.75 L60.68 84.55 L59.16 84.28" fill="none" stroke="currentColor" stroke-width="6.6" stroke-linecap="butt"/><ellipse cx="50.00" cy="50.00" rx="4.4" ry="2.9" transform="rotate(45 50.00 50.00)" fill="currentColor"/>';
const P = { // 24 x 24 line icons, the same set the desktop app draws
  home: 'M4 11l8-7 8 7v9H4z', disc: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h.01M20 14h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  flag: 'M5 21V4M5 4h12l-2.5 4.5L17 13H5', chart: 'M4 20V11M10 20V5M16 20v-8M21 20H3', list: 'M4 6h16M4 12h16M4 18h10', shield: 'M12 21s8-4 8-10V5l-8-3-8 3v6c0 6 8 10 8 10zM9 12l2 2 4-4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  menu: 'M4 6h16M4 12h16M4 18h16', chevR: 'M9 6l6 6-6 6', x: 'M6 6l12 12M18 6 6 18', chevL: 'M15 18l-6-6 6-6', folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4', auto: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 3v18',
  chat: 'M4 5h16v11H9l-5 4z', /* bh-web-messages */
  note: 'M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-5 4V5a1 1 0 0 1 1-1zM9 9h7M9 12h4', pulse: 'M3 12h4l3-8 4 16 3-8h4', phone: 'M5 4h3.5l1.7 4.3-2.1 1.3a11 11 0 0 0 6.3 6.3l1.3-2.1L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z', plus: 'M12 5v14M5 12h14', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
};
const I = (n, sz = 20) => '<svg class="ic" width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + P[n] + '"/></svg>';
const logo = (sz, cls = '') => '<svg class="logo ' + cls + '" width="' + sz + '" height="' + sz + '" viewBox="0 0 100 100" aria-hidden="true">' + LOGO + '</svg>';
// the sidebar: [route, label, icon] in groups; a page is anything opened from here, and has no back button
const NAV = [[null, [['overview', 'Overview', 'home']]], ['Catalog', [['releases', 'Releases', 'disc'], ['artists', 'Artists', 'mic'], ['partners', 'Partners', 'users'], ['store', 'Store front', 'music'], ['codes', 'Codes', 'qr']]],
  ['People', [['accounts', 'Accounts', 'user'], ['profiles', 'Profiles', 'users'], ['posts', 'Posts', 'note'], ['stream', 'The Stream', 'music'], ['reports', 'Reports', 'flag'], ['messages', 'Messages', 'chat'], ['collab', 'Collaboration', 'users'], ['presence', 'Activity', 'pulse'], ['calls', 'Calls', 'phone']]], ['Money', [['sales', 'Sales & charts', 'chart']]], ['System', [['logs', 'Logs', 'list'], ['audit', 'Audit', 'shield'], ['settings', 'Settings', 'gear']]]];
const nav = () => NAV.map(([h, items]) => (h ? '<div class="shead">' + h + '</div>' : '') + items.map(([r, t, ic]) => '<a class="navbtn" href="#/' + r + '" data-r="' + r + '">' + I(ic) + '<span>' + t + '</span><em id="nb-' + r + '"></em></a>').join('')).join('');
const head = (title, tipText, right = '') => '<header class="ph"><h1>' + title + (tipText ? ' ' + tip(tipText) : '') + '</h1>' + (right ? '<div class="ph-r">' + right + '</div>' : '') + '</header>';
// a "?" that shows a short help text on hover, focus or tap (text without double quotes)
const tip = (t, cls = '') => '<span class="help ' + cls + '" tabindex="0" role="note" aria-label="' + t + '" data-tip="' + t + '">?</span>';
// a collapsible group: a header row with its name, a one-line summary of its state, and a chevron; the page remembers open or closed
const sec = (key, title, body, o = {}) => '<details class="sec' + (o.flat ? ' flat' : '') + '" data-sec="' + key + '" id="sec-' + key + '"' + (o.open ? ' open' : '') + '><summary><span class="sec-t">' + title + '</span><span class="sec-s" id="sum-' + key + '">' + (o.sum || '') + '</span>' + I('down', 18) + '</summary><div class="sec-b">' + body + '</div></details>';

export const adminPage = (cfg, dev = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Compass Admin</title>
<script>try { var t = localStorage.getItem('cpTheme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch (e) { }</script>
<style>
:root { --bg: #06080c; --panel: #0f131a; --panel2: #171d27; --line: #2a3240; --ink: #eef3fa; --ink2: #c3cddc; --ink3: #9aa6b9; --acc: #78bcff; --ok: #5fe39a; --bad: #ff8a8a; --warn: #ffcf6b; color-scheme: dark;
  --field: #090c11; --fieldsh: inset 0 2px 4px rgba(0,0,0,.45), inset 0 -1px 0 rgba(255,255,255,.04);
  --btn: linear-gradient(180deg, #414955 0%, #2a3039 50%, #1f242b 51%, #262c34 100%); --btnb: #07090c; --btnsh: inset 0 1px 0 rgba(255,255,255,.24), inset 0 -1px 0 rgba(0,0,0,.35), 0 3px 7px -2px rgba(0,0,0,.65);
  --silver: linear-gradient(180deg, #ffffff 0%, #e4e8ed 46%, #c8ced6 54%, #e9edf1 100%); --onsilver: #10141a; --silverb: #7a828d; --silversh: inset 0 1px 0 rgba(255,255,255,.95), inset 0 -2px 2px rgba(0,0,0,.14), 0 2px 0 #4d545d, 0 5px 10px -3px rgba(0,0,0,.7);
  --card: linear-gradient(160deg, rgba(255,255,255,.07), rgba(255,255,255,.02) 40%, rgba(120,170,255,.03)), #0f131a; --cardb: rgba(205,225,255,.13); --cardsh: inset 0 1px 0 rgba(255,255,255,.10), 0 14px 36px -18px rgba(0,0,0,.8);
  --sb: linear-gradient(180deg, rgba(255,255,255,.07), rgba(255,255,255,0) 22%), linear-gradient(170deg, #24272d, #0d0e11); --sbline: rgba(196,218,255,.14);
  --navon: linear-gradient(180deg, rgba(255,255,255,.16), rgba(255,255,255,.05)); --navonsh: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(0,0,0,.35), 0 2px 6px -2px rgba(0,0,0,.5); --hover: rgba(255,255,255,.06);
  --ground: radial-gradient(1100px 680px at 88% -12%, rgba(70,130,255,.13), transparent 62%), linear-gradient(180deg, #080b11, #05070a); }
@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) { --bg: #d9dee5; --panel: #f4f6f9; --panel2: #e3e7ed; --line: #a8b2bf; --ink: #0b111b; --ink2: #273243; --ink3: #45526a; --acc: #0d5bb8; --ok: #11743a; --bad: #b3261e; --warn: #7a4f00; color-scheme: light;
  --field: #f7f9fb; --fieldsh: inset 0 2px 3px rgba(40,55,80,.16), inset 0 -1px 0 #fff;
  --btn: linear-gradient(180deg, #ffffff 0%, #e8ecf0 46%, #cdd3db 54%, #eef1f4 100%); --btnb: #8d95a0; --btnsh: inset 0 1px 0 #fff, inset 0 -2px 2px rgba(60,75,95,.14), 0 1px 0 #7f8893, 0 3px 6px -2px rgba(40,55,80,.35);
  --silver: linear-gradient(#ffffff, #c2cad5 48%, #98a4b4 52%, #cfd6df); --onsilver: #0b111b; --silverb: #566173; --silversh: inset 0 1px 0 #fff, inset 0 -2px 2px rgba(0,0,0,.12), 0 2px 0 #6b7584, 0 5px 10px -3px rgba(30,45,70,.35);
  --card: linear-gradient(160deg, rgba(255,255,255,.97), rgba(240,243,247,.94) 46%, rgba(222,227,234,.95)); --cardb: #b4bcc7; --cardsh: inset 0 1px 0 #fff, 0 10px 26px -18px rgba(30,45,70,.45);
  --sb: repeating-linear-gradient(90deg, rgba(255,255,255,0) 0 2px, rgba(255,255,255,.22) 2px 3px), linear-gradient(170deg, #f2f4f7, #c7cdd5); --sbline: #a9b2be;
  --navon: linear-gradient(180deg, #ffffff, #dde2e8); --navonsh: inset 0 1px 0 #fff, 0 1px 0 #9aa3ae, 0 3px 6px -3px rgba(30,45,70,.45); --hover: rgba(255,255,255,.5);
  --ground: repeating-linear-gradient(90deg, rgba(255,255,255,0) 0 2px, rgba(255,255,255,.18) 2px 3px), radial-gradient(1000px 600px at 85% -10%, rgba(255,255,255,.9), transparent 60%), linear-gradient(180deg, #e6e9ed, #cfd5dc); } }
:root[data-theme="light"] { --bg: #d9dee5; --panel: #f4f6f9; --panel2: #e3e7ed; --line: #a8b2bf; --ink: #0b111b; --ink2: #273243; --ink3: #45526a; --acc: #0d5bb8; --ok: #11743a; --bad: #b3261e; --warn: #7a4f00; color-scheme: light;
  --field: #f7f9fb; --fieldsh: inset 0 2px 3px rgba(40,55,80,.16), inset 0 -1px 0 #fff;
  --btn: linear-gradient(180deg, #ffffff 0%, #e8ecf0 46%, #cdd3db 54%, #eef1f4 100%); --btnb: #8d95a0; --btnsh: inset 0 1px 0 #fff, inset 0 -2px 2px rgba(60,75,95,.14), 0 1px 0 #7f8893, 0 3px 6px -2px rgba(40,55,80,.35);
  --silver: linear-gradient(#ffffff, #c2cad5 48%, #98a4b4 52%, #cfd6df); --onsilver: #0b111b; --silverb: #566173; --silversh: inset 0 1px 0 #fff, inset 0 -2px 2px rgba(0,0,0,.12), 0 2px 0 #6b7584, 0 5px 10px -3px rgba(30,45,70,.35);
  --card: linear-gradient(160deg, rgba(255,255,255,.97), rgba(240,243,247,.94) 46%, rgba(222,227,234,.95)); --cardb: #b4bcc7; --cardsh: inset 0 1px 0 #fff, 0 10px 26px -18px rgba(30,45,70,.45);
  --sb: repeating-linear-gradient(90deg, rgba(255,255,255,0) 0 2px, rgba(255,255,255,.22) 2px 3px), linear-gradient(170deg, #f2f4f7, #c7cdd5); --sbline: #a9b2be;
  --navon: linear-gradient(180deg, #ffffff, #dde2e8); --navonsh: inset 0 1px 0 #fff, 0 1px 0 #9aa3ae, 0 3px 6px -3px rgba(30,45,70,.45); --hover: rgba(255,255,255,.5);
  --ground: repeating-linear-gradient(90deg, rgba(255,255,255,0) 0 2px, rgba(255,255,255,.18) 2px 3px), radial-gradient(1000px 600px at 85% -10%, rgba(255,255,255,.9), transparent 60%), linear-gradient(180deg, #e6e9ed, #cfd5dc); }
* { box-sizing: border-box; } html { background: var(--bg); } body { margin: 0; background: var(--ground); color: var(--ink); font: 15px/1.45 Arial, Helvetica, sans-serif; min-height: 100vh; }
a { color: var(--acc); } h1 { font-size: 24px; line-height: 1.2; margin: 0; display: flex; align-items: center; gap: 8px; min-width: 0; } h2 { font-size: 17px; margin: 0 0 8px; } h3 { font-size: 15px; margin: 0 0 6px; }
.faint { color: var(--ink3); } .small { font-size: 13.5px; } .ic { flex: none; display: block; } p { margin: 6px 0; }
button, .btn { font: inherit; font-size: 14px; font-weight: 700; border: 1px solid var(--btnb); background: var(--btn); box-shadow: var(--btnsh); color: var(--ink); border-radius: 999px; padding: 6px 14px; min-height: 34px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; line-height: 1.25; white-space: nowrap; }
button:hover:not(:disabled), .btn:hover { filter: brightness(1.1); } button.primary, .btn.primary { background: var(--silver); color: var(--onsilver); border-color: var(--silverb); box-shadow: var(--silversh); }
button:active:not(:disabled), .btn:active { transform: translateY(1px); box-shadow: inset 0 2px 4px rgba(0,0,0,.4); } button:disabled { opacity: .5; cursor: default; }
button.link { background: none; border: 0; box-shadow: none; color: var(--acc); padding: 2px 4px; min-height: 0; } button.danger { color: var(--bad); } button.sm, .btn.sm { padding: 3px 11px; font-size: 13px; min-height: 28px; }
.ib { padding: 5px; min-height: 0; border-radius: 999px; } .ib.flat { background: none; border-color: transparent; box-shadow: none; color: var(--ink2); } .ib.flat:hover { background: var(--hover); color: var(--ink); }
:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12.5px; font-weight: 700; border: 1px solid var(--line); color: var(--ink2); background: var(--panel2); white-space: nowrap; line-height: 1.5; } .badge.ok { color: var(--ok); border-color: currentColor; } .badge.bad { color: var(--bad); border-color: currentColor; } .badge.warn { color: var(--warn); border-color: currentColor; } .badge.acc { color: var(--acc); border-color: currentColor; }
.warn { color: var(--warn); font-weight: 700; margin: 6px 0 0; } .field-msg { font-size: 13px; text-transform: none; letter-spacing: 0; font-weight: 400; } .field-msg:empty { display: none; } .field-msg.ok { color: var(--ok); } .field-msg.bad { color: var(--bad); font-weight: 700; } input.bad { border-color: var(--bad); }
.ready { border: 1px solid var(--line); border-radius: 10px; padding: 6px 10px; background: var(--panel2); font-size: 14px; } .ready ul { margin: 2px 0 0; padding-left: 18px; color: var(--ink2); } .ready li { margin: 0; }
.isrc { display: grid; grid-template-columns: minmax(0, 1fr) 168px; gap: 0 10px; align-items: center; min-height: 40px; padding: 2px 0; border-bottom: 1px solid var(--line); } .isrc:last-child { border-bottom: 0; } .isrc > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14.5px; } .isrc input { padding: 5px 8px; min-height: 32px; font-size: 14px; font-family: inherit; } .isrc .field-msg { grid-column: 1 / -1; padding-bottom: 4px; }
.note { border-left: 4px solid var(--acc); background: var(--panel2); border-radius: 8px; padding: 7px 12px; margin: 0 0 10px; font-size: 14px; } .note.off { border-left-color: var(--warn); } .note.bad { border-left-color: var(--bad); } .note code { font-size: 13px; color: var(--ink); }
.totals { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 6px; } .totals div { background: var(--panel2); border: 1px solid var(--line); border-radius: 10px; padding: 5px 10px; } .totals b { font-size: 17px; margin-right: 6px; } .totals span { color: var(--ink2); font-size: 13px; }
.card { background: var(--card); border: 1px solid var(--cardb); box-shadow: var(--cardsh); border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; } .card > h2:first-child { margin-top: 0; }
.card-h { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; } .card-h h2 { margin: 0; }
/* collapsible groups */
details.sec { background: var(--card); border: 1px solid var(--cardb); box-shadow: var(--cardsh); border-radius: 14px; margin-bottom: 8px; }
details.sec > summary { list-style: none; display: flex; align-items: center; gap: 10px; padding: 8px 14px; min-height: 44px; cursor: pointer; border-radius: 14px; user-select: none; } details.sec > summary::-webkit-details-marker { display: none; } details.sec > summary:hover { background: var(--hover); }
.sec-t { font-weight: 700; font-size: 16px; white-space: nowrap; } .sec-s { flex: 1; min-width: 0; color: var(--ink2); font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sec-s:empty { visibility: hidden; }
details.sec > summary > .ic { color: var(--ink3); transition: transform .2s; } details.sec[open] > summary > .ic { transform: rotate(180deg); } details.sec[open] > summary { border-radius: 14px 14px 0 0; border-bottom: 1px solid var(--line); }
.sec-b { padding: 10px 14px 12px; } details.sec.flat { background: none; border: 0; box-shadow: none; border-top: 1px solid var(--line); border-radius: 0; margin: 0; } details.sec.flat > summary { padding: 6px 2px; min-height: 40px; border-radius: 0; } details.sec.flat[open] > summary { border-bottom: 0; } details.sec.flat > .sec-b { padding: 0 2px 10px; } details.sec.flat .sec-t { font-size: 15px; }
.help { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--line); background: var(--panel2); color: var(--ink2); font-size: 12px; font-weight: 700; cursor: help; flex: none; vertical-align: middle; letter-spacing: 0; text-transform: none; }
.help:hover::after, .help:focus::after { content: attr(data-tip); position: absolute; z-index: 60; top: calc(100% + 6px); left: -8px; width: 300px; padding: 8px 11px; border-radius: 10px; background: var(--panel); color: var(--ink); border: 1px solid var(--cardb); box-shadow: 0 10px 24px -8px rgba(0,0,0,.6); font-size: 13.5px; font-weight: 400; line-height: 1.4; white-space: normal; text-align: left; } .help.r:hover::after, .help.r:focus::after { left: auto; right: -8px; }
.hint { font-size: 13.5px; color: var(--ink3); margin: 4px 0 0; }
/* releases: dense rows */
.rlist { border: 1px solid var(--cardb); border-radius: 14px; background: var(--card); box-shadow: var(--cardsh); overflow: hidden; }
.rel { display: grid; grid-template-columns: 22px 40px minmax(0, 1fr) auto; gap: 4px 10px; align-items: center; padding: 6px 12px; border-top: 1px solid var(--line); cursor: pointer; } .rel:first-child { border-top: 0; } .rel:hover { background: var(--hover); } .rel.sel { background: color-mix(in srgb, var(--acc) 14%, transparent); } .rel.drag { opacity: .45; }
.rel img, .rel .ph { width: 40px; height: 40px; object-fit: cover; border-radius: 6px; background: var(--panel2); display: block; } .rel .pick { width: 18px; height: 18px; margin: 0; cursor: pointer; }
.rl-main { min-width: 0; } .rl-main b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; } .rl-main span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13.5px; color: var(--ink3); }
.rl-tags { display: flex; gap: 6px; align-items: center; justify-content: flex-end; flex-wrap: wrap; } .fl { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: var(--ink3); white-space: nowrap; }
label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; font-weight: 700; color: var(--ink2); text-transform: uppercase; letter-spacing: .04em; min-width: 0; }
input, textarea, select { font: inherit; font-size: 15px; color: var(--ink); background: var(--field); box-shadow: var(--fieldsh); border: 1px solid var(--line); border-radius: 9px; padding: 7px 10px; min-height: 38px; text-transform: none; letter-spacing: 0; font-weight: 400; min-width: 0; width: 100%; }
textarea { min-height: 0; resize: vertical; } .inline input, .inline select { width: auto; }
input[type="checkbox"], input[type="radio"] { box-shadow: none; width: 18px; height: 18px; min-height: 0; accent-color: var(--acc); flex: none; } input[type="range"] { padding: 0; box-shadow: none; background: none; border: 0; accent-color: var(--acc); min-height: 24px; } input[type="color"] { padding: 2px; width: 46px; height: 34px; min-height: 0; cursor: pointer; flex: none !important; }
.switch input { appearance: none; -webkit-appearance: none; width: 46px; height: 26px; border-radius: 999px; background: var(--field); box-shadow: var(--fieldsh); border: 1px solid var(--line); position: relative; cursor: pointer; margin: 0; flex: none; transition: background .2s; }
.switch input::after { content: ''; position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: var(--silver); box-shadow: var(--silversh); transition: transform .2s; } .switch input:checked { background: var(--acc); border-color: var(--acc); } .switch input:checked::after { transform: translateX(20px); }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .row3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; } .row4 { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 10px; } .mt { margin-top: 10px; }
.check { flex-direction: row; align-items: center; gap: 8px; text-transform: none; font-size: 15px; color: var(--ink); letter-spacing: 0; font-weight: 400; }
.drop { border: 2px dashed var(--line); border-radius: 12px; padding: 8px 12px; color: var(--ink2); font-size: 14px; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; text-align: center; } .drop.over, #zdrop.over { outline: 2px dashed var(--acc); outline-offset: 4px; border-radius: 12px; }
.files { list-style: none; margin: 8px 0 0; padding: 0; } .files li { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 36px; padding: 0 2px; border-bottom: 1px solid var(--line); font-size: 14.5px; } .files li:last-child { border-bottom: 0; } .files li span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cover { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; } .cover img, .cover .ph { width: 84px; height: 84px; border-radius: 8px; object-fit: cover; background: var(--panel2); border: 1px solid var(--line); display: block; }
.acc-tbl { max-height: 520px; overflow: auto; border: 1px solid var(--line); border-radius: 10px; } .acc-tbl.free { max-height: none; }
table.t { width: 100%; border-collapse: collapse; font-size: 14px; } table.t th { position: sticky; top: 0; background: var(--panel); text-align: left; padding: 6px 10px; font-size: 12px; color: var(--ink2); text-transform: uppercase; letter-spacing: .04em; z-index: 1; } table.t td { padding: 6px 10px; border-top: 1px solid var(--line); vertical-align: top; } table.t td small { display: block; color: var(--ink2); font-size: 12.5px; }
table.t.click tbody tr { cursor: pointer; } table.t.click tbody tr:hover { background: var(--hover); } td.wrap { overflow-wrap: anywhere; } td.nw { white-space: nowrap; }
.acct-h { display: flex; flex-wrap: wrap; gap: 2px 12px; align-items: baseline; } .acct-h b { font-size: 18px; } code { font-size: 12.5px; color: var(--ink2); user-select: all; overflow-wrap: anywhere; }
.sub { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); } .inline { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; } .inline > input, .inline > select { flex: 1 1 150px; min-width: 0; } .inline input[type="checkbox"] { flex: none; }
.tok { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 38px; border-bottom: 1px solid var(--line); font-size: 14.5px; } .tok > span { min-width: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 2px 0 8px; } .chip { display: inline-flex; align-items: center; gap: 2px; padding: 2px 2px 2px 9px; border-radius: 999px; background: var(--panel2); border: 1px solid var(--line); font-weight: 700; font-size: 13px; } .chip button { border: 0; background: none; box-shadow: none; padding: 0 6px; min-height: 0; color: var(--ink3); font-size: 15px; line-height: 1; } .chip button:hover { color: var(--bad); }
.msg { margin-top: 6px; font-size: 14px; } .msg.ok { color: var(--ok); } .msg.bad { color: var(--bad); font-weight: 700; } .msg:empty { display: none; }
pre { background: var(--panel2); border-radius: 8px; padding: 8px 10px; max-height: 220px; overflow: auto; font-size: 13.5px; white-space: pre-wrap; overflow-wrap: anywhere; margin: 8px 0 0; } [hidden] { display: none !important; }
/* Store front editor */
.sf-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; } .sf-bar select { width: auto; } .grow { flex: 1; }
.sf-scale { position: relative; overflow: hidden; border-radius: 10px; border: 1px solid var(--line); background: #0b0b0c; } .sf-scale.over { outline: 2px dashed var(--ink); }
.sf-page { position: absolute; left: 0; top: 0; transform-origin: 0 0; padding: 28px 32px 30px; font: 14px/1.5 Arial, sans-serif; color: #f4f4f2; }
.sf-page h1 { margin: 0; font-size: 28px; display: block; } .pv-psub { margin: 2px 0 0; color: #85858b; }
.pv-hero { position: relative; height: 240px; border-radius: 16px; overflow: hidden; margin: 6px 0 0; display: flex; align-items: flex-end; background: #26262a center/cover; } .pv-shade { position: absolute; inset: 0; }
.pv-txt { position: relative; z-index: 1; padding: 22px; color: #fff; } .pv-hero.center { justify-content: center; text-align: center; } .pv-hero.dark .pv-txt { color: #111; }
.pv-txt small { text-transform: uppercase; letter-spacing: .1em; font-weight: 700; opacity: .8; font-size: 12px; } .pv-txt h2 { font-size: 32px; margin: 4px 0; } .pv-txt p { margin: 0 0 12px; opacity: .85; }
.pv-btn { display: inline-block; padding: 9px 16px; border-radius: 999px; background: #f4f4f2; color: #0b0b0c; font-weight: 700; font-size: 13px; } .pv-hero.dark .pv-btn { background: #111; color: #fff; }
.pv-safe { position: absolute; z-index: 2; left: 50%; top: 50%; transform: translate(-50%, -50%); border: 2px dashed #3ccf7a; pointer-events: none; }
.sf-spec { font-size: 13.5px; color: var(--ink2); display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 12px; align-items: start; } .sf-spec ul { margin: 0; padding-left: 18px; } .sf-spec li { margin-bottom: 4px; } .sf-spec img { width: 100%; border-radius: 8px; border: 1px solid var(--line); margin-bottom: 6px; display: block; }
/* the shell: a sidebar like the desktop app's, and the page beside it */
.shell { display: grid; grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; }
#sidecol { background: var(--sb); border-right: 1px solid var(--sbline); box-shadow: inset -1px 0 0 rgba(255,255,255,.04), 10px 0 30px -24px rgba(0,0,0,.8); position: relative; z-index: 30; }
#side { position: sticky; top: 0; height: 100vh; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; padding: 14px 8px 10px; }
.brand { display: flex; align-items: center; gap: 10px; padding: 0 10px 10px; color: var(--ink); text-decoration: none; } .brand b { display: block; font-size: 16px; } .brand small { display: block; font-size: 12.5px; color: var(--ink3); font-weight: 700; letter-spacing: .02em; }
.logo { flex: none; filter: drop-shadow(0 0 1px rgba(128,128,128,.6)) drop-shadow(0 4px 10px rgba(0,0,0,.35)); }
.shead { padding: 12px 12px 3px; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink3); font-weight: 700; }
.navbtn { display: flex; align-items: center; gap: 11px; width: 100%; padding: 7px 12px; border-radius: 12px; color: var(--ink2); text-decoration: none; font-size: 15px; transition: color .2s, background .2s; }
.navbtn span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .navbtn em { font-style: normal; font-size: 12.5px; font-weight: 700; color: var(--ink3); } .navbtn em.hot { color: var(--bg); background: var(--acc); border-radius: 999px; padding: 0 7px; }
.navbtn:hover { color: var(--ink); } .navbtn:not(.on):hover { background: var(--hover); } .navbtn.on { color: var(--ink); background: var(--navon); box-shadow: var(--navonsh); }
.side-foot { margin-top: auto; padding: 10px 4px 0; border-top: 1px solid var(--sbline); display: flex; flex-direction: column; gap: 8px; } .side-foot .who { font-size: 13.5px; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 6px; } .side-foot .inline { gap: 6px; flex-wrap: nowrap; } .side-foot .inline button:first-child { flex: 1; }
#main { min-width: 0; padding: 18px 28px 60px; } .page { max-width: 1120px; }
.ph { display: flex; align-items: center; justify-content: space-between; gap: 8px 14px; margin-bottom: 12px; flex-wrap: wrap; min-height: 36px; } .ph-r { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.edit-h { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; margin-bottom: 10px; } .edit-h h1 { flex: 1 1 auto; } .edit-h .sub-t { flex-basis: 100%; color: var(--ink2); font-size: 14px; margin-top: -4px; }
.savebar { position: sticky; bottom: 0; z-index: 10; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 14px; margin: 10px 0 0; border-radius: 14px; background: var(--card); border: 1px solid var(--cardb); box-shadow: 0 -8px 24px -12px rgba(0,0,0,.55); } .savebar .msg { margin: 0; }
#topbar { display: none; } #scrim { display: none; }
/* overview tiles */
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 8px; margin-bottom: 10px; }
.tile { display: block; text-decoration: none; color: var(--ink); background: var(--card); border: 1px solid var(--cardb); box-shadow: var(--cardsh); border-radius: 12px; padding: 8px 12px; } .tile:hover { border-color: var(--acc); }
.tile span { display: block; font-size: 12px; font-weight: 700; color: var(--ink2); text-transform: uppercase; letter-spacing: .05em; } .tile b { display: block; font-size: 24px; line-height: 1.2; margin: 2px 0 0; } .tile small { display: block; font-size: 13px; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tile.bad b { color: var(--bad); }
.act { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 0 12px; padding: 6px 2px; border-top: 1px solid var(--line); font-size: 14px; } .act:first-child { border-top: 0; } .act div { overflow-wrap: anywhere; }
/* releases: folders */
.tools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; } .tools input[type="search"] { flex: 1 1 220px; width: auto; } .tools select { flex: 0 1 200px; width: auto; }
.fchips { display: flex; gap: 6px; overflow-x: auto; padding: 2px 2px 8px; scrollbar-width: thin; }
.fchip { flex: none; font-weight: 700; min-height: 30px; padding: 4px 12px; font-size: 13.5px; } .fchip em { font-style: normal; color: var(--ink3); font-weight: 700; } .fchip.on { background: var(--silver); color: var(--onsilver); border-color: var(--silverb); box-shadow: var(--silversh); } .fchip.on em { color: inherit; opacity: .7; } .fchip.over { outline: 3px solid var(--acc); outline-offset: 1px; }
.selbar { position: sticky; top: 8px; z-index: 5; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; padding: 6px 10px; margin-bottom: 8px; border-radius: 12px; background: var(--card); border: 1px solid var(--acc); box-shadow: var(--cardsh); } .selbar select { flex: 0 1 220px; width: auto; }
.frow { display: flex; gap: 8px; align-items: center; min-height: 42px; padding: 3px 0; border-top: 1px solid var(--line); } .frow:first-child { border-top: 0; } .frow input { flex: 1; width: auto; } .frow em { font-style: normal; color: var(--ink3); font-size: 13px; white-space: nowrap; }
/* artists */
.arow { display: flex; gap: 10px; align-items: center; padding: 6px 4px; border-top: 1px solid var(--line); cursor: pointer; border-radius: 8px; } .arow:first-child { border-top: 0; } .arow:hover { background: var(--hover); }
.av { width: 34px; height: 34px; border-radius: 50%; background: var(--panel2) center/cover; border: 1px solid var(--line); flex: none; display: flex; align-items: center; justify-content: center; font-weight: 700; color: var(--ink3); font-size: 14px; } .av.big { width: 44px; height: 44px; font-size: 18px; }
.arow .grow { min-width: 0; } .arow b { font-size: 15px; } .arow .small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hero.none { height: 40px; } .hero { position: relative; height: 130px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel2) center/cover no-repeat; display: flex; align-items: flex-end; overflow: hidden; } .hero span { position: relative; margin: 8px; padding: 2px 10px; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; font-size: 13px; font-weight: 700; }
.swatch { width: 220px; max-width: 100%; height: 56px; border-radius: 10px; border: 1px solid var(--line); background: #111 center/cover no-repeat; display: flex; align-items: center; justify-content: center; flex: none; } .swatch i { width: 36px; height: 36px; border-radius: 50%; background: radial-gradient(circle, #ddd 0 14%, #9aa 15% 22%, #e9edf2 23% 100%); box-shadow: 0 3px 8px rgba(0,0,0,.5); }
.seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 999px; background: var(--field); box-shadow: var(--fieldsh); border: 1px solid var(--line); flex-wrap: wrap; } .seg button { background: none; border-color: transparent; box-shadow: none; padding: 3px 12px; min-height: 28px; color: var(--ink2); } .seg button.on { background: var(--silver); color: var(--onsilver); border-color: var(--silverb); box-shadow: var(--silversh); }
.toprow { display: flex; gap: 6px; align-items: center; min-height: 36px; border-top: 1px solid var(--line); font-size: 14.5px; } .toprow:first-child { border-top: 0; } .toprow span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .toprow b { color: var(--ink3); width: 22px; }
.picklist { max-height: 230px; overflow: auto; border: 1px solid var(--line); border-radius: 10px; padding: 0 10px; background: var(--field); } .picklist label { min-height: 34px; border-top: 1px solid var(--line); font-size: 14.5px; } .picklist label:first-child { border-top: 0; } .picklist label > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.switch { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 700; text-transform: none; letter-spacing: 0; color: var(--ink); flex-direction: row; cursor: pointer; }
.facts { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 14px; color: var(--ink2); margin: 2px 0 8px; } .facts b { color: var(--ink); }
/* reports, settings */
.rep { border-top: 1px solid var(--line); padding: 8px 0; } .rep:first-child { border-top: 0; padding-top: 0; } .rep-h { display: flex; gap: 4px 10px; flex-wrap: wrap; align-items: center; font-size: 14.5px; } .rep q { display: block; quotes: none; margin: 4px 0; font-size: 15px; }
.ms-bars { display: grid; grid-template-columns: repeat(14, 1fr); gap: 4px; align-items: end; height: 130px; margin: 6px 0 2px; } .ms-bars div { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; gap: 3px; font-size: 11.5px; color: var(--ink3); }
.ms-bars i { display: block; width: 100%; min-height: 2px; border-radius: 4px 4px 0 0; background: linear-gradient(180deg, var(--acc), color-mix(in srgb, var(--acc) 55%, var(--panel2))); } .ms-bars b { font-size: 12px; color: var(--ink2); }
.ms-post { border-top: 1px solid var(--line); padding: 8px 0; } .ms-post:first-child { border-top: 0; } .ms-post small { display: block; color: var(--ink3); font-size: 13px; } .ms-post div { white-space: pre-wrap; font-size: 15px; margin-top: 2px; }
.bubble { background: var(--panel2); border: 1px solid var(--line); border-radius: 10px; padding: 4px 10px; margin: 4px 0; font-size: 14px; } .bubble small { display: block; color: var(--ink3); font-size: 12px; } .bubble div { overflow-wrap: anywhere; white-space: pre-wrap; }
.kv { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 0 14px; font-size: 14.5px; } .kv > div { padding: 6px 0; border-top: 1px solid var(--line); } .kv > div:nth-child(-n+2) { border-top: 0; } .kv .k { font-weight: 700; } .kv .v { color: var(--ink2); overflow-wrap: anywhere; }
.signin { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; } .signin .card { width: 100%; max-width: 440px; text-align: left; padding: 18px; } .signin .brand { padding: 0 0 14px; }
.more { display: flex; justify-content: center; margin-top: 8px; } .more:has(> [hidden]) { margin: 0; }
.clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; } .clamp.open { display: block; -webkit-line-clamp: unset; }
@media (max-width: 1000px) { .sf-spec { grid-template-columns: 1fr; } }
@media (max-width: 860px) {
  .shell { display: block; } #main { padding: 12px 12px 70px; }
  #topbar { display: flex; position: sticky; top: 0; z-index: 20; align-items: center; gap: 8px; padding: 6px 10px; background: var(--sb); border-bottom: 1px solid var(--sbline); } #topbar b { font-size: 17px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #sidecol { display: contents; } #side { position: fixed; left: 0; top: 0; bottom: 0; height: 100%; width: 270px; max-width: 86vw; transform: translateX(-105%); transition: transform .22s ease; background: var(--sb); border-right: 1px solid var(--sbline); z-index: 30; }
  .shell.open #side { transform: none; } .shell.open #scrim { display: block; position: fixed; inset: 0; background: rgba(0,0,0,.5); z-index: 25; }
  h1 { font-size: 21px; } .page > .ph h1, .ph h1 { font-size: 21px; } .kv { grid-template-columns: 1fr; } .kv > div.k { border-top: 1px solid var(--line); padding-bottom: 0; } .kv > div.v { border-top: 0; padding-top: 0; } .kv > div:first-child { border-top: 0; }
  .act { grid-template-columns: 1fr; } .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; } .tiles .tile:last-child:nth-child(odd) { grid-column: 1 / -1; } .tile b { font-size: 21px; } .tile span { font-size: 11.5px; }
  .help:hover::after, .help:focus::after { position: fixed; top: auto; bottom: 14px; left: 12px; right: 12px; width: auto; }
}
@media (max-width: 640px) {
  input, textarea, select { font-size: 16px; } /* no zoom on phones */ .isrc input { font-size: 15px; }
  .row, .row3, .row4 { grid-template-columns: 1fr; gap: 8px; } .isrc { grid-template-columns: minmax(0, 1fr) 150px; }
  label.side { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; } label.side > .field-msg { flex-basis: 100%; } label.side > input, label.side > select { width: 58%; flex: none; }
  .rel { grid-template-columns: 22px 40px minmax(0, 1fr); padding: 6px 10px; } .rl-tags { grid-column: 3; justify-content: flex-start; }
  #rl-folders { display: none; } .tools input[type="search"] { flex-basis: 100%; } .tools select { flex: 1 1 140px; }
  table.t.stack thead { display: none; } table.t.stack tr { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 12px; padding: 6px 10px; border-top: 1px solid var(--line); } table.t.stack tbody tr:first-child { border-top: 0; } table.t.stack td { display: block; flex: 1 1 100%; min-width: 0; border: 0; padding: 1px 0; } table.t.stack td.o2 { order: 2; } .clamp { -webkit-line-clamp: 1; }
  table.t.stack td[data-l]::before { content: attr(data-l) ': '; color: var(--ink3); font-size: 12px; font-weight: 700; } table.t.stack td.nl::before { content: none; } table.t.stack td:empty { display: none; } table.t.stack td.il { flex: 0 1 auto; } table.t.stack td small { display: inline; margin-left: 6px; } .acc-tbl { max-height: none; }
  .selbar select { flex: 1 1 100%; } .sf-bar select { flex: 1 1 100%; }
  .ph-r .btn, .ph-r button { padding: 5px 11px; } .savebar > .faint { display: none; }
}
</style></head><body>
<div class="signin" id="signin" hidden><section class="card"><a class="brand">${logo(36)}<div><b>Compass Admin</b><small>Releases, artists and accounts</small></div></a>
  <h2>Sign in</h2><p class="faint">Use the Google account Compass knows as an admin.</p>
  ${dev ? '<div class="note off"><b>Local test mode.</b> This Worker runs with DEV_AUTH, so you can sign in as any account ID and email. Never on in production.</div><div class="row"><label>Account ID<input id="dev-uid" value="admin1" autocomplete="off"></label><label>Email<input id="dev-email" value="admin@example.com" autocomplete="off"></label></div><p><button class="primary" id="go">Sign in for local tests</button></p>' : '<button class="primary" id="go">Sign in with Google</button>'}
  <div class="msg bad" id="smsg"></div></section></div>
<div class="shell" id="app" hidden>
<div id="topbar"><button class="ib flat" id="menu" aria-label="Open the menu" aria-controls="side" aria-expanded="false">${I('menu', 24)}</button><b id="tb-title">Overview</b>${logo(24)}</div>
<div id="sidecol"><aside id="side" aria-label="Admin pages"><a class="brand" href="#/overview">${logo(30)}<div><b>Compass</b><small>Admin</small></div></a>
  <nav>${nav()}</nav>
  <div class="side-foot"><div class="who" id="who"></div><div class="inline"><button id="out">${I('out', 16)} Sign out</button><button class="ib" id="theme" title="Theme: automatic" aria-label="Theme: automatic">${I('auto', 16)}</button></div></div></aside></div>
<div id="scrim"></div>
<main id="main">
<!-- ======== Overview ======== -->
<section class="page" data-page="overview" hidden>${head('Overview', '', '<button class="sm" id="ov-refresh">' + I('refresh', 16) + ' Refresh</button>')}
  <div class="note off" id="ov-021" hidden></div><div class="tiles" id="ov-tiles"></div>
  <section class="card"><div class="card-h"><h2>Recent admin activity</h2><a href="#/audit" class="small">See all</a></div><div id="ov-recent"><p class="faint">Loading…</p></div></section></section>
<!-- ======== Releases ======== -->
<section class="page" data-page="releases" hidden>
  <div id="rl-list">${head('Releases', 'Albums in the Store and their drafts. Sort them into folders: drag a release onto a folder, or tick some and use Move. Drop a Compass .zip (a project download or a - disc export) anywhere on this page to make a release from it.', '<button class="sm" id="zpick">Make from a zip</button><button class="primary sm" id="new">' + I('plus', 16) + ' New release</button>')}
    <div id="zdrop"><input type="file" id="zinput" accept=".zip" hidden><div class="msg" id="zmsg"></div>
    <div class="tools"><input type="search" id="rl-q" placeholder="Search title, artist or ID" aria-label="Search releases" autocomplete="off"><select id="rl-fsel" aria-label="Folder"></select><button class="sm" id="rl-newf">${I('folder', 16)} New folder</button><button class="sm" id="rl-manage">Manage folders</button></div>
    <div class="fchips" id="rl-folders" role="tablist" aria-label="Folders"></div><div class="note off" id="rl-021" hidden></div>
    <section class="card" id="rl-fman" hidden><div class="card-h"><h2>Folders ${tip('Rename a folder by typing over its name. Deleting a folder keeps its releases: they go to No folder.')}</h2><button class="sm" id="rl-fclose">Done</button></div>
      <div id="rl-frows"></div><div class="inline mt"><input id="rl-fname" placeholder="New folder name, e.g. Deluxe editions" autocomplete="off" aria-label="New folder name"><button class="primary sm" id="rl-fadd">Add folder</button></div><div class="msg" id="rl-fmsg"></div></section>
    <div class="selbar" id="rl-selbar" hidden><b id="rl-seln"></b><select id="rl-moveto" aria-label="Move to folder"></select><button class="primary sm" id="rl-move">Move</button><button class="sm" id="rl-clear">Clear</button></div>
    <div class="msg" id="rl-msg"></div><div class="rlist" id="rels"></div></div></div>
  <div id="edit" hidden><div class="edit-h"><button class="sm" id="ed-back">${I('chevL', 16)} All releases</button><h1 id="etitle">New release</h1><span class="ph-r" id="eactions"></span><div class="sub-t" id="esub"></div></div>
    ${sec('r-details', 'Details', '<div class="row"><label>Release ID (a-z, 0-9, -)<input id="f-id" placeholder="artist-album"></label><label>Title<input id="f-title"></label></div>'
      + '<div class="row4 mt"><label>Artist<input id="f-artist"></label><label class="side">Price (USD)<input id="f-price" type="number" min="0" step="0.01" value="0"></label><label class="side"><span>Copies ' + tip('How many copies can exist. Empty: no limit.') + '</span><input id="f-size" type="number" min="1" step="1" placeholder="No limit"></label></div>'
      + '<p class="warn" id="f-pricewarn" role="status" hidden></p><label class="mt">Description<textarea id="f-desc" rows="2"></textarea></label>'
      + '<div class="inline mt" style="gap:18px"><label class="check"><input type="checkbox" id="f-free"> Free to claim</label><label class="check"><input type="checkbox" id="f-listed"> Show in the Store</label></div>', { open: true })}
    ${sec('r-artist', 'Folder &amp; artist', '<div class="row3"><label>Artist profile (Compass username)<input id="f-auser" placeholder="sxteenways" autocomplete="off"><span class="field-msg" id="f-alink"></span></label><label class="side">Theme it comes with<select id="f-theme"><option value="">None</option><option value="dk">Movie</option><option value="crystal">Crystal</option><option value="classic">Classic</option></select></label><label class="side">Folder<select id="f-folder"></select></label></div>')}
    ${sec('r-checkout', 'Checkout', '<label class="check"><input type="checkbox" id="f-checkout"> Sell with checkout (card payment through Stripe)</label><p class="hint" id="f-paynote"></p>')}
    ${sec('r-chart', 'Chart tracking', '<div class="row"><label class="side"><span>UPC ' + tip('UPC-A (12 digits) or EAN-13. Billboard counts sales through Luminate.') + '</span><input id="f-upc" inputmode="numeric" autocomplete="off" placeholder="036000291452"><span class="field-msg" id="f-upcmsg" role="status"></span></label><div class="ready" id="f-ready" role="status"></div></div>'
      + '<div id="isrcbox" class="mt"><h3 style="margin:0">ISRC for each song ' + tip('Format CC-XXX-YY-NNNNN, with or without dashes. Every song needs its own ISRC, registered with Luminate.') + '</h3><div id="isrcs"></div></div>', { sum: '' })}
    ${sec('r-songs', 'Songs', '<div class="drop" id="drop"><span>Drop songs (WAV, MP3, FLAC) or the <b>Export for release</b> zip here</span><button class="sm" id="pick">Choose files</button>' + tip('Songs play in file-name order, so start names with 01, 02… The zip from Export for release in the app (Artist - Album (date).zip) fills in everything: numbered songs, the cover and the 3D CD case the Store shows.', 'r') + '<input type="file" id="fileinput" multiple hidden></div><ul class="files" id="files"></ul><div class="msg" id="umsg"></div>')}
    ${sec('r-cover', 'Cover', '<div class="cover"><img id="cv-img" alt="" hidden><div class="ph" id="cv-ph"></div><div><div id="cv-name" class="small"></div><div class="inline mt"><button class="sm" id="cv-pick">Choose cover</button><button class="sm danger" id="cv-rm">Remove</button><input type="file" id="cv-file" accept="image/jpeg,image/png,image/webp" hidden></div></div></div>')}
    ${sec('r-kit', 'CD kit', '<div id="kitinfo" class="small"></div><div class="inline mt"><button class="sm" id="kit-pick">Choose the 3D CD (.glb or kit files)</button>' + tip('In the app, use Export for release: its zip, its .glb, or the 3D CD folder sets the CD case the Store shows. You can also drop them on Songs.') + '</div>')}
    <div class="savebar"><button class="primary" id="save">Save release</button><span class="faint small" id="minted"></span><div class="msg" id="emsg"></div></div>
  </div></section>
<!-- ======== Artists ======== -->
<section class="page" data-page="artists" hidden>
  <div id="ar-list">${head('Artists', 'Artist profiles, their pages, and which releases belong to them.', '<button class="sm" id="ar-refresh">' + I('refresh', 16) + ' Refresh</button>')}
    <div class="note off" id="ar-na" hidden></div>
    <div id="ar-body"><div class="tools"><input type="search" id="ar-q" placeholder="Search artist, username or release" aria-label="Search artists" autocomplete="off"></div>
      <section class="card"><div class="card-h"><h2>Artist profiles</h2><span class="faint small" id="ar-count"></span></div><div id="ar-rows"><p class="faint">Loading…</p></div></section>
      ${sec('ar-unl', 'Names with no profile', '<p class="hint" style="margin-top:0">Releases whose artist is linked to nobody. Type the username to link them.</p><div id="ar-unl"></div><div class="msg" id="ar-umsg"></div>', { open: true })}</div></div>
  <div id="ar-edit" hidden><div class="edit-h"><button class="sm" id="ae-back">${I('chevL', 16)} All artists</button><div class="av big" id="ae-av"></div><h1 id="ae-title"></h1><a class="btn sm" id="ae-view" target="_blank" rel="noopener">${I('ext', 16)} Artist profile</a><div class="sub-t" id="ae-sub"></div></div>
    ${sec('a-prof', 'Profile and name', '<label class="switch"><input type="checkbox" id="ae-on"> Artist profile ' + tip('On: they have an Artist profile and their own CD Player. Off: they keep their social profile; the Artist profile and CD Player are hidden.') + '</label><div class="msg" id="ae-onmsg"></div>'
      + '<div class="facts mt" id="ae-rule"></div><div class="inline"><input id="ae-name" placeholder="Artist name" autocomplete="off" aria-label="Artist name"><button class="primary sm" id="ae-nsave">Change name</button><button class="sm" id="ae-unlock">Allow a change now (support ticket)</button>' + tip('An artist can change their artist name once a year. A support ticket can allow one more change now.', 'r') + '</div><div class="msg" id="ae-nmsg"></div>', { open: true })}
    ${sec('a-page', 'Page', '<label><span>Tagline <span class="faint" id="ae-tagn"></span></span><input id="ae-tag" maxlength="120" placeholder="One line under their name" autocomplete="off"></label>'
      + '<div class="row mt"><label>Accent colour<span class="inline"><input type="color" id="ae-acc" value="#78bcff"><span class="faint small" id="ae-accv" style="text-transform:none;letter-spacing:0;font-weight:400">None</span><button class="sm" id="ae-accx">No accent</button></span></label><label>Featured release<select id="ae-feat"></select></label></div>'
      + '<div class="inline mt" style="gap:16px"><span class="small faint">Sections:</span><label class="check"><input type="checkbox" id="ae-s-latest"> Latest release</label><label class="check"><input type="checkbox" id="ae-s-top"> Top songs</label><label class="check"><input type="checkbox" id="ae-s-albums"> Albums, Singles &amp; EPs</label><label class="check"><input type="checkbox" id="ae-s-cds"> CDs</label><label class="check"><input type="checkbox" id="ae-s-about"> About</label></div>')}
    ${sec('a-about', 'Picture, bio and links', '<p class="hint" style="margin-top:0">The Artist profile has its own picture, bio and links. Their Social profile keeps its own: editing one never changes the other.</p><div class="inline"><div class="av big" id="ae-pav"></div><button class="sm" id="ae-apick">Choose picture</button><button class="sm danger" id="ae-arm">Remove</button><input type="file" id="ae-afile" accept="image/webp,image/jpeg,image/png" hidden>' + tip('WebP, JPG or PNG, under 1 MB. It shows round.') + '</div><div class="msg" id="ae-amsg"></div>'
      + '<label class="mt"><span>Bio <span class="faint" id="ae-bion"></span></span><textarea id="ae-bio" maxlength="160" rows="3" autocomplete="off"></textarea></label>'
      + '<div class="row mt"><label>From<input id="ae-loc" maxlength="30" autocomplete="off"></label><label>Website<input id="ae-web" maxlength="100" placeholder="https://" autocomplete="off"></label></div>'
      + '<div class="row mt"><label>Instagram<input id="ae-ig" maxlength="80" placeholder="@name" autocomplete="off"></label><label>TikTok<input id="ae-tt" maxlength="80" placeholder="@name" autocomplete="off"></label></div>')}
    ${sec('a-hero', 'Hero picture', '<div class="hero" id="ae-hero"><span id="ae-herot">No picture</span></div><div class="inline mt"><button class="sm" id="ae-hpick">Choose picture</button><button class="sm danger" id="ae-hrm">Remove</button><input type="file" id="ae-hfile" accept="image/webp,image/jpeg,image/png" hidden>' + tip('WebP, JPG or PNG, under 3 MB. Wide pictures work best.') + '</div>'
      + '<label class="mt"><span>Focus (what stays in view) <span class="faint" id="ae-posv"></span></span><input type="range" id="ae-pos" min="0" max="100" value="50"></label><div class="msg" id="ae-hmsg"></div>')}
    ${sec('a-top', 'Top songs', '<div id="ae-top"></div><div class="inline mt"><select id="ae-song" aria-label="Song to add"></select><button class="sm" id="ae-add">Add song</button>' + tip('Up to 10, in this order. Leave the list empty to pick their most played songs automatically.', 'r') + '</div>')}
    ${sec('a-bg', 'CD Player background', '<div class="inline"><div class="seg" id="ae-bgk" role="group" aria-label="Background kind"><button data-k="color">Colour</button><button data-k="gradient">Gradient</button><button data-k="image">Picture</button></div>'
      + '<span class="inline" id="ae-bgc"><input type="color" id="ae-c1" value="#11161e" aria-label="Colour"><input type="color" id="ae-c2" value="#3a4a66" aria-label="Second colour"></span><span class="inline" id="ae-bgi"><button class="sm" id="ae-bpick">Choose picture</button><button class="sm danger" id="ae-brm">Remove</button><input type="file" id="ae-bfile" accept="image/webp,image/jpeg,image/png" hidden></span><div class="swatch" id="ae-sw"><i></i></div></div><div class="msg" id="ae-bmsg"></div>')}
    ${sec('a-rels', 'Releases', '<div id="ae-rels"></div><div class="inline mt"><button class="sm danger" id="ae-unlink">Unlink selected</button></div>'
      + '<div class="sub"><h3>Link more releases</h3><input type="search" id="ae-lq" placeholder="Search releases" aria-label="Search releases to link" autocomplete="off" style="margin-bottom:6px"><div class="picklist" id="ae-others"></div><div class="inline mt"><button class="primary sm" id="ae-link">Link selected</button></div></div><div class="msg" id="ae-rmsg"></div>')}
    <div class="savebar"><button class="primary" id="ae-save">Save Artist profile</button><span class="faint small">Saves Picture, bio and links, Page, Hero focus, Top songs and CD Player background.</span><div class="msg" id="ae-msg"></div></div>
  </div></section>
<!-- ======== Partners ======== -->
<section class="page" data-page="storage" hidden>${head('Cloud storage', 'Who uses how much of the cloud, biggest first: songs and files, library list and edits, against each account\'s plan.', '<button class="sm" id="st-refresh">' + I('refresh', 16) + ' Refresh</button>')}
  <section class="card"><div class="card-h"><h2>By account</h2><span class="faint small" id="st-sum"></span></div><div id="st-rows"><p class="faint">Loading…</p></div></section></section>
<section class="page" data-page="partners" hidden>${head('Partners', 'A Partner can put music in the Music Store without artist verification. Each publish needs their recent sign-in and PIN. Taking a release down hides it from the Store; the creator cannot put it back.', '<button class="sm" id="pt-refresh">' + I('refresh', 16) + ' Refresh</button>')}
  <div class="note off" id="pt-na" hidden></div>
  <section class="card"><div class="card-h"><h2>Applications</h2><span class="faint small" id="pa-count"></span></div><p class="hint" style="margin-top:0">Accounts on the Artist plan or higher can apply on the Music Store for Artists site.</p><div id="pa-rows"><p class="faint">Loading…</p></div><div class="msg" id="pa-msg"></div></section>
  <section class="card"><div class="card-h"><h2>Make a partner</h2></div><div class="inline"><input id="pt-handle" placeholder="Username (without @)" autocomplete="off" aria-label="Username of the account"><input id="pt-note" placeholder="Note (optional)" maxlength="200" autocomplete="off" aria-label="Note"><button class="primary sm" id="pt-grant">Make partner</button></div><div class="msg" id="pt-gmsg"></div></section>
  <section class="card"><div class="card-h"><h2>Partners</h2><span class="faint small" id="pt-count"></span></div><div id="pt-rows"><p class="faint">Loading…</p></div><div class="msg" id="pt-msg"></div></section>
</section>
<!-- ======== Store front ======== -->
<section class="page" data-page="store" hidden>${head('Store front', 'The top of the Music Store in the app. The preview is drawn the way the app draws it. Leave a box empty to use the default.')}
  ${sec('sf-prev', 'Preview and banner', '<div class="sf-bar"><select id="sf-w" aria-label="Preview at"><option value="900">Small window (900 px)</option><option value="1300" selected>Typical window (1300 px)</option><option value="1650">Full HD (1650 px)</option></select><label class="check small"><input type="checkbox" id="sf-guides"> Safe area</label><span class="grow"></span><button class="sm" id="sf-pick">Choose banner image</button><button class="sm" id="sf-rm" hidden>Remove image</button><input type="file" id="sf-file" accept="image/jpeg,image/png,image/webp" hidden></div>'
    + '<div class="sf-scale" id="sf-scale"><div class="sf-page" id="sf-page"><h1 id="pv-ptitle"></h1><p class="pv-psub" id="pv-psub"></p><section class="pv-hero" id="pv-hero"><i class="pv-shade" id="pv-shade"></i><div class="pv-txt" id="pv-txt"><small id="pv-kick"></small><h2 id="pv-title"></h2><p id="pv-sub"></p><span class="pv-btn" id="pv-btn"></span></div><span class="pv-safe" id="pv-safe" hidden></span></section></div></div><div class="msg" id="smsg3"></div>'
    + sec('sf-guide', 'Banner image guide', '<div class="sf-spec"><ul><li><b>3000 × 600 px</b> (5 : 1). JPG, PNG or WebP, under 6 MB.</li><li>Keep faces, logos and text inside the <b>middle 2200 × 440</b>: the edges are cut off in narrow windows, the top and bottom in very wide ones.</li><li>The words sit <b>bottom-left</b> (or centered). Keep the bottom-left <b>1200 × 380</b> calm.</li><li>No image: the banner release cover is used, cropped the same way.</li></ul><div><img id="sf-tplimg" alt="Template: safe area, text zone and example text at their real size and place"><button class="sm" id="sf-tpl">Download the template</button></div></div>', { flat: true, sum: '3000 × 600, keep the middle clear' }), { open: true })}
  ${sec('sf-words', 'Words and button', '<div class="row"><label>Page title<input id="s-ptitle" placeholder="Music Store"></label><label>Page subtitle<input id="s-psub" placeholder="New releases from artists on Compass."></label></div>'
    + '<div class="row mt"><label>Banner release (what the button opens)<select id="s-feat"></select></label><label>Small label<input id="s-kicker" placeholder="New release"></label></div>'
    + '<div class="row3 mt"><label>Banner title<input id="s-title" placeholder="The release title"></label><label>Banner line<input id="s-sub" placeholder="The artist"></label><label>Button<input id="s-btn" placeholder="View album"></label></div>'
    + '<div class="row3 mt"><label><span>Darkening <span class="faint" id="s-shadev"></span></span><input id="s-shade" type="range" min="0" max="100" value="75"></label><label class="side">Words<select id="s-ink"><option value="light">White</option><option value="dark">Black</option></select></label><label class="side">Place words<select id="s-align"><option value="left">Bottom left</option><option value="center">Bottom center</option></select></label></div>'
    + '<div class="inline mt"><button class="primary" id="s-save">Save Store front</button></div><div class="msg" id="smsg2"></div>', { open: true })}</section>
<!-- ======== Codes ======== -->
<section class="page" data-page="codes" hidden>${head('Codes', 'One-time codes for QR cards and wholesale. Each code unlocks one verified copy, once. Codes are shown only when made (the server keeps just a fingerprint of each), so download them then.')}
  <section class="card"><div class="row4"><label>Release<select id="c-rel"></select></label><label class="side">How many<input id="c-n" type="number" min="1" max="1000" value="25"></label><label>Batch name<input id="c-batch" placeholder="Meet and greet, May 2027"></label></div>
    <div class="inline mt"><button class="primary" id="mk">Make codes</button><button class="sm" id="dl" hidden>Download as CSV</button></div><div class="msg" id="c-msg"></div><pre id="codes" hidden></pre></section>
  ${sec('cb', 'Batches', '<div class="inline" style="justify-content:flex-end;margin-bottom:6px"><button class="sm" id="cb-refresh">Refresh</button></div><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Release</th><th>Batch</th><th>Made</th><th>Used</th><th>Last used</th></tr></thead><tbody id="cb-rows"></tbody></table></div>', { open: true })}
  ${sec('cp', 'Wholesale code packs', '<div class="inline" style="justify-content:flex-end;margin-bottom:6px"><button class="sm" id="cp-refresh">Refresh</button></div><div class="msg" id="cp-msg"></div><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Release</th><th>Held by</th><th>Made by</th><th>Codes</th><th>Used</th><th>Status</th><th></th></tr></thead><tbody id="cp-rows"></tbody></table></div><p class="faint small" style="margin:8px 0 0">Artists make packs for their releases and download the printable sheets. The codes are shown only to the account that holds a pack, never here. Voiding a pack cancels its unused codes; copies already redeemed stay.</p>', { open: true })}</section>
<!-- ======== Accounts ======== -->
<section class="page" data-page="accounts" hidden>${head('Accounts', 'Find someone to change their username, give or take back albums, and set their cloud plan. Their files stay private: this site never opens them.')}
  <section class="card"><div class="inline"><input id="a-q" placeholder="@username, account ID or email" autocomplete="off" aria-label="Find an account"><button class="primary sm" id="a-find">Find</button><button class="sm" id="a-all">All accounts</button></div><div class="msg" id="amsg"></div>
    <div id="a-list" hidden><div class="inline" style="margin:8px 0"><input id="a-filter" placeholder="Filter by name, username or email" autocomplete="off" aria-label="Filter accounts"><span class="faint small" id="a-count"></span></div><div class="acc-tbl"><table class="t click stack"><thead><tr><th>Account</th><th>Email</th><th>Cloud plan</th><th>Used</th><th>Last sync</th></tr></thead><tbody id="a-rows"></tbody></table></div></div></section>
  <section class="card" id="a-view" hidden>
      <div class="acct-h"><b id="a-who"></b><span class="faint" id="a-mail"></span><code id="a-uid"></code></div><div class="faint small" id="a-roles"></div>
      ${sec('ac-albums', 'Albums', '<div id="a-toks"></div><div class="inline mt"><select id="a-rel" aria-label="Album to give"></select><button class="sm" id="a-give">Give album</button></div><div class="msg" id="a-tmsg"></div>', { flat: true, open: true })}
      ${sec('ac-plan', 'Plan and cloud space', '<div class="row3"><label>Plan<select id="a-plan"><option value="trial">Free trial (5 GB, 1 week, starts over)</option><option value="listener">Listener (100 GB)</option><option value="artist">Artist (500 GB)</option><option value="producer">Producer (1 TB)</option><option value="collective">Collective (3 TB)</option><option value="label">Label (10 TB)</option><option value="supporter">Supporter (500 GB, always; Artist level)</option><option value="custom">Custom (Artist level)</option></select></label><label class="side">Storage (GB)<input id="a-gb" type="number" min="1" step="1"></label><label class="side">Ends (empty = never)<input id="a-until" type="date"></label></div>'
        + '<label class="mt">Note<input id="a-note" placeholder="early supporter"></label><div class="inline mt"><button class="primary sm" id="a-plan-save">Save plan</button><span class="faint small" id="a-plan-now"></span></div><div class="msg" id="a-pmsg"></div>'
        + '<label class="inline mt"><input type="checkbox" id="a-pro"> Music Player Pro (bought or subscribed): removes the sync restrictions. The cloud space of the plan still applies.</label><div class="msg" id="a-promsg"></div>', { flat: true })}
      ${sec('ac-drawer', 'Content Drawer in the cloud', '<div class="faint small" id="a-dr-rule"></div><div class="faint small" id="a-dr-sum"></div><div id="a-dr-list"></div><div class="msg" id="a-dr-msg"></div>', { flat: true })}
      ${sec('ac-sends', 'Send to phone', '<p class="hint" style="margin-top:0">Songs this person sent from the app to their phone, waiting to be downloaded. They are kept 7 days, then deleted. Nothing here counts against cloud storage.</p><div id="a-sends" class="faint small">Looking…</div><div class="inline mt"><button class="sm" id="a-sends-clear">Clear pending sends</button><span class="msg" id="a-sends-msg" role="status"></span></div>')}
      ${sec('ac-name', 'Username', '<div class="inline"><input id="a-name" placeholder="new username" autocomplete="off" aria-label="New username"><button class="sm" id="a-rename">Change username</button></div><div class="msg" id="a-nmsg"></div>', { flat: true })}</section></section>
<!-- ======== Profiles ======== -->
<section class="page" data-page="profiles" hidden>${head('Profiles', 'Compass profiles: verify people and artists (a green badge in the apps) and change usernames. Founders have a red badge.')}
  ${sec('pf-fd', 'Founders', '<p class="hint" style="margin-top:0">These accounts show the red Founder of Compass badge everywhere (and not the green one). The list is fixed in the server code (FOUNDERS in src/profiles.js), so it cannot be changed here.</p><div id="pf-founders"><span class="faint small">Loading…</span></div>', { sum: 'Read-only' })}
  <section class="card"><div class="inline"><input type="search" id="pf-q" placeholder="@username, name, artist or account ID" autocomplete="off" aria-label="Search profiles"><label class="check"><input type="checkbox" id="pf-ver"> Verified</label><button class="primary sm" id="pf-find">Search</button></div><div class="msg" id="pf-msg"></div>
    <div class="acc-tbl free" style="margin-top:8px"><table class="t stack"><thead><tr><th>Profile</th><th>Artist</th><th>Joined</th><th>Verified</th><th></th></tr></thead><tbody id="pf-rows"></tbody></table></div><div class="more"><button class="sm" id="pf-more" hidden>Load more</button></div></section>
  ${sec('pf-rn', 'Change a username', '<div class="inline"><input id="pf-from" placeholder="current @username" autocomplete="off" aria-label="Current username"><input id="pf-to" placeholder="new @username" autocomplete="off" aria-label="New username"><button class="primary sm" id="pf-rename">Change</button>' + tip('Any username, reserved ones too. The old one is freed at once.', 'r') + '</div><div class="msg" id="pf-rmsg"></div>')}
  ${sec('pf-res', 'Reserved names', '<div class="chips" id="r-list"><span class="faint small">Loading…</span></div>'
    + '<div class="inline"><input id="r-add" placeholder="names to hold, e.g. drake, kendricklamar" autocomplete="off" aria-label="Names to hold"><button class="sm" id="r-hold">Hold</button>' + tip('Names held by your account, so nobody else can take them. Give one to someone, or let it go so anyone can claim it.', 'r') + '</div>'
    + '<div class="inline mt"><input id="r-name" placeholder="name" autocomplete="off" aria-label="Name to give"><input id="r-to" placeholder="give to: @username, account ID or email" autocomplete="off" aria-label="Give to"><button class="sm" id="r-give">Give name</button></div><div class="msg" id="rmsg"></div>')}
  ${sec('pf-reset', 'Reset all profiles', '<p class="hint" style="margin-top:0">Deletes every profile (name, username, roles, picture, theme) and frees every username except your @sxteenways. Cloud files, plans and library lists stay. Everyone picks a username again in Compass Music Player. This cannot be undone.</p>'
    + '<div class="inline"><input id="z-ok" placeholder="type RESET" autocomplete="off" aria-label="Type RESET to confirm"><button class="sm danger" id="z-go">Reset all profiles</button></div><div class="msg" id="z-msg"></div>', { sum: 'Cannot be undone' })}</section>
<!-- ======== Posts (bh-feed-earth) ======== -->
<section class="page" data-page="posts" hidden>${head('Posts', 'Posts in the Feed. Take one down and nobody sees it anywhere, its author included; put it back and it is as it was. Song posts: the file the post plays, the private original of a big song, and uploads never posted.')}
  <section class="card"><div class="inline"><input type="search" id="po-q" placeholder="words in the post, or its ID" autocomplete="off" aria-label="Search posts"><input id="po-h" placeholder="@username" autocomplete="off" aria-label="By username"><label class="check"><input type="checkbox" id="po-songs"> Songs only</label><label class="check"><input type="checkbox" id="po-rm"> Taken down</label><button class="primary sm" id="po-find">Search</button></div><div class="msg" id="po-msg"></div>
    <div class="acc-tbl free" style="margin-top:8px"><table class="t stack"><thead><tr><th>Post</th><th>When</th><th>Song</th><th>Status</th><th></th></tr></thead><tbody id="po-rows"></tbody></table></div><div class="more"><button class="sm" id="po-more" hidden>Load more</button></div></section>
  ${sec('sg', 'Song files and storage', '<p class="hint" style="margin-top:0">Songs over 20 MB are posted as an MP3 the post plays, with the untouched file kept privately as the original (listeners who may download it choose one). Remove an original and the post keeps playing; remove the song and the post stays without it.</p><div id="sg-tot" class="note" style="margin:0 0 10px"></div>'
    + '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>Song</th><th>Plays (file)</th><th>Original</th><th>Downloads</th><th></th></tr></thead><tbody id="sg-rows"></tbody></table></div><div class="more"><button class="sm" id="sg-more" hidden>Load more</button></div>'
    + '<h3 style="margin:18px 0 4px;font-size:17px">Uploads never posted</h3><p class="hint">They go by themselves a day after the upload started.</p><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Upload</th><th>By</th><th>Size</th><th>Started</th><th></th></tr></thead><tbody id="sg-up"></tbody></table></div><div class="msg" id="sg-msg"></div>', { open: true })}</section>
<section class="page" data-page="stream" hidden>${head('The Stream', 'The Stream replaces the Social tab. Compass Picks, the cut Compass keeps from tips, the tips ledger, and moderation for timed comments, quotes and Trending tags.')}
  ${sec('st-picks', 'Compass Picks', '<p class="hint" style="margin-top:0">Posts you pick show in the Compass Picks tab of the Feed with your note. Find the post ID in Posts.</p><div class="inline"><input id="st-pid" placeholder="Post ID (16 characters)" autocomplete="off" aria-label="Post ID"><input id="st-pnote" placeholder="Short note (up to 140 characters)" maxlength="140" aria-label="Note"><button class="primary sm" id="st-padd">Add or change</button></div><div class="msg" id="st-pmsg"></div>'
    + '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>Post</th><th>Note</th><th></th></tr></thead><tbody id="st-prows"></tbody></table></div>', { open: true })}
  ${sec('st-cuts', 'Tips: what Compass keeps', '<p class="hint" style="margin-top:0">Stripe takes its processing fee first. Compass keeps this percentage of what is left. The lower one applies to artists on the Artist plan or any paid storage plan.</p><div class="inline"><label class="check">Not subscribed (%) <input id="st-free" type="number" min="0" max="50" step="0.5" style="width:90px" aria-label="Cut for artists without a plan"></label><label class="check">Subscribed (%) <input id="st-paid" type="number" min="0" max="50" step="0.5" style="width:90px" aria-label="Cut for artists with a plan"></label><button class="primary sm" id="st-csave">Save</button></div><div class="msg" id="st-cmsg"></div>'
    + '<h3 style="margin:14px 0 4px;font-size:17px">Pause tips for an account</h3><div class="inline"><input id="st-ph" placeholder="@username" autocomplete="off" aria-label="Username"><button class="sm danger" id="st-pause">Pause tips</button><button class="sm" id="st-resume">Resume</button></div><div class="msg" id="st-pamsg"></div><div id="st-paused" class="hint"></div>', { open: true })}
  ${sec('st-tips', 'Tips ledger', '<div class="inline"><input type="search" id="st-tq" placeholder="Artist @username or name" autocomplete="off" aria-label="Search by artist"><select id="st-ts" aria-label="Status"><option value="">All</option><option value="paid">Paid</option><option value="refunded">Refunded</option><option value="disputed">Disputed</option></select><button class="primary sm" id="st-tfind">Search</button></div><div id="st-tot" class="note" style="margin:8px 0"></div><div class="msg" id="st-tmsg"></div>'
    + '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>Artist</th><th>From</th><th>Gross</th><th>Stripe fee</th><th>Compass cut</th><th>Artist net</th><th>Status</th><th>When</th></tr></thead><tbody id="st-trows"></tbody></table></div><div class="more"><button class="sm" id="st-tmore" hidden>Load more</button></div>', { open: true })}
  ${sec('st-com', 'Timed comments', '<div class="inline"><input type="search" id="st-cq" placeholder="@username or words" autocomplete="off" aria-label="Search comments"><button class="primary sm" id="st-cfind">Search</button></div><div class="msg" id="st-cmsg2"></div><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Comment</th><th>At</th><th>Status</th><th></th></tr></thead><tbody id="st-crows"></tbody></table></div>')}
  ${sec('st-comm', 'Communities', '<p class="hint" style="margin-top:0">Public groups. Take one down and nobody finds it; put it back and it is as it was. Open one to remove a member or a post.</p><div class="inline"><input type="search" id="cm-q" placeholder="Name, @owner or slug" autocomplete="off" aria-label="Search communities"><label class="check"><input type="checkbox" id="cm-rm"> Taken down</label><button class="primary sm" id="cm-find">Search</button></div><div class="msg" id="cm-msg"></div>'
    + '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>Community</th><th>Members</th><th>Status</th><th></th></tr></thead><tbody id="cm-rows"></tbody></table></div><div id="cm-open"></div>')}
  ${sec('st-quo', 'Quote posts', '<p class="hint" style="margin-top:0">Take a quote down with Take down; it disappears everywhere.</p><div class="msg" id="st-qmsg"></div><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Quote</th><th>Post</th><th></th></tr></thead><tbody id="st-qrows"></tbody></table></div>')}
  ${sec('st-tag', 'Trending tags', '<p class="hint" style="margin-top:0">Hide a hashtag and it leaves Trending. Posts that use it stay.</p><div class="inline"><input id="st-tagin" placeholder="#tag" autocomplete="off" aria-label="Hashtag"><button class="sm danger" id="st-thide">Hide tag</button></div><div class="msg" id="st-gmsg"></div><div id="st-tags"></div>')}
</section>
<!-- ======== Reports ======== -->
<section class="page" data-page="reports" hidden>${head('Reports', 'Messages people reported. Only what the reporter chose to send is shown.', '<div class="seg" id="rp-st" role="group" aria-label="Show"><button data-s="open" class="on">Open</button><button data-s="done">Resolved</button><button data-s="all">All</button></div>')}
  <section class="card"><div id="rp-list"><p class="faint">Loading…</p></div><div class="msg" id="rp-msg"></div></section></section>
<!-- ======== Messages (bh-web-messages) ======== -->
<section class="page" data-page="messages" hidden>${head('Messages', 'Counts and tools for Messages. Chats are end-to-end encrypted: the server and this panel never see what people write. Public channels are the exception: they are not encrypted, so they can be read and taken down here.', '<button class="sm" id="ms-refresh">Refresh</button>')}
  <div class="tiles" id="ms-tiles"></div>
  <section class="card"><h2 style="margin:0 0 4px;font-size:17px">Messages per day <span class="faint" style="font-weight:400;font-size:14px">last 14 days, all chats (counted, never read)</span></h2><div class="ms-bars" id="ms-days"></div></section>
  ${sec('ms-store', 'Storage used by chat files', '<p class="hint" style="margin-top:0">Files sent in chats are end-to-end encrypted, count against nobody\'s cloud storage and are deleted a week after they were sent (chat photos stay). Each person can have at most 2 GB of chat files that haven\'t expired.</p><div id="ms-storage"></div>', { open: true })}
  ${sec('ms-chan', 'Public channels', '<p class="hint" style="margin-top:0">Public channels are not end-to-end encrypted (anyone can join them by @username), so their posts can be read here. Taking one down deletes it with its posts, files and members, and can\'t be undone.</p><div class="inline"><input id="ms-cq" placeholder="Search by name or @username" autocomplete="off" aria-label="Search public channels"><button class="sm" id="ms-cgo">Search</button></div><div class="acc-tbl free" style="margin-top:8px"><table class="t stack"><thead><tr><th>Channel</th><th>Owner</th><th>Subscribers</th><th>Posts</th><th>Made</th><th></th></tr></thead><tbody id="ms-crows"></tbody></table></div><div id="ms-cview"></div><div class="msg" id="ms-cmsg"></div>', { open: true })}
  ${sec('ms-ban', 'Banned from Messages', '<p class="hint" style="margin-top:0">A banned account can still read and leave its chats and delete its own messages, but can\'t send messages, start or join chats or send files. Message reports are on the <a href="#/reports">Reports</a> page.</p><div class="inline"><input id="ms-bwho" placeholder="@username or account ID" autocomplete="off" aria-label="Account to ban"><input id="ms-bwhy" placeholder="Reason (only admins see it)" autocomplete="off" aria-label="Reason"><button class="sm danger" id="ms-bgo">Ban from Messages</button></div><div id="ms-bans" style="margin-top:8px"></div><div class="msg" id="ms-bmsg"></div>', { open: true })}
</section>
<!-- ======== Activity (bh-presence) ======== -->
<section class="page" data-page="presence" hidden>${head('Activity', 'Activity status on Social profiles: who is in the app, what they are doing and the project and song they allow. Hidden activity is never stored. Clear erases what is stored for a person; Force hide switches their activity off and they cannot switch it back on.', '<button class="sm" id="pe-refresh">Refresh</button>')}
  <div class="tiles" id="pe-tiles"></div>
  <section class="card"><div class="inline"><input type="search" id="pe-q" placeholder="@username, name or account ID (empty: who is online)" autocomplete="off" aria-label="Search activity"><button class="primary sm" id="pe-find">Search</button></div><div class="msg" id="pe-msg"></div>
    <div class="acc-tbl free" style="margin-top:8px"><table class="t stack"><thead><tr><th>Person</th><th>Status</th><th>Doing</th><th>Project and song</th><th></th></tr></thead><tbody id="pe-rows"></tbody></table></div></section>
</section>
<!-- ======== Calls (bh-calls) ======== -->
<section class="page" data-page="calls" hidden>${head('Calls', 'Voice and video calls between two people in a chat. This page shows who called whom, when, how long and how it ended. It never shows what was said or shown: the media goes device to device and the signaling is end-to-end encrypted.', '<button class="sm" id="cl-refresh">Refresh</button>')}
  <div class="tiles" id="cl-tiles"></div>
  <section class="card"><div class="inline"><input type="search" id="cl-q" placeholder="@username or account ID (empty: everyone)" autocomplete="off" aria-label="Search calls by account"><button class="primary sm" id="cl-find">Search</button></div><div class="msg" id="cl-msg"></div></section>
  ${sec('cl-act', 'Calls going now', '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>From</th><th>To</th><th>Kind</th><th>State</th><th>Started</th></tr></thead><tbody id="cl-act"></tbody></table></div>', { open: true })}
  ${sec('cl-acc', 'Busiest accounts, last 30 days', '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>Account</th><th>Placed</th><th>Received</th><th>Time on calls</th><th></th></tr></thead><tbody id="cl-acc"></tbody></table></div>', { open: true })}
  ${sec('cl-rec', 'Newest calls', '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>From</th><th>To</th><th>Kind</th><th>How it ended</th><th>Length</th><th>When</th></tr></thead><tbody id="cl-rec"></tbody></table></div>', { open: true })}
</section>
<!-- ======== Collaboration (bh-collab) ======== -->
<section class="page" data-page="collab" hidden>${head('Collaboration', 'Group projects: the projects that have collaborators, who is in them and with what role, waiting invites, and how much each collaborator has contributed. File contents and the project areas are never shown here.', '<button class="sm" id="co-refresh">Refresh</button>')}
  <section class="card" id="co-switch"><h2 style="margin:0 0 6px;font-size:17px">Collaboration is <b id="co-state">...</b></h2><p class="hint" style="margin-top:0">Switching it off stops every collaboration route for everyone at once (people keep their own projects and files). Use it if something goes wrong.</p><button class="sm" id="co-toggle">Switch off</button><div class="msg" id="co-smsg"></div></section>
  <div class="acc-tbl free" style="margin-top:12px"><table class="t stack"><thead><tr><th>Project</th><th>Owner</th><th>Members</th><th>Invites open</th><th>Contributions</th><th>Waiting</th><th>Storage used</th><th></th></tr></thead><tbody id="co-rows"></tbody></table></div>
  <div id="co-view"></div><div class="msg" id="co-msg"></div>
</section>
<!-- ======== Sales ======== -->
<section class="page" data-page="sales" hidden>${head('Sales &amp; charts', 'A sale counts for the charts in the Luminate tracking week (Friday 00:00 to Thursday 23:59, US Eastern) in which the buyer opens the album, if it was paid with a US billing address and not refunded. Free claims, card codes and gifts never count.')}
  ${sec('sl-pay', 'Checkout', '<div class="note" id="paystate" style="margin:0"></div>')}
  <section class="card" id="sales"><div class="inline"><select id="sl-rel" aria-label="Album"></select><select id="sl-week" aria-label="Tracking week"></select><button class="sm" id="sl-load">Show</button><button class="primary sm" id="sl-report">Weekly report (CSV)</button></div>
    <div class="totals" id="sl-totals"></div><div class="hint" id="sl-ex"></div>
    <div class="acc-tbl" style="margin-top:8px"><table class="t stack"><thead><tr><th>Bought (US Eastern)</th><th>Album</th><th>Price</th><th>Billing</th><th>Opened</th><th>Status</th></tr></thead><tbody id="sl-rows"></tbody></table></div><div class="msg" id="sl-msg"></div></section></section>
<!-- ======== Logs ======== -->
<section class="page" data-page="logs" hidden>${head('Logs', 'Errors the apps report, newest first. Tap a detail to see all of it.')}
  <section class="card"><div class="inline"><select id="lg-app" aria-label="App"><option value="">Every app</option></select><input type="search" id="lg-q" placeholder="Search what, details or account ID" autocomplete="off" aria-label="Search logs"><button class="primary sm" id="lg-go">Search</button></div><div class="msg" id="lg-msg"></div>
    <div class="acc-tbl free" style="margin-top:8px"><table class="t stack"><thead><tr><th>When</th><th>App</th><th>What</th><th>Details</th><th>Account</th></tr></thead><tbody id="lg-rows"></tbody></table></div><div class="more"><button class="sm" id="lg-more" hidden>Load older</button></div></section></section>
<!-- ======== Audit ======== -->
<section class="page" data-page="audit" hidden>${head('Audit', 'What admins changed on this site, newest first.')}
  <section class="card"><div class="msg" id="au-msg"></div><div class="acc-tbl free"><table class="t stack"><thead><tr><th>When</th><th>Admin</th><th>What</th><th>On</th><th>Details</th></tr></thead><tbody id="au-rows"></tbody></table></div><div class="more"><button class="sm" id="au-more" hidden>Load older</button></div></section></section>
<!-- ======== Settings ======== -->
<section class="page" data-page="settings" hidden>${head('Settings', 'How this server is set up. Read only: change these in Cloudflare (Workers › compass-tokens › Settings).')}
  ${sec('st-svc', 'Payments and services', '<div class="kv" id="st-svc-b"></div>', { open: true })}
  ${sec('st-keys', 'Sign-in and keys', '<div class="kv" id="st-keys-b"></div>')}
  ${sec('st-db', 'Database and admins', '<div class="kv" id="st-db-b"></div>')}
  <div class="msg" id="st-msg"></div></section>
</main></div>
${dev ? '' : '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>'}<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js" defer></script>
<script>
${SHARED}
const CFG = ${JSON.stringify(cfg)}, DEV = ${dev ? 'true' : 'false'}, ICONS = ${JSON.stringify(P)};
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)]; let cur = null, rels = [], lastCodes = [], codeRel = '', folders = [], foldersOn = true;
/* sign-in: Google through Firebase; in local tests only (the Worker runs with DEV_AUTH=1), a dev:<uid>:<email> token the Worker accepts */
let auth;
if (DEV) {
  const L = [], mk = u => u && u.uid ? { uid: u.uid, email: u.email, getIdToken: async () => 'dev:' + u.uid + ':' + u.email } : null; let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem('cpDevUser') || 'null'); } catch (e) { }
  auth = { currentUser: mk(saved), onAuthStateChanged(f) { L.push(f); setTimeout(() => f(auth.currentUser), 0); },
    signOut() { try { sessionStorage.removeItem('cpDevUser'); } catch (e) { } auth.currentUser = null; L.forEach(f => f(null)); return Promise.resolve(); },
    devSignIn(uid, email) { const u = { uid: uid, email: email }; try { sessionStorage.setItem('cpDevUser', JSON.stringify(u)); } catch (e) { } auth.currentUser = mk(u); L.forEach(f => f(auth.currentUser)); } };
} else { firebase.initializeApp(CFG); auth = firebase.auth(); }
const api = async (path, opt = {}) => { const t = await auth.currentUser.getIdToken(); const r = await fetch(path, { ...opt, headers: { Authorization: 'Bearer ' + t, ...(opt.body && !(opt.body instanceof Blob) && !(opt.body instanceof File) ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}) } }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; };
const msg = (id, t, ok) => { const e = $(id); e.textContent = t || ''; e.className = 'msg ' + (ok ? 'ok' : t ? 'bad' : ''); };
const ic = (n, sz) => '<svg class="ic" width="' + (sz || 18) + '" height="' + (sz || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICONS[n] + '"/></svg>';
const usd = c => '$' + ((+c || 0) / 100).toFixed(2), fmtN = v => typeof v === 'number' ? v.toLocaleString('en-US') : String(v);
const when = t => { if (!t) return ''; const s = (Date.now() - t) / 1000; return s < 60 ? 'Just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: s > 300 * 86400 ? 'numeric' : undefined, hour: 'numeric', minute: '2-digit' }); };
const ACT = { 'folder.create': 'Made a folder', 'folder.rename': 'Renamed a folder', 'folder.delete': 'Deleted a folder', 'folder.reorder': 'Put folders in order', 'release.folder': 'Moved releases', 'report.resolve': 'Resolved a report', 'report.reopen': 'Reopened a report', 'report.dismiss': 'Dismissed a report' };
const actName = a => ACT[a] || String(a || '').replace(/[._]/g, ' ').replace(/^./, c => c.toUpperCase());

/* ---------- collapsible groups: each remembers open or closed (localStorage), and shows a one-line summary ---------- */
const sum = (k, t) => { const e = $('#sum-' + k); if (e) e.textContent = t || ''; };
$$('details.sec').forEach(d => { let v = null; try { v = localStorage.getItem('cpSec:' + d.dataset.sec); } catch (e) { } if (v === '1') d.open = true; else if (v === '0') d.open = false;
  d.addEventListener('toggle', () => { try { localStorage.setItem('cpSec:' + d.dataset.sec, d.open ? '1' : '0'); } catch (e) { } if (d.open && d.dataset.sec === 'sf-prev') requestAnimationFrame(sfPaint); }); });
const openSec = k => { const d = $('#sec-' + k); if (d && !d.open) d.open = true; return d; };

/* ---------- pages: hash routes (#/releases/<id>), the sidebar never goes away ---------- */
const TITLES = { storage: 'Cloud storage', overview: 'Overview', releases: 'Releases', artists: 'Artists', partners: 'Partners', store: 'Store front', codes: 'Codes', accounts: 'Accounts', profiles: 'Profiles', reports: 'Reports', messages: 'Messages', collab: 'Collaboration', presence: 'Activity', calls: 'Calls', sales: 'Sales & charts', logs: 'Logs', audit: 'Audit', settings: 'Settings' };
const SHOW = {}; let page = '', lastHash = null;
function go(h, replace) { if (location.hash !== h) history[replace ? 'replaceState' : 'pushState'](null, '', h); route(); } // pushState: no hashchange, so the page draws now
function route() {
  if ($('#app').hidden) return;
  const parts = location.hash.replace(/^#\\/?/, '').split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  const pg = TITLES[parts[0]] ? parts[0] : 'overview'; page = pg;
  $$('.page').forEach(s => s.hidden = s.dataset.page !== pg);
  $$('#side .navbtn').forEach(a => { const on = a.dataset.r === pg; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('#tb-title').textContent = TITLES[pg]; document.title = TITLES[pg] + ' · Compass Admin'; drawer(false); if (location.hash !== lastHash) scrollTo(0, 0); lastHash = location.hash;
  try { const r = SHOW[pg] && SHOW[pg](parts.slice(1)); if (r && r.catch) r.catch(e => console.error(e)); } catch (e) { console.error(e); }
}
addEventListener('hashchange', route);
function drawer(open) { $('#app').classList.toggle('open', open); $('#menu').setAttribute('aria-expanded', open ? 'true' : 'false'); }
$('#menu').onclick = () => drawer(!$('#app').classList.contains('open')); $('#scrim').onclick = () => drawer(false); addEventListener('keydown', e => { if (e.key === 'Escape') drawer(false); });
/* theme: automatic (follows the computer), dark, or light (Movie's silver) */
const THEMES = ['auto', 'dark', 'light'], TNAME = { auto: 'automatic', dark: 'dark', light: 'light (silver)' };
function theme(t) { if (t) { try { localStorage.setItem('cpTheme', t); } catch (e) { } } else { try { t = localStorage.getItem('cpTheme') || 'auto'; } catch (e) { t = 'auto'; } }
  if (!THEMES.includes(t)) t = 'auto'; if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const b = $('#theme'); b.innerHTML = ic(t === 'auto' ? 'auto' : t === 'dark' ? 'moon' : 'sun', 18); b.title = 'Theme: ' + TNAME[t] + '. Click to change.'; b.setAttribute('aria-label', b.title); b.dataset.t = t; }
$('#theme').onclick = () => theme(THEMES[(THEMES.indexOf($('#theme').dataset.t) + 1) % 3]); theme();

$('#go').onclick = () => DEV ? auth.devSignIn($('#dev-uid').value.trim(), $('#dev-email').value.trim()) : auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(e => msg('#smsg', e.message));
$('#out').onclick = () => auth.signOut();
auth.onAuthStateChanged(async u => { if (!u) { $('#signin').hidden = false; $('#app').hidden = true; return; }
  $('#who').textContent = u.email; $('#who').title = u.email;
  try { await load(); } catch (e) { $('#signin').hidden = false; $('#app').hidden = true; msg('#smsg', e.message === 'Admins only' ? 'This account is not a Compass admin.' : e.message); return; }
  $('#signin').hidden = true; $('#app').hidden = false; msg('#smsg'); route(); if (page !== 'overview') badges(); loadNames(); });

/* ---------- Overview ---------- */
function badgeSet(o) { const r = $('#nb-reports'); r.textContent = o.reportsOpen || ''; r.className = o.reportsOpen ? 'hot' : ''; $('#nb-logs').textContent = o.errors24h || ''; $('#nb-logs').title = o.errors24h ? o.errors24h + ' errors in the last 24 hours' : ''; }
async function badges() { try { badgeSet(await api('/v1/admin/overview')); } catch (e) { } }
const actRow = a => '<div class="act"><div class="faint" title="' + esc(new Date(a.at).toLocaleString()) + '">' + esc(when(a.at)) + '</div><div><b>' + esc(actName(a.action)) + '</b>' + (a.target ? ' · ' + esc(a.target) : '') + (a.detail ? ' <span class="faint">' + esc(a.detail) + '</span>' : '') + '<div class="faint small">' + esc(a.email || a.uid || '') + '</div></div></div>';
SHOW.overview = async () => {
  try { const o = await api('/v1/admin/overview'); badgeSet(o);
    const T = [['#/accounts', 'Accounts', o.accounts, fmtN(o.cloud.users) + ' use the cloud library'], ['#/profiles', 'Profiles', o.profiles.handles, fmtN(o.profiles.verified) + ' verified'],
      ['#/releases', 'Releases in the Store', o.releases.listed, fmtN(o.releases.unlisted) + ' draft' + (o.releases.unlisted === 1 ? '' : 's') + ' not listed'], ['#/releases', 'Copies owned', o.copies.minted, fmtN(o.copies.opened) + ' opened'],
      ['#/sales', 'Sales this week', o.sales.week.count, usd(o.sales.week.cents) + ' · ' + o.sales.week.label], ['#/sales', 'Sales, all time', o.sales.all.count, usd(o.sales.all.cents) + ' gross'],
      ['#/storage', 'Cloud storage used', gb(o.cloud.bytes), 'by ' + fmtN(o.cloud.users) + ' account' + (o.cloud.users === 1 ? '' : 's')],
      ['#/logs', 'App errors, last 24 h', o.errors24h, o.errors24h ? 'See the logs' : 'All quiet', o.errors24h > 0], ['#/reports', 'Open reports', o.reportsOpen, o.reportsOpen ? 'Waiting for review' : 'Nothing to review', o.reportsOpen > 0]];
    $('#ov-tiles').innerHTML = T.map(t => '<a class="tile' + (t[4] ? ' bad' : '') + '" href="' + t[0] + '"><span>' + esc(t[1]) + '</span><b>' + esc(fmtN(t[2])) + '</b><small>' + esc(t[3]) + '</small></a>').join('');
    $('#ov-021').hidden = !o.needs021; $('#ov-021').textContent = 'Admin activity needs migration 021 (migrations-021-artists-panel.sql). Apply it to see what admins change here.';
    $('#ov-recent').innerHTML = o.recent && o.recent.length ? o.recent.map(actRow).join('') : '<p class="faint">' + (o.needs021 ? 'Not available until migration 021 is applied.' : 'Nothing yet. Changes made on this site show up here.') + '</p>';
  } catch (e) { $('#ov-tiles').innerHTML = '<div class="note bad">' + esc(e.message) + '</div>'; } };
$('#ov-refresh').onclick = () => SHOW.overview();

/* ---------- Releases: the list, album folders, and the release editor (a screen inside this page) ---------- */
async function load() { const L = await api('/v1/admin/releases'); rels = L.releases; pay = L.pay || { on: false, missing: [] };
  await loadFolders(); loadFront().catch(() => {}); salesFilters(); sum('sl-pay', pay.on ? 'On' : 'Off · ' + pay.missing.length + ' secret' + (pay.missing.length === 1 ? '' : 's') + ' missing'); codeRels(); drawRels(); }
async function loadFolders() { try { folders = (await api('/v1/admin/folders')).folders; foldersOn = true; $('#rl-021').hidden = true; }
  catch (e) { folders = []; foldersOn = false; $('#rl-021').hidden = false; $('#rl-021').textContent = 'Folders: ' + e.message; } folderUI(); }
let rlFolder = '', rlSel = new Set(); const authImg = {};
const inFolder = r => r.folder && folders.some(f => f.id === r.folder) ? r.folder : '';
function folderUI() {
  const n = id => rels.filter(r => inFolder(r) === id).length, chip = (id, name, k) => '<button class="fchip' + (rlFolder === id ? ' on' : '') + '" data-f="' + esc(id) + '" role="tab" aria-selected="' + (rlFolder === id) + '">' + (id && id !== 'none' ? ic('folder', 16) : '') + esc(name) + ' <em>' + k + '</em></button>';
  if (rlFolder && rlFolder !== 'none' && !folders.some(f => f.id === rlFolder)) rlFolder = '';
  $('#rl-folders').innerHTML = chip('', 'All', rels.length) + (foldersOn ? chip('none', 'No folder', n('')) + folders.map(f => chip(f.id, f.name, n(f.id))).join('') : '');
  $('#rl-folders').hidden = !foldersOn && !rels.length; $('#rl-newf').hidden = $('#rl-manage').hidden = !foldersOn;
  const opts = '<option value="">No folder</option>' + folders.map(f => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('');
  { const s = $('#f-folder'), v = s.value; s.innerHTML = opts; s.value = v; s.disabled = !foldersOn; }
  $('#rl-fsel').innerHTML = '<option value="">All folders (' + rels.length + ')</option>' + (foldersOn ? '<option value="none">No folder (' + n('') + ')</option>' + folders.map(f => '<option value="' + esc(f.id) + '">' + esc(f.name) + ' (' + n(f.id) + ')</option>').join('') : ''); $('#rl-fsel').value = rlFolder; $('#rl-fsel').hidden = !foldersOn; { const s = $('#rl-moveto'), v = s.value; s.innerHTML = opts; s.value = v; }
  $('#rl-frows').innerHTML = folders.map((f, i) => '<div class="frow" data-id="' + esc(f.id) + '">' + ic('folder', 20) + '<input value="' + esc(f.name) + '" maxlength="80" aria-label="Folder name"><em>' + n(f.id) + ' release' + (n(f.id) === 1 ? '' : 's') + '</em><button class="ib" data-mv="-1" title="Move up" aria-label="Move ' + esc(f.name) + ' up"' + (i ? '' : ' disabled') + '>' + ic('up', 16) + '</button><button class="ib" data-mv="1" title="Move down" aria-label="Move ' + esc(f.name) + ' down"' + (i < folders.length - 1 ? '' : ' disabled') + '>' + ic('down', 16) + '</button><button class="sm danger" data-del>Delete</button></div>').join('') || '<p class="faint">No folders yet.</p>';
}
function shownRels() { const q = $('#rl-q').value.trim().toLowerCase();
  return rels.filter(r => (!rlFolder || (rlFolder === 'none' ? !inFolder(r) : r.folder === rlFolder)) && (!q || [r.title, r.artist, r.id, r.artist_user].some(v => String(v || '').toLowerCase().includes(q)))); }
function relCard(r) { const f = folders.find(x => x.id === r.folder), on = rlSel.has(r.id), src = '/v1/store/' + encodeURIComponent(r.id) + '/cover?v=' + (r.updated || 0);
  return '<div class="rel' + (on ? ' sel' : '') + '" data-id="' + esc(r.id) + '" draggable="true" tabindex="0" aria-label="' + esc(r.title + ', ' + r.artist) + '"><input type="checkbox" class="pick" aria-label="Select ' + esc(r.title) + '"' + (on ? ' checked' : '') + '>'
    + (r.cover ? (r.listed ? '<img src="' + src + '" alt="" loading="lazy">' : '<img data-auth="' + src + '" alt="">') : '<div class="ph"></div>')
    + '<div class="rl-main"><b>' + esc(r.title) + '</b><span>' + esc(r.artist) + ' · ' + (r.free ? 'Free' : '$' + (r.price / 100).toFixed(2)) + ' · ' + r.minted + (r.size ? ' of ' + r.size : '') + ' owned</span></div>'
    + '<div class="rl-tags">' + (f && !rlFolder ? '<span class="fl">' + ic('folder', 14) + esc(f.name) + '</span>' : '') + (r.listed ? '' : '<span class="badge">Draft</span>') + (r.free ? '' : r.chart && r.chart.ready ? '<span class="badge ok">Chart-ready</span>' : '<span class="badge warn" title="' + esc(r.chart ? 'Needs: ' + r.chart.missing.join(', ') : '') + '">Not chart-ready</span>') + '</div></div>'; }
function drawRels() { const L = shownRels(), g = $('#rels');
  g.innerHTML = L.map(relCard).join('') || '<p class="faint" style="margin:10px 12px">' + (!rels.length ? 'No releases yet. Make one with New release, or drop a zip above.' : $('#rl-q').value.trim() ? 'No release matches.' : 'This folder is empty. Drag releases onto its name, or tick them and use Move.') + '</p>';
  g.classList.toggle('picking', rlSel.size > 0); selBar(); folderUI();
  g.querySelectorAll('img[data-auth]').forEach(async im => { const u = im.dataset.auth; try { if (!authImg[u]) { const t = await auth.currentUser.getIdToken(), r = await fetch(u, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw 0; authImg[u] = URL.createObjectURL(await r.blob()); } im.src = authImg[u]; } catch (e) { im.replaceWith(Object.assign(document.createElement('div'), { className: 'ph' })); } }); } // drafts' covers are for admins only
function selBar() { rlSel.forEach(id => { if (!rels.some(r => r.id === id)) rlSel.delete(id); }); $('#rl-selbar').hidden = !rlSel.size || !foldersOn; $('#rl-seln').textContent = rlSel.size + ' selected'; $('#rels').classList.toggle('picking', rlSel.size > 0); }
function pickRel(id, on) { if (on) rlSel.add(id); else rlSel.delete(id); const c = $('#rels').querySelector('.rel[data-id="' + CSS.escape(id) + '"]'); if (c) { c.classList.toggle('sel', on); c.querySelector('.pick').checked = on; } selBar(); }
async function moveRels(ids, folder) { if (!ids.length) return; const f = folders.find(x => x.id === folder);
  try { await api('/v1/admin/releases/folder', { method: 'POST', body: JSON.stringify({ ids, folder: folder || null }) }); rels.forEach(r => { if (ids.includes(r.id)) r.folder = folder || null; }); rlSel.clear(); drawRels();
    msg('#rl-msg', 'Moved ' + ids.length + ' release' + (ids.length === 1 ? '' : 's') + ' to ' + (f ? f.name : 'No folder') + '.', true); } catch (e) { msg('#rl-msg', e.message); } }
$('#rels').addEventListener('click', e => { const c = e.target.closest('.rel'); if (!c) return; const id = c.dataset.id;
  if (e.target.classList.contains('pick')) return pickRel(id, e.target.checked);
  if (e.shiftKey || e.ctrlKey || e.metaKey || rlSel.size) return pickRel(id, !rlSel.has(id)); // while some are selected, a click adds or removes one
  go('#/releases/' + encodeURIComponent(id)); });
$('#rels').addEventListener('keydown', e => { const c = e.target.closest('.rel'); if (c && e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go('#/releases/' + encodeURIComponent(c.dataset.id)); } });
let dragIds = [];
$('#rels').addEventListener('dragstart', e => { const c = e.target.closest('.rel'); if (!c) return; dragIds = rlSel.has(c.dataset.id) ? [...rlSel] : [c.dataset.id]; e.dataTransfer.setData('text/plain', dragIds.join(',')); e.dataTransfer.effectAllowed = 'move'; c.classList.add('drag'); });
$('#rels').addEventListener('dragend', () => { $$('.rel.drag').forEach(c => c.classList.remove('drag')); $$('.fchip.over').forEach(c => c.classList.remove('over')); });
$('#rl-folders').addEventListener('dragover', e => { const c = e.target.closest('.fchip'); if (!c || !dragIds.length || !c.dataset.f) return; e.preventDefault(); $$('.fchip.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); });
$('#rl-folders').addEventListener('dragleave', e => { const c = e.target.closest('.fchip'); if (c && !c.contains(e.relatedTarget)) c.classList.remove('over'); });
$('#rl-folders').addEventListener('drop', e => { const c = e.target.closest('.fchip'); if (!c || !c.dataset.f || !dragIds.length) return; e.preventDefault(); c.classList.remove('over'); const ids = dragIds; dragIds = []; moveRels(ids, c.dataset.f === 'none' ? null : c.dataset.f); });
$('#rl-folders').addEventListener('click', e => { const c = e.target.closest('.fchip'); if (!c) return; rlFolder = c.dataset.f; drawRels(); });
$('#rl-q').oninput = drawRels; $('#rl-fsel').onchange = () => { rlFolder = $('#rl-fsel').value; drawRels(); };
$('#rl-move').onclick = () => moveRels([...rlSel], $('#rl-moveto').value || null); $('#rl-clear').onclick = () => { rlSel.clear(); drawRels(); };
$('#rl-manage').onclick = () => { $('#rl-fman').hidden = !$('#rl-fman').hidden; }; $('#rl-fclose').onclick = () => { $('#rl-fman').hidden = true; };
$('#rl-newf').onclick = () => { $('#rl-fman').hidden = false; $('#rl-fname').focus(); };
$('#rl-fadd').onclick = async () => { const name = $('#rl-fname').value.trim(); if (!name) return msg('#rl-fmsg', 'Type a name for the folder'); try { await api('/v1/admin/folders', { method: 'POST', body: JSON.stringify({ name }) }); $('#rl-fname').value = ''; msg('#rl-fmsg', 'Folder ' + name + ' made. Drag releases onto it.', true); await loadFolders(); drawRels(); } catch (e) { msg('#rl-fmsg', e.message); } };
$('#rl-fname').onkeydown = e => { if (e.key === 'Enter') $('#rl-fadd').click(); };
$('#rl-frows').addEventListener('change', async e => { const row = e.target.closest('.frow'); if (!row || e.target.tagName !== 'INPUT') return; const name = e.target.value.trim(); if (!name) { msg('#rl-fmsg', 'A folder needs a name'); return folderUI(); }
  try { await api('/v1/admin/folders', { method: 'POST', body: JSON.stringify({ id: row.dataset.id, name }) }); msg('#rl-fmsg', 'Renamed to ' + name, true); await loadFolders(); drawRels(); } catch (er) { msg('#rl-fmsg', er.message); } });
$('#rl-frows').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
$('#rl-frows').addEventListener('click', async e => { const b = e.target.closest('button'), row = b && b.closest('.frow'); if (!row) return; const id = row.dataset.id, f = folders.find(x => x.id === id);
  try { if (b.dataset.mv) { const i = folders.indexOf(f), j = i + +b.dataset.mv; if (j < 0 || j >= folders.length) return; const o = folders.slice(); o.splice(i, 1); o.splice(j, 0, f); await api('/v1/admin/folders', { method: 'POST', body: JSON.stringify({ order: o.map(x => x.id) }) }); }
    else if ('del' in b.dataset) { if (!confirm('Delete the folder ' + f.name + '? Its releases stay, with no folder.')) return; await api('/v1/admin/folders/' + encodeURIComponent(id), { method: 'DELETE' }); rels.forEach(r => { if (r.folder === id) r.folder = null; }); msg('#rl-fmsg', 'Folder ' + f.name + ' deleted', true); }
    await loadFolders(); drawRels(); } catch (er) { msg('#rl-fmsg', er.message); } });
SHOW.releases = rest => { const id = rest[0];
  if (!id) { $('#rl-list').hidden = false; $('#edit').hidden = true; cur = null; return drawRels(); }
  const r = id === 'new' ? null : rels.find(x => x.id === id);
  if (id !== 'new' && !r) { $('#rl-list').hidden = false; $('#edit').hidden = true; drawRels(); return msg('#rl-msg', 'There is no release with the ID ' + id + '.'); }
  $('#rl-list').hidden = true; $('#edit').hidden = false; openRel(r); };
$('#ed-back').onclick = () => go('#/releases');
function openRel(r) { cur = r || null; $('#etitle').textContent = r ? r.title : 'New release'; $('#esub').textContent = r ? r.artist + ' · ' + r.id : 'Fill in the details and save. Then add the songs and the cover.';
  $('#eactions').innerHTML = r ? (r.listed ? '<span class="badge ok">In the Store</span>' : '<span class="badge">Draft</span>') + '<a class="btn sm" id="ed-codes" href="#/codes/' + encodeURIComponent(r.id) + '">' + ic('qr', 16) + ' Card codes</a>' : '';
  $('#f-id').value = r ? r.id : ''; $('#f-id').disabled = !!r;
  $('#f-auser').value = r && r.artist_user ? r.artist_user : ''; $('#f-theme').value = r && r.theme ? r.theme : ''; $('#f-title').value = r ? r.title : ''; $('#f-artist').value = r ? r.artist : ''; $('#f-price').value = r ? (r.price / 100).toFixed(2) : '0'; $('#f-size').value = r && r.size ? r.size : ''; $('#f-desc').value = r ? r.description || '' : '';
  $('#f-folder').value = r ? inFolder(r) : (rlFolder && rlFolder !== 'none' ? rlFolder : ''); aLink();
  $('#f-free').checked = !!(r && r.free); $('#f-listed').checked = !!(r && r.listed); $('#f-checkout').checked = !!(r && r.checkout); $('#f-upc').value = r && r.upc ? r.upc : ''; isrcDraft = {}; $('#isrcs').innerHTML = ''; $('#isrcbox').hidden = !r; chartForm();
  $('#minted').textContent = r ? r.minted + (r.size ? ' of ' + r.size : '') + ' owned' : ''; ['#sec-r-songs', '#sec-r-cover', '#sec-r-kit'].forEach(k => { $(k).hidden = !r; }); msg('#emsg'); msg('#umsg'); files(); relSums(); }
/* the editor's groups: songs, cover and CD kit (the upload code below is the release site's, unchanged) */
function files() { if (!cur) return; kitInfo(); isrcRows();
  $('#files').innerHTML = cur.files.map(f => '<li><span title="' + esc(f) + '">' + esc(f) + '</span><button class="ib flat" data-f="' + esc(f) + '" title="Remove ' + esc(f) + '" aria-label="Remove ' + esc(f) + '">' + ic('x', 16) + '</button></li>').join('') || '<li class="faint">No songs yet.</li>';
  const im = $('#cv-img'), src = cur.cover ? '/v1/store/' + encodeURIComponent(cur.id) + '/cover?v=' + (cur.updated || 0) : '';
  $('#cv-name').textContent = cur.cover || 'No cover yet. A picture you drop on Songs becomes the cover too.'; $('#cv-rm').hidden = !cur.cover; $('#cv-ph').hidden = !!cur.cover; im.hidden = !cur.cover;
  if (src) { if (cur.listed) im.src = src; else coverAuth(im, src); } relSums(); }
async function coverAuth(im, u) { try { if (!authImg[u]) { const t = await auth.currentUser.getIdToken(), r = await fetch(u, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw 0; authImg[u] = URL.createObjectURL(await r.blob()); } im.src = authImg[u]; } catch (e) { im.hidden = true; $('#cv-ph').hidden = false; } }
$('#files').addEventListener('click', async e => { const b = e.target.closest('button[data-f]'); if (!b || !confirm('Remove ' + b.dataset.f + ' from ' + cur.title + '?')) return; try { await api('/v1/admin/file/' + cur.id + '/' + encodeURIComponent(b.dataset.f), { method: 'DELETE' }); await refreshCur(); } catch (er) { msg('#umsg', er.message); } });
$('#cv-pick').onclick = () => $('#cv-file').click(); $('#cv-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadSongs([f]); };
$('#cv-rm').onclick = async () => { if (!cur.cover || !confirm('Remove the cover of ' + cur.title + '?')) return; try { await api('/v1/admin/file/' + cur.id + '/' + encodeURIComponent(cur.cover), { method: 'DELETE' }); await refreshCur(); } catch (e) { msg('#umsg', e.message); } };
$('#kit-pick').onclick = () => $('#fileinput').click();
function relSums() { if ($('#edit').hidden) return; const r = cur, price = +$('#f-price').value || 0, free = $('#f-free').checked;
  sum('r-details', [$('#f-title').value.trim() || 'New release', $('#f-artist').value.trim(), free ? 'Free' : '$' + price.toFixed(2), $('#f-listed').checked ? 'In the Store' : 'Draft'].filter(Boolean).join(' · '));
  const h = clean($('#f-auser').value), fo = folders.find(f => f.id === $('#f-folder').value), th = $('#f-theme');
  sum('r-artist', [h ? '@' + h : 'No artist profile', fo ? fo.name : 'No folder', th.value ? th.selectedOptions[0].text + ' theme' : ''].filter(Boolean).join(' · '));
  sum('r-checkout', $('#f-checkout').checked ? (pay.on ? 'On' : 'On, but checkout is off on the server') : 'Off');
  $('#f-paynote').textContent = pay.on ? 'Checkout is on for this server: albums with this ticked and a price show Buy.' : 'Checkout is off on this server (see Sales & charts). Free claims, card codes and gifts still work.';
  const songs = r ? songsOf(r) : [], isr = $$('#isrcs input[data-file]').filter(i => { const c = checkIsrc(i.value); return c.ok && c.value; }).length, u = checkUpc($('#f-upc').value);
  sum('r-chart', [u.ok && u.value ? 'UPC set' : u.ok ? 'No UPC' : 'UPC has a problem', r ? 'ISRC ' + isr + ' of ' + songs.length : '', free ? 'free: not counted' : $('#f-ready .badge.ok') ? 'chart-ready' : 'not chart-ready'].filter(Boolean).join(' · '));
  if (!r) return; const other = r.files.length - songs.length; sum('r-songs', songs.length + ' song' + (songs.length === 1 ? '' : 's') + (other ? ' · ' + other + ' other file' + (other === 1 ? '' : 's') : ''));
  sum('r-cover', r.cover ? 'Set' : 'None'); let k = null; try { k = JSON.parse(r.cdkit || 'null'); } catch (e) { }
  sum('r-kit', k && ((k.keys && k.keys.length) || k.model) ? (k.keys || []).length + ' panels' + (k.model ? ' · 3D model' : '') : 'None'); }
$('#edit').addEventListener('input', relSums); $('#edit').addEventListener('change', relSums);
function aLink() { const h = clean($('#f-auser').value); $('#f-alink').innerHTML = h ? '<a href="#/artists/' + encodeURIComponent(h) + '">Open @' + esc(h) + ' on the Artists page</a>' : 'Links this release to their Artist profile and profile.'; }
$('#f-auser').addEventListener('input', aLink);
$('#new').onclick = () => go('#/releases/new');
$('#save').onclick = async () => { const ch = chartForm(); if (ch.bad) { msg('#emsg', ch.bad); return; } const b = { ...ch.body, artistUser: $('#f-auser').value.trim(), theme: $('#f-theme').value, id: $('#f-id').value.trim(), title: $('#f-title').value.trim(), artist: $('#f-artist').value.trim(), price: Math.round(+$('#f-price').value * 100) || 0, size: $('#f-size').value ? +$('#f-size').value : null, description: $('#f-desc').value.trim(), free: $('#f-free').checked, listed: $('#f-listed').checked };
  try { await api('/v1/admin/release', { method: 'POST', body: JSON.stringify(b) }); const fo = $('#f-folder').value || null, was = cur ? inFolder(cur) || null : null;
    if (foldersOn && fo !== was) await api('/v1/admin/releases/folder', { method: 'POST', body: JSON.stringify({ ids: [b.id], folder: fo }) });
    await load(); go('#/releases/' + encodeURIComponent(b.id), true); msg('#emsg', 'Saved', true); } catch (e) { msg('#emsg', e.message); } };

/* ---------- Codes: card and wholesale codes ---------- */
function codeRels() { const s = $('#c-rel'), v = s.value; s.innerHTML = rels.map(r => '<option value="' + esc(r.id) + '">' + esc(r.title) + ' · ' + esc(r.artist) + '</option>').join('') || '<option value="">No releases yet</option>'; if (v) s.value = v; }
SHOW.codes = rest => { if (rest[0] && rels.some(r => r.id === rest[0])) $('#c-rel').value = rest[0]; return Promise.all([loadBatches(), loadPacks()]); };
async function loadPacks() { try { const j = await api('/v1/admin/packs');
    $('#cp-rows').innerHTML = j.packs.map(k => '<tr><td class="nl" data-l="Release"><b>' + esc(k.title || k.release) + '</b><small>' + esc(k.artist || '') + (k.note ? ' · ' + esc(k.note) : '') + '</small></td><td class="il" data-l="Held by">' + esc(k.holder) + '</td><td class="il" data-l="Made by">' + esc(k.madeBy) + '<small>' + esc(day(k.created)) + '</small></td><td class="il" data-l="Codes">' + k.qty + '</td><td class="il" data-l="Used">' + k.used + '</td><td class="il" data-l="Status">' + (k.voided ? '<span class="bad">Void</span>' + (k.voided.note ? '<small>' + esc(k.voided.note) + '</small>' : '') : 'Active') + '</td><td class="il">' + (k.voided ? '' : '<button class="sm danger" data-void="' + esc(k.id) + '">Void</button>') + '</td></tr>').join('') || '<tr><td colspan="7" class="faint">No packs yet.</td></tr>';
    sum('cp', j.packs.length + ' pack' + (j.packs.length === 1 ? '' : 's') + ' · ' + j.packs.reduce((a, b) => a + b.qty, 0) + ' codes · ' + j.packs.filter(k => k.voided).length + ' void');
  } catch (e) { $('#cp-rows').innerHTML = '<tr><td colspan="7" class="msg bad">' + esc(e.message) + '</td></tr>'; } }
$('#cp-refresh').onclick = loadPacks;
$('#cp-rows').addEventListener('click', async e => { const b = e.target.closest('[data-void]'); if (!b) return; const note = prompt('Void this pack? Its unused codes stop working. Why (optional)?'); if (note === null) return; b.disabled = true;
  try { await api('/v1/admin/packs/' + encodeURIComponent(b.dataset.void) + '/void', { method: 'POST', body: JSON.stringify({ note: note }) }); msg('#cp-msg', 'The pack is void', true); } catch (e2) { msg('#cp-msg', e2.message); } loadPacks(); });
async function loadBatches() { try { const j = await api('/v1/admin/codes');
    $('#cb-rows').innerHTML = j.batches.map(b => '<tr><td class="nl" data-l="Release"><b>' + esc(b.title || b.release) + '</b><small>' + esc(b.artist || '') + '</small></td><td class="wrap nl" data-l="Batch">' + (b.batch ? esc(b.batch) : '<span class="faint">No name</span>') + '<small>' + esc(day(b.created)) + '</small></td><td class="il" data-l="Made">' + b.made + '</td><td class="il" data-l="Used">' + b.used + (b.made ? ' <span class="faint small">(' + Math.round(100 * b.used / b.made) + '%)</span>' : '') + '</td><td class="nw il" data-l="Last used">' + (b.last_used ? esc(when(b.last_used)) : '<span class="faint">Not yet</span>') + '</td></tr>').join('') || '<tr><td colspan="5" class="faint">No codes made yet.</td></tr>';
    const made = j.batches.reduce((a, b) => a + b.made, 0), used = j.batches.reduce((a, b) => a + b.used, 0); sum('cb', j.batches.length + ' batch' + (j.batches.length === 1 ? '' : 'es') + ' · ' + made + ' codes · ' + used + ' used');
  } catch (e) { $('#cb-rows').innerHTML = '<tr><td colspan="5" class="msg bad">' + esc(e.message) + '</td></tr>'; } }
$('#cb-refresh').onclick = loadBatches;
$('#mk').onclick = async () => { const rel = $('#c-rel').value, r0 = rels.find(r => r.id === rel); if (!rel) return msg('#c-msg', 'Make a release first'); const b = $('#mk'); b.disabled = true;
  try { const r = await api('/v1/admin/codes', { method: 'POST', body: JSON.stringify({ release: rel, count: +$('#c-n').value, batch: $('#c-batch').value }) }); lastCodes = r.codes; codeRel = rel;
    $('#codes').textContent = r.codes.join('\\n'); $('#codes').hidden = $('#dl').hidden = false; msg('#c-msg', r.codes.length + ' codes for ' + (r0 ? r0.title : rel) + '. Download them now: they are not shown again.', true); loadBatches(); } catch (e) { msg('#c-msg', e.message); } b.disabled = false; };
$('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['code,release,batch\\n' + lastCodes.map(c => c + ',' + codeRel + ',"' + $('#c-batch').value.replace(/"/g, '') + '"').join('\\n')], { type: 'text/csv' })); a.download = codeRel + '-codes.csv'; a.click(); };

/* ---------- the release editor: CD design, chart codes, sales, uploads (unchanged from the release site) ---------- */
async function loadFront() { const f = (await api('/v1/admin/front')).front || {}; $('#s-feat').innerHTML = '<option value="">Newest release</option>' + rels.filter(r => r.listed).map(r => '<option value="' + r.id + '"' + (f.featured === r.id ? ' selected' : '') + '>' + esc(r.title) + ' · ' + esc(r.artist) + '</option>').join('');
  $('#s-ptitle').value = f.pageTitle || ''; $('#s-psub').value = f.pageSub || ''; $('#s-kicker').value = f.kicker || ''; $('#s-title').value = f.title || ''; $('#s-sub').value = f.sub || ''; $('#s-btn').value = f.button || '';
  front = f; $('#s-shade').value = f.shade >= 0 ? f.shade : 75; $('#s-ink').value = f.ink || 'light'; $('#s-align').value = f.align || 'left'; requestAnimationFrame(sfPaint); }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function kitInfo() { const el = $('#kitinfo'); if (!el || !cur) return; let k = null; try { k = JSON.parse(cur.cdkit || 'null'); } catch (e) { }
  if (k && ((k.keys && k.keys.length) || k.model)) { k.keys = k.keys || []; el.innerHTML = '<b>CD design included</b> <span class="faint">· ' + k.keys.length + ' panels' + (k.model ? ' · 3D model (' + (k.model.size / 1e6).toFixed(1) + ' MB)' : '') + ' · the Store shows the real case</span> <button id="kitrm" style="margin-left:8px;padding:3px 9px;font-size:12px">Remove</button>'; $('#kitrm').onclick = async () => { if (!confirm('Take the CD design off ' + cur.title + '? The Store will show a plain case.')) return; await api('/v1/admin/cdkit/' + cur.id, { method: 'DELETE' }); refreshCur(); }; }
  else el.innerHTML = '<span class="faint">No CD design yet. In the app, use <b>Export for release</b>, then drop that zip (or its <b>.glb</b>) above.</span>'; }
let T3L = null; // three.js and its glTF reader, loaded the first time a model is dropped
const loadJS = u => new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = u; sc.onload = res; sc.onerror = () => rej(new Error("Couldn't load " + u.split('/').pop())); document.head.appendChild(sc); });
async function glbPanels(file) { // each case panel is its own material named panel:<sheet>; the kit details ride along in the model
  if (!T3L) T3L = loadJS('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js').then(() => loadJS('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js'));
  await T3L; const gl = await new Promise((res, rej) => new THREE.GLTFLoader().parse(file instanceof ArrayBuffer ? file : null, '', res, rej));
  let meta = null; const got = {}; gl.scene.traverse(o => { if (o.userData && o.userData.compassKit) meta = o.userData.compassKit;
    (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach(mt => { const m = /^panel:([a-zA-Z]{2,12})$/.exec(mt.name || ''); if (m && mt.map && mt.map.image && !got[m[1]]) got[m[1]] = mt.map.image; }); });
  const out = [];
  for (const [k, im] of Object.entries(got)) { const w = im.width, h = im.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d');
    x.translate(0, h); x.scale(1, -1); x.drawImage(im, 0, 0); // models store pictures upside down
    out.push([k, await new Promise(r => cv.toBlob(r, 'image/png'))]); }
  return { panels: out, meta }; }
async function cdUpload(id, o) { // o: { model (.glb file), panels [[sheet, png]], meta (kit.json text) }
  try {
    let panels = o.panels || [], meta = o.meta ? JSON.parse(o.meta) : null;
    if (o.model && !panels.length && !o.keep) { msg('#umsg', 'Reading the 3D CD…', true); const g = await glbPanels(await o.model.arrayBuffer()); panels = g.panels; meta = meta || g.meta;
      if (!panels.length) msg('#umsg', 'This model is from an older Compass, so the Store can\\'t read its case from it. Export it again with Export for release (or drop the whole 3D CD folder).'); }
    if (panels.length) { await api('/v1/admin/cdkit/' + id, { method: 'DELETE' }).catch(() => {});
      for (const [i, [k, b]] of panels.entries()) { msg(o.quiet ? '#zmsg' : '#umsg', 'Uploading the CD design: panel ' + (i + 1) + ' of ' + panels.length + '…', true); await api('/v1/admin/cdkit/' + id + '/' + k, { method: 'PUT', body: b, headers: { 'Content-Type': 'image/png' } }); }
      if (meta) await api('/v1/admin/cdkit/' + id, { method: 'POST', body: JSON.stringify(meta) }); }
    if (o.model) { msg(o.quiet ? '#zmsg' : '#umsg', 'Uploading the 3D model (' + (o.model.size / 1e6).toFixed(1) + ' MB)…', true); await api('/v1/admin/cdkit/' + id + '/model', { method: 'PUT', body: o.model, headers: { 'Content-Type': 'model/gltf-binary' } }); }
    if (!o.quiet && (panels.length || o.model)) msg('#umsg', 'CD design ' + (panels.length ? 'uploaded (' + panels.length + ' panels' + (o.model ? ' and the 3D model' : '') + '). The Store shows this case.' : 'model saved.'), true);
    return true;
  } catch (e) { msg(o.quiet ? '#zmsg' : '#umsg', 'CD design: ' + e.message); return false; } }
/* ---------- chart tracking: UPC, ISRCs, price floor and chart-ready, checked as you type with the same checks as the server ---------- */
let pay = { on: false, missing: [] }, isrcDraft = {};
const fieldMsg = (el, t, good) => { el.textContent = t || ''; el.className = 'field-msg' + (t ? good ? ' ok' : ' bad' : ''); };
function isrcRows() { const box = $('#isrcs'); if (!box) return; const songs = cur ? songsOf(cur) : [];
  box.querySelectorAll('input[data-file]').forEach(i => { isrcDraft[i.dataset.file] = i.value; }); // typed but not saved yet: kept when the list redraws
  $('#isrcbox').hidden = !cur; if (!cur) return;
  box.innerHTML = songs.length ? songs.map(f => { const v = f in isrcDraft ? isrcDraft[f] : isrcDash((cur.isrcs || {})[f] || ''); return '<div class="isrc"><span title="' + esc(f) + '">' + esc(f.replace(/\\.[a-z0-9]+$/i, '')) + '</span><input data-file="' + esc(f) + '" value="' + esc(v) + '" placeholder="ISRC" autocomplete="off" aria-label="ISRC for ' + esc(f) + '"><span class="field-msg" role="status"></span></div>'; }).join('') : '<p class="faint small">Upload the songs first, then add their ISRCs here.</p>';
  box.querySelectorAll('input[data-file]').forEach(i => i.oninput = chartForm); chartForm(); }
function chartForm() { // checks every chart field, shows what's wrong under it, and returns what Save sends
  const out = { body: {}, bad: '' }, cents = Math.round(+$('#f-price').value * 100) || 0, free = $('#f-free').checked, w = $('#f-pricewarn');
  w.hidden = free || cents >= PRICE_FLOOR; w.textContent = cents > 0 ? 'Below $7.99, Billboard does not count digital album sales.' : 'At $0 there is nothing to pay: tick Free to claim so people can get it. Free copies never count for the charts.';
  const u = checkUpc($('#f-upc').value); fieldMsg($('#f-upcmsg'), u.ok ? (u.value ? u.kind + ', check digit correct' : '') : u.error, u.ok); $('#f-upc').classList.toggle('bad', !u.ok);
  if (!u.ok) out.bad = 'UPC: ' + u.error; out.body.upc = u.ok ? u.value : null; out.body.checkout = $('#f-checkout').checked;
  const isrcs = {}, seen = {};
  document.querySelectorAll('#isrcs input[data-file]').forEach(i => { const c = checkIsrc(i.value), m = i.parentNode.querySelector('.field-msg'); let t = c.ok ? '' : c.error;
    if (c.ok && c.value) { if (seen[c.value]) t = 'The same ISRC as ' + seen[c.value] + '. Each song needs its own.'; else { seen[c.value] = i.dataset.file; isrcs[i.dataset.file] = c.value; } }
    fieldMsg(m, t, !t); i.classList.toggle('bad', !!t); if (t && !out.bad) out.bad = 'ISRC for ' + i.dataset.file + ': ' + t; });
  if (cur) out.body.isrcs = isrcs;
  const st = chartStatus({ upc: out.body.upc, files: cur ? cur.files : [], isrcs: cur ? isrcs : {}, price: cents, free, checkout: out.body.checkout }, pay), box = $('#f-ready');
  box.innerHTML = free ? '<span class="badge">Free</span> <span class="faint small">Free claims are not counted for the charts.</span>' : st.ready ? '<span class="badge ok">Chart-ready</span> <span class="small">Sales of this album can be reported to Luminate.</span>' : '<span class="badge warn">Not chart-ready</span><ul>' + st.missing.map(x => '<li>Needs ' + esc(x) + '</li>').join('') + '</ul>';
  return out; }
['#f-price', '#f-upc'].forEach(id => $(id).addEventListener('input', chartForm)); ['#f-free', '#f-checkout'].forEach(id => $(id).addEventListener('change', chartForm));
/* ---------- Sales: the list, totals and the weekly report for Luminate ---------- */
const etTime = t => t ? new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
let salesWeeks = null, salesReasons = {}; const cap = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);
function salesFilters() { const sel = $('#sl-rel'), v = sel.value; sel.innerHTML = '<option value="">All albums</option>' + rels.filter(r => !r.free).map(r => '<option value="' + esc(r.id) + '">' + esc(r.title) + ' · ' + esc(r.artist) + '</option>').join(''); sel.value = v;
  const ps = $('#paystate'); ps.className = 'note' + (pay.on ? '' : ' off');
  ps.innerHTML = pay.on ? '<b>Checkout is on.</b> Albums with Sell with checkout ticked and a price show Buy in the app and on the web.' : '<b>Checkout is off.</b> Missing on the Worker: ' + pay.missing.map(k => '<code>' + esc(k) + '</code>').join(', ') + '. Set them in the Cloudflare dashboard (Workers › compass-tokens › Settings › Variables and Secrets) or with <code>wrangler secret put NAME</code>. Free claims, card codes and grants keep working.'; }
async function loadSales() { const q = new URLSearchParams(); if ($('#sl-rel').value) q.set('release', $('#sl-rel').value); if ($('#sl-week').value) q.set('week', $('#sl-week').value); msg('#sl-msg', 'Loading…', true);
  try { const j = await api('/v1/admin/sales?' + q); salesReasons = j.reasons || {}; pay = j.pay || pay;
    if (!salesWeeks) { salesWeeks = j.weeks; $('#sl-week').innerHTML = '<option value="">All weeks (newest 500)</option>' + j.weeks.map((w, i) => '<option value="' + w.week + '">' + (i ? '' : 'This week: ') + esc(w.label) + '</option>').join(''); }
    const T = j.totals, money = c => '$' + (c / 100).toFixed(2);
    $('#sl-totals').innerHTML = '<div><b>' + T.sales + '</b><span>sales</span></div><div><b>' + money(T.gross) + '</b><span>gross</span></div><div><b>' + T.counted + '</b><span>counted' + (j.week ? '' : ' (opened, US, kept)') + '</span></div><div><b>' + money(T.countedGross) + '</b><span>Counted gross</span></div><div><b>' + T.refunded + '</b><span>Refunded</span></div>';
    const ex = T.excluded ? Object.entries(T.excluded) : []; $('#sl-ex').textContent = j.week ? (ex.length ? 'Not counted this week: ' + ex.map(([k, n]) => n + ' ' + (salesReasons[k] || k)).join(', ') + '.' : 'Nothing was left out this week.') : 'Choose a tracking week to see what the report counts.';
    const rows = $('#sl-rows'); rows.innerHTML = j.sales.length ? j.sales.map(s => '<tr><td class="nw il nl faint" data-l="Bought">' + esc(etTime(s.created)) + (s.livemode ? '' : ' <span class="badge">Test</span>') + '</td><td class="nl" data-l="Album">' + esc(s.title || s.release) + (s.no ? ' <small>#' + s.no + '</small>' : '') + '</td><td class="il nl" data-l="Price">' + money(s.amount) + '</td><td class="il" data-l="Billing">' + esc([s.country, s.postal].filter(Boolean).join(' ')) + '</td><td class="il" data-l="Opened">' + esc(etTime(s.redeemed) || 'Sealed') + '</td><td class="il nl" data-l="Status">' + (s.status === 'counted' ? '<span class="badge ok">Counted</span>' : '<span class="badge' + (s.note ? ' bad' : '') + '">' + esc(cap(salesReasons[s.status] || s.status)) + '</span>') + (s.note ? '<small>' + esc(s.note) + '</small>' : '') + '</td></tr>').join('') : '<tr><td colspan="6" class="faint">No sales yet.</td></tr>';
    msg('#sl-msg', ''); } catch (e) { msg('#sl-msg', e.message); } }
$('#sl-load').onclick = loadSales; $('#sl-rel').onchange = loadSales; $('#sl-week').onchange = loadSales;
$('#sl-report').onclick = async () => { const b = $('#sl-report'); if (!salesWeeks) await loadSales(); const wk = $('#sl-week').value || (salesWeeks && salesWeeks[0].week); if (!wk) return; b.disabled = true;
  try { const t = await auth.currentUser.getIdToken(), q = new URLSearchParams({ week: wk }); if ($('#sl-rel').value) q.set('release', $('#sl-rel').value);
    const r = await fetch('/v1/admin/sales/report?' + q, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The report could not be made');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'compass-sales-week-' + wk + '.csv'; a.click();
    msg('#sl-msg', 'Report for the week starting ' + wk + ': ' + r.headers.get('x-units') + ' counted, ' + r.headers.get('x-excluded') + ' left out (listed at the end of the file).', true); } catch (e) { msg('#sl-msg', e.message); } b.disabled = false; };
async function refreshCur() { await load(); cur = rels.find(r => r.id === cur.id); files(); }
$('#s-save').onclick = async () => { try { await api('/v1/admin/front', { method: 'POST', body: JSON.stringify({ featured: $('#s-feat').value, pageTitle: $('#s-ptitle').value.trim(), pageSub: $('#s-psub').value.trim(), kicker: $('#s-kicker').value.trim(), title: $('#s-title').value.trim(), sub: $('#s-sub').value.trim(), button: $('#s-btn').value.trim(), shade: +$('#s-shade').value, ink: $('#s-ink').value, align: $('#s-align').value }) }); msg('#smsg2', 'Saved. The app shows it within a minute.', true); } catch (e) { msg('#smsg2', e.message); } };
async function upload(list, paths) { list = [...list]; paths = paths || list.map(f => f.webkitRelativePath || f.name);
  // the 3D CD: a .glb, the kit (kit.json and its panels), or a "3D CD" folder; the rest of that folder (print files, preview, readme) is skipped
  const inCD = i => /(^|\\/)3D CD\\//i.test(paths[i]), glbs = list.filter(f => /\\.glb$/i.test(f.name)), kj = list.find(f => /^kit\\.json$/i.test(f.name));
  let kitKeys = []; if (kj) { try { kitKeys = JSON.parse(await kj.text()).keys || []; } catch (e) { } }
  const panels = list.filter((f, i) => /\\.png$/i.test(f.name) && (kitKeys.includes(f.name.replace(/\\.png$/i, '')) || /(^|\\/)kit\\//i.test(paths[i])));
  const songs = list.filter((f, i) => !glbs.includes(f) && f !== kj && !panels.includes(f) && !inCD(i) && !/\\.(txt|json)$/i.test(f.name));
  if (glbs.length || panels.length) { const ok = await cdUpload(cur.id, { model: glbs[0], panels: panels.map(f => [f.name.replace(/\\.png$/i, ''), f]), meta: kj ? await kj.text() : null }); if (!ok) return; }
  if (songs.length) await uploadSongs(songs); else await refreshCur(); }
async function uploadSongs(list) { for (const [i, f] of [...list].entries()) { msg('#umsg', 'Uploading ' + (i + 1) + ' of ' + list.length + ': ' + f.name + '…', true);
    try { await api('/v1/admin/upload/' + cur.id + '/' + encodeURIComponent(/^image\\//.test(f.type) ? 'cover.' + (f.name.split('.').pop() || 'jpg') : f.name), { method: 'PUT', body: f, headers: { 'Content-Type': f.type || 'application/octet-stream' } }); } catch (e) { msg('#umsg', f.name + ': ' + e.message); return; } }
  msg('#umsg', 'Uploaded ' + list.length + ' file' + (list.length > 1 ? 's' : ''), true); await refreshCur(); }
/* a Compass zip becomes a release: project downloads carry project.json; "- disc" exports carry Tracks/, Artwork/ and Tracklist.txt */
const AUD = /\\.(wav|mp3|flac|m4a|aac|ogg|aiff?)$/i, IMG = /\\.(jpe?g|png|webp)$/i, MIME = { wav: 'audio/wav', mp3: 'audio/mpeg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const slug = t => String(t).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
const extOf = n => (n.match(/\\.([a-z0-9]+)$/i) || [, 'bin'])[1].toLowerCase();
async function zipRelease(file, into) { // into: the release that is open (the Songs and cover box), else one is made from the zip
  const M = into ? '#umsg' : '#zmsg';
  msg(M, 'Reading ' + file.name + '…', true);
  let z; try { z = await JSZip.loadAsync(file); } catch (e) { return msg(M, "This is not a zip file Compass Music Player can read."); }
  const all = Object.values(z.files).filter(f => !f.dir && !/(^|\\/)(__MACOSX|3D CD)\\//.test(f.name) && !/(^|\\/)\\._/.test(f.name));
  const pj = all.find(f => /(^|\\/)project\\.json$/.test(f.name)), base = pj ? pj.name.replace(/project\\.json$/, '') : '';
  let title = file.name.replace(/\\.zip$/i, '').replace(/ - disc$/i, ''), artist = '', desc = '', songs = [], cover = null;
  const rj = all.find(f => /(^|\\/)release\\.json$/.test(f.name)); let relMeta = null; try { relMeta = rj ? JSON.parse(await rj.async('string')) : null; } catch (e) { }
  { const m = /^(.+?) - (.+?) \\((\\d{4}-\\d{2}-\\d{2})\\)$/.exec(title); if (m) { artist = m[1]; title = m[2]; } } // "Artist - Album (2026-11-22).zip"
  if (relMeta) { title = relMeta.title || title; artist = relMeta.artist || artist; desc = relMeta.desc || desc; songs = all.filter(f => AUD.test(f.name) && /(^|\\/)Tracks\\//.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); }
  else if (pj) {
    const meta = JSON.parse(await pj.async('string')); title = (meta.project && meta.project.name) || title; artist = meta.artist || ''; desc = (meta.project && meta.project.desc) || '';
    songs = (meta.tracks || []).map(t => t.file && z.file(base + t.file)).filter(Boolean);
    const cv = ((meta.project && meta.project.covers) || []).find(c => c.active) || ((meta.project && meta.project.covers) || [])[0]; cover = cv && cv.file && z.file(base + cv.file);
  } else {
    const tl = all.find(f => /(^|\\/)Tracklist\\.txt$/i.test(f.name)); if (tl) { const L = (await tl.async('string')).split(/\\r?\\n/); title = L[0] || title; artist = (L[1] || '').split(' · ')[0] || ''; }
    songs = all.filter(f => AUD.test(f.name) && !/\\/versions\\//i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  if (!songs.length) songs = all.filter(f => AUD.test(f.name) && !/\\/versions\\//i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  cover = cover || all.find(f => IMG.test(f.name) && /(^|\\/)(artwork\\/)?cover[^/]*$/i.test(f.name)) || all.find(f => IMG.test(f.name));
  if (!songs.length && cur && Object.values(z.files).some(f => /\\.glb$|(^|\\/)kit\\/kit\\.json$/i.test(f.name))) { // just the 3D CD: put it on the release that's open
    const ents = Object.values(z.files).filter(f => !f.dir && !/(^|\\/)__MACOSX\\//.test(f.name)), fl = [];
    for (const f of ents) if (/\\.glb$|(^|\\/)kit\\/[^/]+\\.(png|json)$/i.test(f.name)) fl.push([new File([await f.async('blob')], f.name.split('/').pop(), { type: /\\.png$/i.test(f.name) ? 'image/png' : '' }), f.name]);
    return upload(fl.map(x => x[0]), fl.map(x => x[1])); }
  if (!songs.length) return msg(M, 'No songs found in that zip.');
  if (!artist) artist = prompt('Who is the artist on ' + title + '?', '') || '';
  if (!artist) return msg(M, 'A release needs an artist.');
  const id = into ? into.id : slug(artist + '-' + title), had = rels.some(r => r.id === id);
  if (had && (!into || (into.files || []).length) && !confirm((into ? into.title : title) + ' already has songs. Replace its songs and cover with this zip?')) return msg(M, '');
  const old = had ? rels.find(r => r.id === id) : null;
  if (!into) await api('/v1/admin/release', { method: 'POST', body: JSON.stringify({ id, title, artist, description: old ? old.description : desc, price: old ? old.price : 0, size: old ? old.size : null, free: old ? !!old.free : false, listed: old ? !!old.listed : false }) });
  if (old) for (const f of old.files) await api('/v1/admin/file/' + id + '/' + encodeURIComponent(f), { method: 'DELETE' });
  const up = async (name, entry) => { const ext = extOf(entry.name); const b = await entry.async('blob'); await api('/v1/admin/upload/' + id + '/' + encodeURIComponent(name), { method: 'PUT', body: new Blob([b], { type: MIME[ext] || 'application/octet-stream' }), headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' } }); };
  try {
    for (const [i, f] of songs.entries()) { msg(M, 'Uploading song ' + (i + 1) + ' of ' + songs.length + '…', true); const nm = f.name.split('/').pop(); await up(/^\\d+/.test(nm) ? nm : String(i + 1).padStart(2, '0') + ' ' + nm, f); }
    if (cover) { msg(M, 'Uploading the cover…', true); await up('cover.' + extOf(cover.name), cover); }
    // the CD design: a Full export from the app carries each panel baked to an image in "3D CD/kit/"
    var kitN = 0; const kitFiles = Object.values(z.files).filter(f => !f.dir && /(^|\\/)3D CD\\/kit\\/[a-zA-Z]{2,12}\\.png$/.test(f.name)), kj = Object.values(z.files).find(f => /(^|\\/)3D CD\\/kit\\/kit\\.json$/.test(f.name));
    if (kitFiles.length) { await api('/v1/admin/cdkit/' + id, { method: 'DELETE' }).catch(() => {});
      for (const [i, f] of kitFiles.entries()) { msg(M, 'Uploading the CD design: panel ' + (i + 1) + ' of ' + kitFiles.length + '…', true); const key = f.name.split('/').pop().replace(/\\.png$/, ''); await api('/v1/admin/cdkit/' + id + '/' + key, { method: 'PUT', body: new Blob([await f.async('blob')], { type: 'image/png' }), headers: { 'Content-Type': 'image/png' } }); }
      if (kj) await api('/v1/admin/cdkit/' + id, { method: 'POST', body: await kj.async('string') }); kitN = kitFiles.length; }
    { const g = Object.values(z.files).find(f => !f.dir && /(^|\\/)3D CD\\/[^/]+\\.glb$/i.test(f.name)); if (g) { msg(M, 'Uploading the 3D CD…', true); await cdUpload(id, { model: new File([await g.async('blob')], g.name.split('/').pop()), panels: [], meta: null, keep: !!kitN, quiet: true }); if (!kitN) kitN = 1; } }
  } catch (e) { return msg(M, 'Upload stopped: ' + e.message); }
  const note = title + ': ' + songs.length + ' songs' + (cover ? ', the cover' : '') + (kitN ? ' and the CD design' : '') + ' uploaded.' + (kitN ? '' : ' No CD design in this zip: use Export for release in the app to include one.') + ' Set the price and Store options here.';
  msg(M, note, true); await load(); go('#/releases/' + encodeURIComponent(id)); msg(into ? '#umsg' : '#emsg', note, true);
}
const zd = $('#zdrop'); zd.ondragover = e => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); zd.classList.add('over'); }; zd.ondragleave = () => zd.classList.remove('over');
zd.ondrop = async e => { e.preventDefault(); zd.classList.remove('over'); for (const f of [...e.dataTransfer.files].filter(f => /\\.zip$/i.test(f.name))) await zipRelease(f); };
$('#zpick').onclick = () => $('#zinput').click(); $('#zinput').onchange = async e => { for (const f of [...e.target.files]) await zipRelease(f); e.target.value = ''; };
const drop = $('#drop'); drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over'); drop.ondrop = async e => { e.preventDefault(); drop.classList.remove('over');
  const ents = [...e.dataTransfer.items || []].map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
  if (ents.some(x => x.isDirectory)) { const fl = [], ps = []; // a folder: read everything in it
    const walk = async (en, path) => { if (en.isFile) { const f = await new Promise((res, rej) => en.file(res, rej)); fl.push(f); ps.push(path + en.name); return; }
      const rd = en.createReader(); let batch; do { batch = await new Promise((res, rej) => rd.readEntries(res, rej)); for (const c of batch) await walk(c, path + en.name + '/'); } while (batch.length); };
    for (const en of ents) await walk(en, ''); return upload(fl, ps); }
  const fs = [...e.dataTransfer.files], zips = fs.filter(f => /\\.zip$/i.test(f.name)); if (zips.length) zips.reduce((p, f) => p.then(() => zipRelease(f, cur)), Promise.resolve()); /* a release zip fills the release that's open */ const rest = fs.filter(f => !/\\.zip$/i.test(f.name)); if (rest.length) upload(rest); };
$('#pick').onclick = () => $('#fileinput').click(); $('#fileinput').onchange = e => { const fl = [...e.target.files], zs = fl.filter(f => /\\.zip$/i.test(f.name)); zs.reduce((p, f) => p.then(() => zipRelease(f, cur)), Promise.resolve()); const rest = fl.filter(f => !zs.includes(f)); if (rest.length) upload(rest); e.target.value = ''; };

/* ---------- accounts and usernames: profiles and names live in Firestore (the developer account may change them; see firestore.rules) ---------- */
const BUILTIN = ['sxteenways', 'jesse', 'alexis', 'dris', 'idris', 'akon', 'west', 'young', 'youngwade', 'sxteen', 'ways', 'thedarkknight', 'walid', 'chrome', 'chromehendrixx', 'cpayne', 'collumm', 'tamed', 'trulytamed', 'aiden', 'johnny', 'lucian', 'bandit', 'sweater', 'angel', 'jayden', 'jay', '16', 'compass', 'admin', 'support', 'help', 'official', 'store', 'marketplace'];
const SYSTEM_NAMES = ['compass', 'admin', 'support', 'help', 'official', 'store', 'marketplace']; /* always held by you so nobody can pose as Compass */
const FSB = 'https://firestore.googleapis.com/v1/projects/' + CFG.projectId + '/databases/(default)/documents';
const fs = async (path, opt = {}) => { if (DEV) return opt.method ? { s: 503, j: { error: { message: 'Firestore (usernames, names and emails) is not used in local test mode.' } } } : { s: 404, j: {} }; const t = await auth.currentUser.getIdToken(); const r = await fetch(FSB + path, { ...opt, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' } }); const j = await r.json().catch(() => ({})); return { s: r.status, j }; };
const fsErr = x => x.s === 403 ? 'Firestore denied the request. Paste the new rules into Firebase (backend/firestore.rules), then try again.' : (x.j.error && x.j.error.message) || 'Firestore error ' + x.s;
const str = f => Object.fromEntries(Object.entries((f && f.fields) || {}).map(([k, v]) => [k, v.stringValue != null ? v.stringValue : v.integerValue]));
const me = () => auth.currentUser.uid, NAME_OK = n => /^[a-z0-9_.]{2,20}$/.test(n), clean = n => String(n || '').trim().replace(/^@+/, '').toLowerCase();
const query = async (coll, field, value) => { const x = await fs(':runQuery', { method: 'POST', body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } }, limit: 500 } }) }); if (x.s !== 200) throw new Error(fsErr(x)); return (x.j || []).filter(d => d.document).map(d => ({ id: d.document.name.split('/').pop(), ...str(d.document) })); };
const nameDoc = async n => { const x = await fs('/usernames/' + encodeURIComponent(n)); return x.s === 404 ? null : x.s === 200 ? str(x.j) : Promise.reject(new Error('Looking up @' + n + ': ' + fsErr(x))); };
const makeName = async (n, uid, isHeld) => { const x = await fs('/usernames?documentId=' + encodeURIComponent(n), { method: 'POST', body: JSON.stringify({ fields: { uid: { stringValue: uid }, at: { stringValue: new Date().toISOString() }, ...(isHeld ? { held: { stringValue: '1' } } : {}) } }) }); if (x.s !== 200) throw new Error(x.s === 409 ? '@' + n + ' is taken' : 'Saving the name @' + n + ': ' + fsErr(x)); };
const dropName = async n => { const x = await fs('/usernames/' + encodeURIComponent(n), { method: 'DELETE' }); if (x.s !== 200 && x.s !== 404) throw new Error('Freeing the name @' + n + ': ' + fsErr(x)); };
async function resolve(q) { // @username, email or account ID → account ID
  q = String(q || '').trim(); if (!q) throw new Error('Type a username, account ID or email');
  if (q.includes('@') && !q.startsWith('@')) { const r = await query('users', 'email', q.toLowerCase()); if (!r.length) throw new Error('No account with that email'); return r[0].id; }
  const n = clean(q); if (NAME_OK(n)) { const d = await nameDoc(n); if (d) return d.uid; if (q.startsWith('@')) throw new Error('Nobody has @' + n); }
  if (!/^[A-Za-z0-9]{6,128}$/.test(q)) throw new Error('No account found'); return q;
}
/* give a username to an account: takes it from your held names if needed, frees their old one (reserved ones come back to you) */
async function setName(uid, n) {
  n = clean(n); if (!NAME_OK(n)) throw new Error('Use 2 to 20 letters, numbers, _ or .');
  const step = (what, x) => { if (x && x.s && x.s !== 200) throw new Error(what + ': ' + fsErr(x)); return x; }; /* say which step Firestore refused */
  const prof = await fs('/users/' + encodeURIComponent(uid)), old = prof.s === 200 ? str(prof.j).username : null; if (prof.s === 403) step('Reading their profile', prof);
  const d = await nameDoc(n);
  if (d && d.uid !== uid) { if (d.uid !== me()) throw new Error('@' + n + ' belongs to another account. Change theirs first.'); await dropName(n); }
  if (!d || d.uid !== uid) await makeName(n, uid);
  const x = await fs('/users/' + encodeURIComponent(uid) + '?updateMask.fieldPaths=username&updateMask.fieldPaths=updated', { method: 'PATCH', body: JSON.stringify({ fields: { username: { stringValue: n }, updated: { stringValue: new Date().toISOString() } } }) });
  if (x.s !== 200) throw new Error('Saving @' + n + ' on their profile: ' + fsErr(x));
  if (old && old !== n) { const od = await nameDoc(old).catch(() => null); if (od && od.uid === uid) { await dropName(old); if (BUILTIN.includes(old) && uid !== me()) await makeName(old, me()).catch(() => {}); } }
  return n;
}
/* reset: every profile document and every username go; the library lists under users/<id>/library stay (deleting a document leaves its subcollections) */
async function listIds(coll) { const out = []; let tok = ''; do { const x = await fs('/' + coll + '?pageSize=300&mask.fieldPaths=uid' + (tok ? '&pageToken=' + encodeURIComponent(tok) : '')); if (x.s !== 200) throw new Error(fsErr(x)); (x.j.documents || []).forEach(d => out.push(decodeURIComponent(d.name.split('/').pop()))); tok = x.j.nextPageToken || ''; } while (tok); return out; }
async function resetProfiles(say) {
  const users = await listIds('users'), names = await listIds('usernames'); let u = 0, n = 0;
  for (const id of users) { const x = await fs('/users/' + encodeURIComponent(id), { method: 'DELETE' }); if (x.s !== 200 && x.s !== 404) throw new Error(fsErr(x)); u++; say('Profiles: ' + u + ' of ' + users.length); }
  for (const nm of names) { if (nm === 'sxteenways') continue; await dropName(nm); n++; say('Usernames: ' + n + ' of ' + (names.length - 1)); }
  if (names.includes('sxteenways')) await dropName('sxteenways'); await makeName('sxteenways', me());
  const x = await fs('/users/' + me() + '?updateMask.fieldPaths=username&updateMask.fieldPaths=updated', { method: 'PATCH', body: JSON.stringify({ fields: { username: { stringValue: 'sxteenways' }, updated: { stringValue: new Date().toISOString() } } }) }); if (x.s !== 200) throw new Error(fsErr(x));
  return { u, n };
}
let held = [];
/* your own username: the one on your profile, else @sxteenways. Every other name you hold is marked held, so the apps never show it as yours. */
async function keepMain() {
  const pr = await fs('/users/' + me()), cur = pr.s === 200 && pr.j && pr.j.fields && pr.j.fields.username && pr.j.fields.username.stringValue, main = cur && held.includes(cur) ? cur : 'sxteenways';
  for (const n of held) { const want = n === main ? '0' : '1'; await fs('/usernames/' + encodeURIComponent(n) + '?updateMask.fieldPaths=held', { method: 'PATCH', body: JSON.stringify({ fields: { held: { stringValue: want } } }) }).catch(() => {}); }
  if (cur !== main && held.includes(main)) await fs('/users/' + me() + '?updateMask.fieldPaths=username', { method: 'PATCH', body: JSON.stringify({ fields: { username: { stringValue: main } } }) }).catch(() => {});
}
async function loadNames() {
  try {
    held = (await query('usernames', 'uid', me())).map(d => d.id);
    const missing = SYSTEM_NAMES.filter(n => !held.includes(n)); // hold the built-in reserved names once, so they all live in this one list
    for (const n of missing) { if (!(await nameDoc(n))) { await makeName(n, me(), true).catch(() => {}); held.push(n); } }
    await keepMain().catch(() => {}); // reserved names never show as your username; yours stays put
    sum('pf-res', held.length + ' held'); held.sort(); $('#r-list').innerHTML = held.length ? held.map(n => '<span class="chip" data-n="' + esc(n) + '">@' + esc(n) + '<button title="Release username" data-drop="' + esc(n) + '">×</button></span>').join('') : '<span class="faint small">None.</span>';
    document.querySelectorAll('#r-list .chip').forEach(c => c.onclick = e => { if (e.target.dataset.drop) return; $('#r-name').value = c.dataset.n; $('#r-to').focus(); });
    document.querySelectorAll('#r-list [data-drop]').forEach(b => b.onclick = async () => { const n = b.dataset.drop; if (!confirm('Let @' + n + ' go? Anyone can claim it after this.')) return; try { await dropName(n); msg('#rmsg', '@' + n + ' is free now', true); loadNames(); } catch (e) { msg('#rmsg', e.message); } });
  } catch (e) { $('#r-list').innerHTML = ''; msg('#rmsg', e.message); sum('pf-res', 'Not available'); }
}
$('#r-hold').onclick = async () => { const ns = $('#r-add').value.split(/[\\s,]+/).map(clean).filter(Boolean), done = [], bad = [];
  for (const n of ns) { if (!NAME_OK(n)) { bad.push('@' + n + ' (2 to 20 letters, numbers, _ or .)'); continue; } try { await makeName(n, me(), true); done.push('@' + n); } catch (e) { bad.push(e.message); } }
  $('#r-add').value = ''; msg('#rmsg', [done.length ? 'Holding ' + done.join(', ') : '', bad.join('. ')].filter(Boolean).join('. '), !bad.length); loadNames(); };
$('#r-add').onkeydown = e => { if (e.key === 'Enter') $('#r-hold').click(); };
$('#r-give').onclick = async () => { try { if (!$('#r-name').value.trim()) throw new Error('Type the name to give'); if (!$('#r-to').value.trim()) throw new Error('Type who gets it: their @username, account ID or email'); const uid = await resolve($('#r-to').value), n = await setName(uid, $('#r-name').value); msg('#rmsg', '@' + n + ' now belongs to ' + uid, true); $('#r-name').value = $('#r-to').value = ''; loadNames(); if (acct && acct.uid === uid) findAcct(uid); } catch (e) { msg('#rmsg', e.message); } };

let acct = null;
const gb = b => (b / 1024 ** 3).toFixed(b < 10 * 1024 ** 3 ? 2 : 0) + ' GB', day = t => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
async function findAcct(q) {
  msg('#amsg', 'Looking…', true);
  try {
    const uid = await resolve(q), prof = await fs('/users/' + encodeURIComponent(uid)), P = prof.s === 200 ? str(prof.j) : {}, A = await api('/v1/admin/account/' + encodeURIComponent(uid));
    acct = { uid, P, A }; msg('#amsg', prof.s === 403 ? fsErr(prof) : '', prof.s !== 403); $('#a-view').hidden = false;
    $('#a-who').textContent = P.username ? '@' + P.username : (P.name || 'No username'); $('#a-mail').textContent = [P.name && P.username ? P.name : '', P.email || ''].filter(Boolean).join(' · '); $('#a-uid').textContent = uid;
    $('#a-roles').textContent = P.roles ? 'Roles: ' + P.roles.split(',').join(', ') : prof.s === 404 ? 'No profile. This person has not set up an account.' : '';
    $('#a-toks').innerHTML = A.tokens.length ? A.tokens.map(t => '<div class="tok"><span><b>' + esc(t.title) + '</b> <span class="faint small">' + esc(t.artist) + ' · #' + t.no + ' of ' + (t.size || '∞') + ' · ' + esc(t.origin) + ' · ' + day(t.minted) + '</span></span><button class="sm" data-tok="' + t.id + '">Take back</button></div>').join('') : '<p class="faint small">No albums.</p>';
    document.querySelectorAll('#a-toks [data-tok]').forEach(b => b.onclick = async () => { const t = A.tokens.find(x => x.id === b.dataset.tok); if (!confirm('Take ' + t.title + ' #' + t.no + ' back from this account? It loses the verified badge.')) return; try { await api('/v1/admin/revoke', { method: 'POST', body: JSON.stringify({ token: t.id }) }); msg('#a-tmsg', t.title + ' taken back', true); findAcct(uid); } catch (e) { msg('#a-tmsg', e.message); } });
    const mine = new Set(A.tokens.map(t => t.release)); $('#a-rel').innerHTML = rels.filter(r => !mine.has(r.id)).map(r => '<option value="' + r.id + '">' + esc(r.title) + ' · ' + esc(r.artist) + (r.size ? ' (' + Math.max(0, r.size - r.minted) + ' left)' : '') + '</option>').join('') || '<option value="">They have every release</option>';
    const C = A.cloud; $('#a-plan-now').textContent = C ? (C.plan === 'trial' ? 'Free trial' : C.plan[0].toUpperCase() + C.plan.slice(1)) + ' · ' + gb(C.bytes) + ' of ' + gb(C.limit) + ' used · ' + (C.until ? (C.until > Date.now() ? 'ends ' : 'ended ') + day(C.until) : 'never ends') + (C.note ? ' · ' + C.note : '') : 'Cloud library not in use.';
    drawerPaint(A.drawer, A.enforced); $('#a-pro').checked = !!(C && C.pro);
    $('#a-plan').value = !C || C.plan === 'trial' ? 'trial' : [...$('#a-plan').options].some(o => o.value === C.plan) ? C.plan : 'custom'; planForm(C); $('#a-note').value = C ? C.note : ''; accSums(); sendsLoad(uid);
  } catch (e) { $('#a-view').hidden = true; acct = null; msg('#amsg', e.message); }
}
const sz = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1024 ** 3 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1024 ** 3).toFixed(2) + ' GB';
function drawerPaint(D, enforced) { D = D || { bytes: 0, files: 0, list: [] };
  $('#a-dr-rule').textContent = enforced ? 'Plan rules are ON: drawer sync and the storage tools need Artist or higher.' : 'Plan rules are OFF (ENFORCE_PLANS is not set on the worker): every signed-in account gets the full drawer. Set ENFORCE_PLANS=1 on the worker to turn them on.';
  $('#a-dr-sum').textContent = D.files ? D.files + ' file' + (D.files === 1 ? '' : 's') + ' · ' + sz(D.bytes) + ' of drawer files in the cloud. Names are scrambled ids; contents are never shown here.' : 'No drawer files in the cloud.';
  $('#a-dr-list').innerHTML = (D.list || []).map(function (f) { return '<div class="tok"><span><code>' + esc(f[0]) + '</code> <span class="faint small">' + sz(f[1]) + '</span></span><button class="sm" data-drk="' + esc(f[0]) + '">Take down</button></div>'; }).join('');
  document.querySelectorAll('#a-dr-list [data-drk]').forEach(function (b) { b.onclick = async function () { if (!confirm('Take this drawer file down? It is deleted from their cloud and their storage is freed. Their computer keeps its copy.')) return;
    try { const r = await api('/v1/admin/drawer/remove', { method: 'POST', body: JSON.stringify({ uid: acct.uid, key: b.dataset.drk }) }); drawerPaint(r.drawer); msg('#a-dr-msg', 'Taken down', true); } catch (e) { msg('#a-dr-msg', e.message); } }; }); }
const PLAN_GB = { listener: 100, artist: 500, producer: 1024, collective: 3072, label: 10240, supporter: 500 };
function planForm(C) { const k = $('#a-plan').value; $('#a-gb').disabled = k !== 'custom'; $('#a-until').disabled = k === 'trial';
  $('#a-gb').value = PLAN_GB[k] ? PLAN_GB[k] : k === 'trial' ? 5 : C && C.plan !== 'trial' ? Math.round(C.limit / 1024 ** 3) : 50;
  $('#a-until').value = k !== 'trial' && C && C.until && C.plan !== 'trial' && C.plan === k ? new Date(C.until).toISOString().slice(0, 10) : ''; }
$('#a-pro').onchange = async function () { try { await api('/v1/admin/pro', { method: 'POST', body: JSON.stringify({ uid: acct.uid, pro: $('#a-pro').checked }) }); msg('#a-promsg', 'Saved', true); } catch (e) { msg('#a-promsg', e.message); $('#a-pro').checked = !$('#a-pro').checked; } };
/* Send to phone (bh-sendphone): what is waiting for this account and its last 7 days */
async function sendsLoad(uid) { const box = $('#a-sends'); box.textContent = 'Looking…'; msg('#a-sends-msg', '');
  try { const j = await api('/v1/admin/sends/' + encodeURIComponent(uid)); if (!acct || acct.uid !== uid) return;
    box.innerHTML = '<div><b>' + j.pending + '</b> waiting · <b>' + gb(j.bytes) + '</b> on the way' + (j.oldest ? ' · oldest ' + day(j.oldest) : '') + '</div><div class="mt">Last 7 days: <b>' + j.week.files + '</b> sent (' + gb(j.week.bytes) + '), <b>' + j.week.done + '</b> downloaded. Daily limit ' + gb(j.dayMax) + '.</div>'
      + (j.days.length ? '<div class="mt">' + j.days.map(d => esc(d.day) + ': ' + d.files + ' sent, ' + d.done + ' downloaded, ' + gb(d.bytes)).join('<br>') + '</div>' : '');
    $('#a-sends-clear').disabled = !j.pending; sum('ac-sends', j.pending + ' waiting · ' + gb(j.bytes)); }
  catch (e) { box.textContent = e.message; } }
$('#a-sends-clear').onclick = async () => { if (!acct || !confirm('Clear everything waiting to be downloaded for this account? Their phone will not get these songs.')) return;
  try { const r = await api('/v1/admin/sends/clear', { method: 'POST', body: JSON.stringify({ uid: acct.uid }) }); msg('#a-sends-msg', 'Cleared ' + r.cleared + ' song' + (r.cleared === 1 ? '' : 's'), true); sendsLoad(acct.uid); } catch (e) { msg('#a-sends-msg', e.message); } };
$('#a-plan').onchange = () => planForm(acct && acct.A.cloud);
const findNew = () => { ['#a-nmsg', '#a-tmsg', '#a-pmsg'].forEach(i => msg(i, '')); findAcct($('#a-q').value); };
/* every account: Firestore profiles (name, username, email) joined with cloud records from the server, newest first; click one to open it */
let allAccts = [];
async function listAccts() { msg('#amsg', 'Loading accounts…', true);
  try { const users = []; let tok = '';
    if (!DEV) do { const x = await fs('/users?pageSize=300' + (tok ? '&pageToken=' + encodeURIComponent(tok) : '')); if (x.s !== 200) throw new Error(fsErr(x)); (x.j.documents || []).forEach(d => users.push({ uid: d.name.split('/').pop(), ...str(d) })); tok = x.j.nextPageToken || ''; } while (tok && users.length < 10000);
    const cl = (await api('/v1/admin/accounts')).accounts || [], byId = new Map(cl.map(c => [c.uid, c]));
    allAccts = users.map(u => ({ ...u, cloud: byId.get(u.uid) || null })); const seen = new Set(users.map(u => u.uid)); cl.filter(c => !seen.has(c.uid)).forEach(c => allAccts.push({ uid: c.uid, cloud: c }));
    allAccts.sort((a, b) => ((b.cloud && b.cloud.libraryAt) || Date.parse(b.updated || '') || 0) - ((a.cloud && a.cloud.libraryAt) || Date.parse(a.updated || '') || 0));
    msg('#amsg', ''); $('#a-list').hidden = false; drawAccts(); } catch (e) { msg('#amsg', e.message); } }
function drawAccts() { const q = $('#a-filter').value.trim().toLowerCase(), L = allAccts.filter(a => !q || [a.name, a.username, a.email, a.uid].some(v => String(v || '').toLowerCase().includes(q)));
  $('#a-count').textContent = L.length + ' of ' + allAccts.length + ' accounts';
  const rows = $('#a-rows'); rows.textContent = '';
  for (const a of L) { const tr = document.createElement('tr'), C = a.cloud, cell = (t, s, l) => { const td = document.createElement('td'); if (l) { td.dataset.l = l; td.className = 'il'; } td.textContent = t; if (s) { const sm = document.createElement('small'); sm.textContent = s; td.appendChild(sm); } tr.appendChild(td); };
    cell(a.username ? '@' + a.username : (a.name || 'No profile'), a.username && a.name ? a.name : a.uid); cell(a.email || '', '', 'Email');
    cell(C ? (C.plan === 'trial' ? 'Free trial' : C.plan[0].toUpperCase() + C.plan.slice(1)) + ' · ' + gb(C.limit) : 'No cloud yet', C && C.until ? (C.canUpload ? 'until ' : 'ended ') + day(C.until) : '', 'Plan');
    cell(C ? gb(C.bytes) : '', '', 'Used'); cell(C && C.libraryAt ? day(C.libraryAt) : '', '', 'Last sync');
    tr.onclick = () => { $('#a-q').value = a.uid; findNew(); $('#a-view').scrollIntoView({ behavior: 'smooth', block: 'start' }); }; rows.appendChild(tr); } }
$('#a-all').onclick = listAccts; $('#a-filter').oninput = drawAccts;
$('#a-find').onclick = findNew; $('#a-q').onkeydown = e => { if (e.key === 'Enter') findNew(); };
$('#z-go').onclick = async () => { if ($('#z-ok').value.trim() !== 'RESET') return msg('#z-msg', 'Type RESET first'); const b = $('#z-go'); b.disabled = true;
  try { const r = await resetProfiles(t => msg('#z-msg', t, true)); $('#z-ok').value = ''; msg('#z-msg', 'Done: ' + r.u + ' profiles and ' + r.n + ' usernames cleared. You are @sxteenways.', true); loadNames(); } catch (e) { msg('#z-msg', e.message); } b.disabled = false; };
$('#a-rename').onclick = async () => { try { const n = await setName(acct.uid, $('#a-name').value); $('#a-name').value = ''; msg('#a-nmsg', 'Username is now @' + n + '. Their app shows it next time it loads the profile.', true); findAcct(acct.uid); loadNames(); } catch (e) { msg('#a-nmsg', e.message); } };
$('#a-give').onclick = async () => { const rel = $('#a-rel').value; if (!rel) return; try { const r = await api('/v1/admin/grant', { method: 'POST', body: JSON.stringify({ uid: acct.uid, release: rel }) }); msg('#a-tmsg', r.already ? 'They already had it' : 'Given: copy #' + r.no, true); load().then(() => findAcct(acct.uid)); } catch (e) { msg('#a-tmsg', e.message); } };
$('#a-plan-save').onclick = async () => { const k = $('#a-plan').value, u = $('#a-until').value;
  try { await api('/v1/admin/plan', { method: 'POST', body: JSON.stringify({ uid: acct.uid, plan: k, gb: +$('#a-gb').value, until: k !== 'trial' && u ? new Date(u + 'T23:59:59').getTime() : null, note: $('#a-note').value }) }); msg('#a-pmsg', 'Plan saved', true); findAcct(acct.uid); } catch (e) { msg('#a-pmsg', e.message); } };

/* ---------- Store front editor: live preview drawn like the app, banner upload, and a template image ---------- */
let front = {};
const sfv = id => $(id).value.trim();
function sfPaint() {
  const W = +$('#sf-w').value, box = $('#sf-scale'), page = $('#sf-page'), k = Math.min(1, box.clientWidth / W);
  page.style.width = W + 'px'; page.style.transform = 'scale(' + k + ')'; box.style.height = Math.ceil(page.offsetHeight * k) + 'px';
  const listed = rels.filter(r => r.listed), feat = rels.find(r => r.id === $('#s-feat').value) || listed[0] || null, hero = $('#pv-hero');
  $('#pv-ptitle').textContent = sfv('#s-ptitle') || 'Music Store'; $('#pv-psub').textContent = sfv('#s-psub') || 'New releases from artists on Compass.';
  $('#pv-kick').textContent = sfv('#s-kicker') || 'New release'; $('#pv-title').textContent = sfv('#s-title') || (feat ? feat.title : 'Album title'); $('#pv-sub').textContent = sfv('#s-sub') || (feat ? feat.artist : 'Artist'); $('#pv-btn').textContent = sfv('#s-btn') || 'View album';
  const img = front.image ? front.image : feat && feat.cover ? '/v1/store/' + feat.id + '/cover?v=' + (feat.updated || 0) : '';
  hero.style.backgroundImage = img ? "url('" + img + "')" : 'none';
  const sh = +$('#s-shade').value / 100, dark = $('#s-ink').value === 'dark'; $('#s-shadev').textContent = Math.round(sh * 100) + '%';
  $('#pv-shade').style.background = dark ? 'linear-gradient(0deg, rgba(255,255,255,' + sh + '), transparent 70%)' : 'linear-gradient(0deg, rgba(0,0,0,' + sh + '), transparent 70%)';
  hero.classList.toggle('dark', dark); hero.classList.toggle('center', $('#s-align').value === 'center');
  // safe area: the middle 2200 x 440 of a 3000 x 600 image, as it lands at this width
  const hw = hero.clientWidth, hh = 240, sc = Math.max(hw / 3000, hh / 600), g = $('#pv-safe'); g.hidden = !$('#sf-guides').checked; g.style.width = Math.round(2200 * sc) + 'px'; g.style.height = Math.round(440 * sc) + 'px';
  $('#sf-rm').hidden = !front.image;
}
['#s-ptitle', '#s-psub', '#s-kicker', '#s-title', '#s-sub', '#s-btn', '#s-shade'].forEach(id => $(id).addEventListener('input', sfPaint));
['#s-feat', '#s-ink', '#s-align', '#sf-w', '#sf-guides'].forEach(id => $(id).addEventListener('change', sfPaint));
addEventListener('resize', () => { if (page === 'store') sfPaint(); });
async function sfUpload(file) {
  if (!file || !/^image\\/(jpeg|png|webp)$/.test(file.type)) return msg('#smsg3', 'Use a JPG, PNG or WebP image.');
  const dim = await new Promise(r => { const im = new Image(); im.onload = () => r([im.naturalWidth, im.naturalHeight]); im.onerror = () => r([0, 0]); im.src = URL.createObjectURL(file); });
  const warn = !dim[0] ? '' : dim[0] < 2400 ? ' It is ' + dim[0] + ' × ' + dim[1] + ', so it will look soft on big screens (3000 × 600 is best).' : Math.abs(dim[0] / dim[1] - 5) > .6 ? ' It is ' + dim[0] + ' × ' + dim[1] + ' (not 5 : 1), so more of it gets cropped.' : '';
  msg('#smsg3', 'Uploading…', true);
  try { const r = await api('/v1/admin/front/image', { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }); front = r.front; sfPaint(); msg('#smsg3', 'Banner image saved. It shows in the app right away.' + warn, !warn); } catch (e) { msg('#smsg3', e.message); }
}
$('#sf-pick').onclick = () => $('#sf-file').click(); $('#sf-file').onchange = e => { sfUpload(e.target.files[0]); e.target.value = ''; };
$('#sf-rm').onclick = async () => { if (!confirm('Remove the banner image? The banner release cover is used instead.')) return; const r = await api('/v1/admin/front/image', { method: 'DELETE' }); front = r.front; sfPaint(); msg('#smsg3', 'Banner image removed', true); };
{ const b = $('#sf-scale'); b.ondragover = e => { e.preventDefault(); b.classList.add('over'); }; b.ondragleave = () => b.classList.remove('over'); b.ondrop = e => { e.preventDefault(); b.classList.remove('over'); sfUpload(e.dataTransfer.files[0]); }; }
/* the template: 3000 x 600 with the safe area, the text zone and example words at their real size and place */
function sfTemplate() {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 600; const x = c.getContext('2d'), k = 3000 / 1300;
  const g = x.createLinearGradient(0, 0, 3000, 600); g.addColorStop(0, '#2b3a55'); g.addColorStop(1, '#5a2a3a'); x.fillStyle = g; x.fillRect(0, 0, 3000, 600);
  x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, 3000, 600);
  x.setLineDash([24, 16]); x.lineWidth = 6; x.strokeStyle = '#3ccf7a'; x.strokeRect(400, 80, 2200, 440);
  x.strokeStyle = '#f5a623'; x.strokeRect(10, 220, 1200, 370); x.setLineDash([]);
  x.font = 'bold 34px Arial'; x.fillStyle = '#3ccf7a'; x.fillText('SAFE AREA  2200 × 440  (always visible)', 424, 128);
  x.fillStyle = '#f5a623'; x.fillText('WORDS  1200 × 380  (keep calm)', 34, 262);
  x.fillStyle = 'rgba(255,255,255,.55)'; x.font = 'bold 30px Arial'; x.fillText('3000 × 600 px', 2700, 50); x.fillText('cropped in narrow windows', 2560, 580); x.fillText('cropped in narrow windows', 20, 50);
  const pad = 22 * k, bottom = 600 - pad; x.fillStyle = '#fff';
  x.font = 'bold ' + Math.round(34 * k) + 'px Arial'; const btnW = x.measureText('View album').width * .42 + 32 * k;
  x.fillStyle = '#f4f4f2'; const by = bottom - 36 * k; x.beginPath(); x.roundRect ? x.roundRect(pad, by, btnW, 36 * k, 18 * k) : x.rect(pad, by, btnW, 36 * k); x.fill();
  x.fillStyle = '#0b0b0c'; x.font = 'bold ' + Math.round(13 * k) + 'px Arial'; x.fillText('View album', pad + 16 * k, by + 24 * k);
  x.fillStyle = 'rgba(255,255,255,.85)'; x.font = Math.round(14 * k) + 'px Arial'; x.fillText('Artist name', pad, by - 18 * k);
  x.fillStyle = '#fff'; x.font = 'bold ' + Math.round(32 * k) + 'px Arial'; x.fillText('Album title', pad, by - 46 * k);
  x.fillStyle = 'rgba(255,255,255,.8)'; x.font = 'bold ' + Math.round(12 * k) + 'px Arial'; x.fillText('N E W   R E L E A S E', pad, by - 92 * k);
  return c;
}
{ const c = sfTemplate(); $('#sf-tplimg').src = c.toDataURL('image/jpeg', .85); $('#sf-tpl').onclick = () => c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'compass-store-banner-template-3000x600.png'; a.click(); }, 'image/png'); }

/* ---------- pages that only need loading when shown ---------- */
SHOW.store = () => requestAnimationFrame(sfPaint);
SHOW.sales = () => { if (!salesWeeks) loadSales(); };
SHOW.accounts = () => {};
/* Cloud storage by account (the overview's Cloud storage used tile opens this) */
SHOW.storage = async () => { try { const L = (await api('/v1/admin/storage')).accounts, tot = L.reduce((a, x) => a + x.bytes, 0);
    $('#st-sum').textContent = gb(tot) + ' · ' + fmtN(L.length) + ' account' + (L.length === 1 ? '' : 's');
    $('#st-rows').innerHTML = L.length ? '<table class="t stack"><thead><tr><th>Account</th><th>Plan</th><th>Used</th><th>Of</th><th>%</th><th>Files</th><th>Library + edits</th></tr></thead><tbody>' + L.map(x => { const lim = x.limit || 0, pc = lim ? Math.round(x.bytes / lim * 100) : null;
      return '<tr title="' + esc(x.uid + (x.note ? ' · ' + x.note : '')) + '"><td><b>' + esc(x.name || x.handle || x.uid) + '</b>' + (x.handle ? ' <span class="faint small">@' + esc(x.handle) + '</span>' : '') + '</td><td>' + esc(x.plan) + (x.until ? ' <span class="faint small">until ' + esc(new Date(x.until).toISOString().slice(0, 10)) + '</span>' : '') + '</td><td><b>' + esc(gb(x.bytes)) + '</b></td><td>' + (lim ? esc(gb(lim)) : '<span class="faint">trial</span>') + '</td><td' + (pc >= 90 ? ' style="color:#ff6b6b;font-weight:700"' : '') + '>' + (pc == null ? '' : pc + '%') + '</td><td>' + esc(gb(Math.max(0, x.bytes - x.lib - x.edits))) + '</td><td>' + esc(gb(x.lib + x.edits)) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="faint">No one uses the cloud yet.</p>';
  } catch (e) { $('#st-rows').innerHTML = '<div class="note bad">' + esc(e.message) + '</div>'; } };
$('#st-refresh').onclick = () => SHOW.storage();

/* ---------- Artists: profiles with Artist profiles, and release artist names linked to nobody (routes in src/artists.js) ---------- */

/* Partners (src/partner.js): grant or revoke the flag, see what each partner published, take a release down or restore it */
let PT = null;
const ptWhen = t => t ? new Date(t).toISOString().slice(0, 10) : '';
async function loadPartners() { try { PT = (await api('/v1/admin/partners')).partners; $('#pt-na').hidden = true; drawPartners(); } catch (e) { PT = null; $('#pt-na').hidden = false; $('#pt-na').innerHTML = '<b>Partners could not load.</b> ' + esc(e.message) + ' (apply migration 034 first if this is new)'; $('#pt-rows').innerHTML = ''; } }
async function loadApps() { try { const L = (await api('/v1/admin/partner-apps')).apps; const pend = L.filter(x => x.status === 'pending').length; $('#pa-count').textContent = pend + ' waiting';
    $('#pa-rows').innerHTML = L.map(x => '<div class="inline" style="margin-bottom:8px" data-u="' + esc(x.uid) + '"><span><b>' + esc(x.artist || x.name || x.handle || x.uid) + '</b> ' + (x.handle ? '<span class="faint small">@' + esc(x.handle) + '</span> ' : '') + '<span class="badge">' + esc(x.plan) + ' plan</span> ' + (x.status === 'pending' ? '<span class="badge warn">Waiting</span>' : '<span class="badge ' + (x.status === 'approved' ? 'ok' : '') + '">' + (x.status === 'approved' ? 'Approved' : 'Turned down') + '</span>') + '<span class="faint small"> ' + ptWhen(x.created) + (x.note ? ' · ' + esc(x.note) : '') + '</span></span><span class="grow"></span>'
      + (x.status === 'pending' ? '<button class="sm primary" data-pa="approve">Approve</button><button class="sm" data-pa="reject">Turn down</button>' : '') + '</div>').join('') || '<p class="faint">No applications yet.</p>'; } catch (e) { $('#pa-rows').innerHTML = '<p class="faint">' + esc(e.message) + '</p>'; } }
$('#pa-rows').addEventListener('click', async e => { const b = e.target.closest('[data-pa]'); if (!b) return; b.disabled = true; try { await api('/v1/admin/partner-apps/' + encodeURIComponent(b.closest('[data-u]').dataset.u) + '/' + b.dataset.pa, { method: 'POST', body: '{}' }); msg('#pa-msg', 'Done', true); loadApps(); loadPartners(); } catch (er) { msg('#pa-msg', er.message); b.disabled = false; } });
SHOW.partners = () => { loadApps(); return loadPartners(); }; $('#pt-refresh').onclick = () => loadPartners();
function drawPartners() { $('#pt-count').textContent = PT.length + ' partner' + (PT.length === 1 ? '' : 's');
  $('#pt-rows').innerHTML = PT.map(p => '<div class="sub" data-u="' + esc(p.uid) + '"><div class="inline"><b>' + esc(p.artist || p.name || p.handle || p.uid) + '</b> ' + (p.handle ? '<span class="faint small">@' + esc(p.handle) + '</span> ' : '') + '<code>' + esc(p.partner_id) + '</code> ' + (p.revoked_at ? '<span class="badge warn">Revoked</span>' : '<span class="badge ok">Partner</span>') + '<span class="grow"></span>'
    + (p.revoked_at ? '<button class="sm" data-pt="grant">Make partner again</button>' : '<button class="sm danger" data-pt="revoke">Revoke</button>') + '</div><div class="faint small">Since ' + ptWhen(p.granted_at) + (p.granted_by ? ' by ' + esc(p.granted_by) : '') + (p.note ? ' · ' + esc(p.note) : '') + ' · account ' + esc(p.uid) + '</div>'
    + (p.releases.length ? p.releases.map(r => '<div class="inline" style="margin-top:6px" data-r="' + esc(r.id) + '"><span><b>' + esc(r.title) + '</b> <span class="faint small">' + esc(r.artist) + (r.edition ? ' · ' + esc(r.edition) : '') + '</span></span> ' + (r.down ? '<span class="badge warn" title="' + esc(r.down.note || '') + '">Taken down</span>' : r.listed ? '<span class="badge ok">In the Store</span>' : '<span class="badge">Draft</span>') + '<span class="grow"></span>'
      + (r.down ? '<button class="sm" data-pt="restore">Restore</button><button class="sm" data-pt="relist">Restore and list</button>' : '<button class="sm danger" data-pt="down">Take down</button>') + '</div>').join('') : '<div class="faint small" style="margin-top:6px">Nothing published yet.</div>') + '</div>').join('') || '<p class="faint">No partners yet.</p>'; }
$('#pt-grant').onclick = async () => { const h = $('#pt-handle').value.trim(); if (!h) return msg('#pt-gmsg', 'Type the username');
  try { const r = await api('/v1/admin/partners', { method: 'POST', body: JSON.stringify({ handle: h, note: $('#pt-note').value }) }); msg('#pt-gmsg', h + ' is a partner: ' + r.partner_id, true); $('#pt-handle').value = $('#pt-note').value = ''; loadPartners(); } catch (e) { msg('#pt-gmsg', e.message); } };
$('#pt-rows').addEventListener('click', async e => { const b = e.target.closest('[data-pt]'); if (!b) return; const row = b.closest('[data-r]'), box = b.closest('[data-u]'), a = b.dataset.pt; b.disabled = true;
  try { if (a === 'revoke') { if (!confirm('Take the partner flag away? Their releases stay in the Store; they cannot publish more.')) { b.disabled = false; return; } await api('/v1/admin/partners/' + encodeURIComponent(box.dataset.u) + '/revoke', { method: 'POST', body: '{}' }); }
    else if (a === 'grant') { const p = PT.find(x => x.uid === box.dataset.u); await api('/v1/admin/partners', { method: 'POST', body: JSON.stringify({ uid: p.uid }) }); }
    else if (a === 'down') { const note = prompt('Why is it being taken down? (optional, kept in the audit trail)'); if (note === null) { b.disabled = false; return; } await api('/v1/admin/partner-release/' + encodeURIComponent(row.dataset.r) + '/takedown', { method: 'POST', body: JSON.stringify({ note }) }); }
    else await api('/v1/admin/partner-release/' + encodeURIComponent(row.dataset.r) + '/restore', { method: 'POST', body: JSON.stringify({ relist: a === 'relist' }) });
    msg('#pt-msg', 'Done', true); await loadPartners(); } catch (er) { msg('#pt-msg', er.message); b.disabled = false; } });
let AR = null, arCur = null, arTop = [], arSongs = [], arAcc = '', arBg = {};
const initial = a => esc(String(a.artist || a.name || a.handle || '?').trim().charAt(0).toUpperCase() || '?');
const avHtml = (a, big) => '<div class="av' + (big ? ' big' : '') + '"' + (a.avatar ? ' style="background-image:url(&quot;' + esc(a.avatar) + '&quot;)"' : '') + '>' + (a.avatar ? '' : initial(a)) + '</div>';
const relOf = id => rels.find(r => r.id === id), relTitle = id => { const r = relOf(id); return r ? r.title : id; };
const songName = f => String(f).replace(/\\.[a-z0-9]+$/i, '');
async function loadArtists() {
  try { AR = await api('/v1/admin/artists'); AR.artists = AR.artists || []; AR.unlinked = AR.unlinked || []; $('#ar-na').hidden = true; $('#ar-body').hidden = false; drawArtists(); return true; }
  catch (e) { AR = null; const na = /^(404|405|Not found)$/.test(e.message); $('#ar-na').hidden = false; $('#ar-body').hidden = true;
    $('#ar-na').innerHTML = na ? '<b>Artist profiles are not available yet.</b> This server does not have the artist routes. Releases still link to an artist with the Artist profile field in the release editor.' : '<b>Artists could not load.</b> ' + esc(e.message); return false; } }
async function arReload() { AR = await api('/v1/admin/artists'); AR.artists = AR.artists || []; AR.unlinked = AR.unlinked || []; if (arCur) arCur = AR.artists.find(x => x.handle === arCur.handle) || arCur; }
SHOW.artists = async rest => { const h = rest[0];
  if (!h) { $('#ar-list').hidden = false; $('#ar-edit').hidden = true; arCur = null; return loadArtists(); }
  if (!AR || !AR.artists.some(a => a.handle.toLowerCase() === h.toLowerCase())) await loadArtists();
  openArtist(h); };
$('#ar-refresh').onclick = () => loadArtists(); $('#ar-q').oninput = () => AR && drawArtists();
function drawArtists() { const q = $('#ar-q').value.trim().toLowerCase();
  const L = AR.artists.filter(a => !q || [a.artist, a.name, a.handle].concat(a.releases.map(relTitle)).some(v => String(v || '').toLowerCase().includes(q)));
  $('#ar-count').textContent = L.length === AR.artists.length ? L.length + ' artist' + (L.length === 1 ? '' : 's') : L.length + ' of ' + AR.artists.length;
  $('#ar-rows').innerHTML = L.map(a => '<div class="arow" data-h="' + esc(a.handle) + '" tabindex="0" role="link">' + avHtml(a) + '<div class="grow"><b>' + esc(a.artist || a.name || '@' + a.handle) + '</b> ' + (a.verified ? '<span class="badge ok">Verified</span> ' : '') + (a.noProfile ? '<span class="badge warn">No profile yet</span> ' : a.artist_on === false ? '<span class="badge">Artist profile off</span>' : '')
    + '<div class="faint small">@' + esc(a.handle) + ' · ' + a.releases.length + ' release' + (a.releases.length === 1 ? '' : 's') + (a.releases.length ? ': ' + esc(a.releases.map(relTitle).join(', ')) : '') + '</div></div>' + ic('chevR', 18) + '</div>').join('') || '<p class="faint">' + (q ? 'No artist matches.' : 'No artist profiles yet.') + '</p>';
  sum('ar-unl', AR.unlinked.length ? AR.unlinked.length + ' name' + (AR.unlinked.length === 1 ? '' : 's') + ' · ' + AR.unlinked.reduce((n, u) => n + u.releases.length, 0) + ' releases' : 'None');
  const U = AR.unlinked.filter(u => !q || [u.artist].concat(u.releases.map(relTitle)).some(v => String(v || '').toLowerCase().includes(q)));
  $('#ar-unl').innerHTML = U.map(u => '<div class="frow" data-i="' + AR.unlinked.indexOf(u) + '"><div class="grow" style="min-width:0"><b>' + esc(u.artist) + '</b><div class="faint small">' + esc(u.releases.map(relTitle).join(', ')) + '</div></div><input placeholder="@username" aria-label="Username for ' + esc(u.artist) + '" autocomplete="off" style="flex:0 1 190px"><button class="sm primary" data-link>Link</button></div>').join('') || '<p class="faint">' + (q ? 'No name matches.' : 'Every release is linked to a profile.') + '</p>'; }
$('#ar-rows').addEventListener('click', e => { const r = e.target.closest('.arow'); if (r) go('#/artists/' + encodeURIComponent(r.dataset.h)); });
$('#ar-rows').addEventListener('keydown', e => { const r = e.target.closest('.arow'); if (r && e.key === 'Enter') go('#/artists/' + encodeURIComponent(r.dataset.h)); });
$('#ar-unl').addEventListener('click', async e => { const b = e.target.closest('[data-link]'); if (!b) return; const row = b.closest('.frow'), u = AR.unlinked[+row.dataset.i], h = clean(row.querySelector('input').value);
  if (!h) return msg('#ar-umsg', 'Type the username of ' + u.artist + "'s Compass profile");
  b.disabled = true; try { await api('/v1/admin/relink', { method: 'POST', body: JSON.stringify({ ids: u.releases, handle: h }) }); msg('#ar-umsg', u.releases.length + ' release' + (u.releases.length === 1 ? '' : 's') + ' by ' + u.artist + ' linked to @' + h, true); await load(); await loadArtists(); } catch (er) { msg('#ar-umsg', er.message); b.disabled = false; } });
$('#ar-unl').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.closest('.frow').querySelector('[data-link]').click(); });
$('#ae-back').onclick = () => go('#/artists');
function openArtist(h) { const a = AR && AR.artists.find(x => x.handle.toLowerCase() === h.toLowerCase());
  if (!a) { $('#ar-list').hidden = false; $('#ar-edit').hidden = true; if (AR) { $('#ar-na').hidden = false; $('#ar-na').textContent = 'There is no artist profile @' + h + '.'; } return; }
  arCur = a; $('#ar-list').hidden = true; $('#ar-edit').hidden = false; const pg = a.page || {}, S = pg.sections || {};
  document.title = (a.artist || '@' + a.handle) + ' · Artists · Compass Admin';
  const av = $('#ae-av'); av.style.backgroundImage = a.avatar ? 'url("' + a.avatar + '")' : ''; av.textContent = a.avatar ? '' : String(a.artist || a.name || a.handle || '?').trim().charAt(0).toUpperCase();
  $('#ae-title').textContent = a.artist || a.name || '@' + a.handle; $('#ae-sub').innerHTML = '@' + esc(a.handle) + (a.verified ? ' <span class="badge ok">Verified</span>' : '') + (a.name && a.name !== a.artist ? ' · ' + esc(a.name) : '');
  $('#ae-view').href = '/artist/' + encodeURIComponent(a.handle); $('#ae-on').checked = a.artist_on !== false;
  $('#ae-name').value = a.artist || ''; arRule(a);
  $('#ae-tag').value = pg.tagline || ''; tagN(); arAcc = /^#[0-9a-f]{6}$/i.test(pg.accent || '') ? pg.accent : ''; accUI();
  $('#ae-pos').value = pg.heroPos != null ? pg.heroPos : 50; heroUI(); aboutUI(a);
  arTop = Array.isArray(pg.top) ? pg.top.filter(t => t && t.r && t.s).slice(0, 10) : []; ['latest', 'top', 'albums', 'cds', 'about'].forEach(k => { $('#ae-s-' + k).checked = S[k] !== false; });
  arBg = Object.assign({ kind: 'color', color: '#11161e', color2: '#3a4a66' }, pg.cdbg || {}); bgUI(); arRels(pg.featured || '');
  ['#ae-onmsg', '#ae-nmsg', '#ae-hmsg', '#ae-bmsg', '#ae-msg', '#ae-rmsg'].forEach(i => msg(i)); }
const aboutN = () => { $('#ae-bion').textContent = '(' + $('#ae-bio').value.length + ' of 160)'; };
function aboutUI(a) { const o = (a || arCur).own || {}; $('#ae-bio').value = o.bio || ''; $('#ae-loc').value = o.location || ''; $('#ae-web').value = o.website || ''; $('#ae-ig').value = o.instagram ? '@' + o.instagram : ''; $('#ae-tt').value = o.tiktok ? '@' + o.tiktok : ''; aboutN(); avUI(); }
function avUI() { const o = (arCur && arCur.own) || {}, el = $('#ae-pav'); el.style.backgroundImage = o.avatar ? 'url("' + o.avatar + '")' : ''; el.textContent = o.avatar ? '' : String(arCur.artist || arCur.name || arCur.handle || '?').trim().charAt(0).toUpperCase(); $('#ae-arm').hidden = !o.avatar;
  sum('a-about', [o.avatar ? 'Picture' : 'No picture', o.bio ? 'bio set' : 'no bio', [o.website, o.instagram, o.tiktok].filter(Boolean).length + ' links'].join(' · ')); }
$('#ae-bio').oninput = aboutN;
function arRule(a) { const now = Date.now(), next = a.artist_next || 0, open = !!a.artist_unlock || !next || next <= now;
  $('#ae-rule').innerHTML = '<span>Last changed <b>' + (a.artist_changed ? esc(day(a.artist_changed)) : 'never') + '</b></span><span>Next change <b>' + (a.artist_unlock ? 'now (support allowed it)' : open ? 'now' : esc(day(next))) + '</b></span>' + (a.artist_unlock ? '<span>Support unlock <b>not used yet</b></span>' : '');
  sum('a-prof', [$('#ae-on').checked ? 'On' : 'Off', a.artist || 'no artist name', open ? 'can change name now' : 'next change ' + day(next)].join(' · '));
  $('#ae-unlock').disabled = open; $('#ae-unlock').title = open ? 'They can already change it' : ''; }
const tagN = () => { $('#ae-tagn').textContent = '(' + $('#ae-tag').value.length + ' of 120)'; pageSum(); }; $('#ae-tag').oninput = tagN;
function pageSum() { if (!arCur) return; const n = ['latest', 'top', 'albums', 'cds', 'about'].filter(k => $('#ae-s-' + k).checked).length, f = relOf($('#ae-feat').value);
  sum('a-page', [$('#ae-tag').value.trim() ? 'Tagline set' : 'No tagline', arAcc ? 'accent ' + arAcc.toUpperCase() : 'default accent', 'featured: ' + (f ? f.title : 'newest'), n + ' of 5 sections'].join(' · ')); }
['#ae-feat', '#ae-s-latest', '#ae-s-top', '#ae-s-albums', '#ae-s-cds', '#ae-s-about'].forEach(id => $(id).addEventListener('change', pageSum));
function accUI() { $('#ae-accv').textContent = arAcc ? arAcc.toUpperCase() : 'None: the page uses its default colour'; if (arAcc) $('#ae-acc').value = arAcc; $('#ae-accx').hidden = !arAcc; pageSum(); }
$('#ae-acc').oninput = () => { arAcc = $('#ae-acc').value; accUI(); }; $('#ae-accx').onclick = () => { arAcc = ''; accUI(); };
function heroUI() { const pos = +$('#ae-pos').value, h = arCur && arCur.hero, el = $('#ae-hero'); el.style.backgroundImage = h ? 'url("' + h + '")' : 'none'; el.classList.toggle('none', !h); el.style.backgroundPosition = '50% ' + pos + '%';
  $('#ae-herot').textContent = h ? 'Focus ' + pos + '% from the top' : 'No picture'; $('#ae-posv').textContent = '(' + pos + '%)'; $('#ae-hrm').hidden = !h; $('#ae-pos').disabled = !h; sum('a-hero', h ? 'Picture · focus ' + pos + '%' : 'None'); }
$('#ae-pos').oninput = heroUI;
function bgUI() { const k = arBg.kind, sw = $('#ae-sw'); $$('#ae-bgk button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  $('#ae-c1').value = /^#[0-9a-f]{6}$/i.test(arBg.color || '') ? arBg.color : '#11161e'; $('#ae-c2').value = /^#[0-9a-f]{6}$/i.test(arBg.color2 || '') ? arBg.color2 : '#3a4a66';
  $('#ae-bgc').hidden = k === 'image'; $('#ae-c2').hidden = k !== 'gradient'; $('#ae-bgi').hidden = k !== 'image'; const img = arCur && arCur.cdbg; $('#ae-brm').hidden = !img;
  sum('a-bg', k === 'gradient' ? 'Gradient ' + $('#ae-c1').value + ' → ' + $('#ae-c2').value : k === 'image' ? (img ? 'Picture' : 'Picture (none chosen yet)') : 'Colour ' + $('#ae-c1').value);
  sw.style.background = k === 'gradient' ? 'linear-gradient(160deg, ' + $('#ae-c1').value + ', ' + $('#ae-c2').value + ')' : k === 'image' ? (img ? '#111 center/cover no-repeat url("' + img + '")' : 'repeating-linear-gradient(45deg, #222 0 10px, #2c2c2c 10px 20px)') : $('#ae-c1').value; }
$('#ae-bgk').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; arBg.kind = b.dataset.k; bgUI(); });
$('#ae-c1').oninput = () => { arBg.color = $('#ae-c1').value; bgUI(); }; $('#ae-c2').oninput = () => { arBg.color2 = $('#ae-c2').value; bgUI(); };
function arRels(feat) { const mine = arCur.releases.map(relOf).filter(Boolean), q = $('#ae-lq').value.trim().toLowerCase();
  { const s = $('#ae-feat'), v = feat != null ? feat : s.value; s.innerHTML = '<option value="">Newest release (automatic)</option>' + mine.map(r => '<option value="' + esc(r.id) + '">' + esc(r.title) + '</option>').join(''); s.value = mine.some(r => r.id === v) ? v : ''; }
  arSongs = []; mine.forEach(r => songsOf(r).forEach(s => arSongs.push({ r: r.id, s, t: songName(s) + ' (' + r.title + ')' })));
  $('#ae-song').innerHTML = arSongs.length ? arSongs.map((x, i) => '<option value="' + i + '">' + esc(x.t) + '</option>').join('') : '<option value="">No songs on their releases yet</option>'; topUI();
  $('#ae-rels').innerHTML = mine.length ? '<div class="picklist">' + mine.map(r => '<label class="check"><input type="checkbox" value="' + esc(r.id) + '"> <span><b>' + esc(r.title) + '</b> <span class="faint small">' + esc(r.artist) + (r.listed ? '' : ' · draft') + '</span></span></label>').join('') + '</div>' : '<p class="faint">No releases linked yet.</p>';
  $('#ae-unlink').hidden = !mine.length; sum('a-rels', mine.length + ' linked' + (mine.length ? ': ' + mine.map(r => r.title).join(', ') : '')); pageSum();
  const others = rels.filter(r => !arCur.releases.includes(r.id) && (!q || [r.title, r.artist, r.id, r.artist_user].some(v => String(v || '').toLowerCase().includes(q))));
  $('#ae-others').innerHTML = others.map(r => '<label class="check"><input type="checkbox" value="' + esc(r.id) + '"> <span><b>' + esc(r.title) + '</b> <span class="faint small">' + esc(r.artist) + (r.artist_user ? ' · now @' + esc(r.artist_user) : '') + '</span></span></label>').join('') || '<p class="faint small" style="margin:8px 0">' + (q ? 'No release matches.' : 'Every release is linked to this artist.') + '</p>'; }
$('#ae-lq').oninput = () => arCur && arRels();
function topUI() { $('#ae-top').innerHTML = arTop.length ? arTop.map((t, i) => { const r = relOf(t.r); return '<div class="toprow"><b>' + (i + 1) + '</b><span>' + esc(songName(t.s)) + ' <span class="faint small">' + esc(r ? r.title : t.r) + '</span></span><button class="ib" data-mv="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>' + ic('up', 16) + '</button><button class="ib" data-mv="1" aria-label="Move down"' + (i < arTop.length - 1 ? '' : ' disabled') + '>' + ic('down', 16) + '</button><button class="ib" data-x aria-label="Remove">' + ic('x', 16) + '</button></div>'; }).join('') : '<p class="faint" style="margin:0">Automatic: their most played songs.</p>';
  $('#ae-add').disabled = arTop.length >= 10 || !arSongs.length; sum('a-top', arTop.length ? arTop.length + ' song' + (arTop.length === 1 ? '' : 's') + ': ' + arTop.map(t => songName(t.s).replace(/^\\d+[ ._-]*/, '')).join(', ') : 'Automatic'); }
$('#ae-top').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const i = [...$('#ae-top').children].indexOf(b.closest('.toprow'));
  if ('x' in b.dataset) arTop.splice(i, 1); else { const j = i + +b.dataset.mv; if (j >= 0 && j < arTop.length) arTop.splice(j, 0, arTop.splice(i, 1)[0]); } topUI(); });
$('#ae-add').onclick = () => { const x = arSongs[+$('#ae-song').value]; if (!x) return; if (arTop.some(t => t.r === x.r && t.s === x.s)) return msg('#ae-msg', 'That song is on the list already'); if (arTop.length >= 10) return msg('#ae-msg', 'Up to 10 songs'); arTop.push({ r: x.r, s: x.s }); msg('#ae-msg'); topUI(); };
const arPath = (x) => '/v1/admin/artist/' + encodeURIComponent(arCur.handle) + (x || '');
$('#ae-on').onchange = async () => { const on = $('#ae-on').checked; try { await api(arPath(), { method: 'POST', body: JSON.stringify({ artist_on: on }) }); await arReload(); arRule(arCur); msg('#ae-onmsg', on ? 'Artist profile is on.' : 'Artist profile is off. Their social profile stays.', true); drawArtists(); } catch (e) { $('#ae-on').checked = !on; msg('#ae-onmsg', e.message); } };
$('#ae-nsave').onclick = async () => { const n = $('#ae-name').value.trim(); if (!n) return msg('#ae-nmsg', 'Type the artist name'); if (n === arCur.artist) return msg('#ae-nmsg', 'That is their name already');
  if (!confirm('Change the artist name of @' + arCur.handle + ' to ' + n + '? This uses their change for the year.')) return;
  try { await api(arPath(), { method: 'POST', body: JSON.stringify({ artist: n }) }); await arReload(); arRule(arCur); $('#ae-title').textContent = arCur.artist || n; msg('#ae-nmsg', 'The artist name is now ' + n + '.', true); } catch (e) { msg('#ae-nmsg', e.message); } };
$('#ae-unlock').onclick = async () => { if (!confirm('Allow @' + arCur.handle + ' one artist-name change now, before the year is up? Use this for a support ticket.')) return;
  try { await api(arPath('/unlock'), { method: 'POST', body: '{}' }); await arReload(); arRule(arCur); msg('#ae-nmsg', 'They can change their artist name once now.', true); } catch (e) { msg('#ae-nmsg', e.message); } };
async function arPic(kind, file) { const m = kind === 'hero' ? '#ae-hmsg' : kind === 'avatar' ? '#ae-amsg' : '#ae-bmsg'; if (!file) return;
  if (!/^image\\/(webp|jpeg|png)$/.test(file.type)) return msg(m, 'Use a WebP, JPG or PNG picture.'); if (file.size > (kind === 'avatar' ? 1e6 : 3e6)) return msg(m, 'That picture is ' + (file.size / 1e6).toFixed(1) + ' MB. Keep it under ' + (kind === 'avatar' ? 1 : 3) + ' MB.');
  msg(m, 'Uploading…', true); try { await api(arPath('/' + kind), { method: 'PUT', body: file, headers: { 'Content-Type': file.type } }); await arReload(); if (kind === 'hero') heroUI(); else if (kind === 'avatar') avUI(); else { arBg.kind = 'image'; bgUI(); } msg(m, 'Picture saved.', true); } catch (e) { msg(m, e.message); } }
async function arPicRm(kind) { const m = kind === 'hero' ? '#ae-hmsg' : kind === 'avatar' ? '#ae-amsg' : '#ae-bmsg'; if (!confirm('Remove this picture?')) return; try { await api(arPath('/' + kind), { method: 'DELETE' }); await arReload(); if (kind === 'hero') heroUI(); else if (kind === 'avatar') avUI(); else bgUI(); msg(m, 'Picture removed.', true); } catch (e) { msg(m, e.message); } }
$('#ae-hpick').onclick = () => $('#ae-hfile').click(); $('#ae-hfile').onchange = e => { arPic('hero', e.target.files[0]); e.target.value = ''; }; $('#ae-hrm').onclick = () => arPicRm('hero');
$('#ae-apick').onclick = () => $('#ae-afile').click(); $('#ae-afile').onchange = e => { arPic('avatar', e.target.files[0]); e.target.value = ''; }; $('#ae-arm').onclick = () => arPicRm('avatar');
$('#ae-bpick').onclick = () => $('#ae-bfile').click(); $('#ae-bfile').onchange = e => { arPic('cdbg', e.target.files[0]); e.target.value = ''; }; $('#ae-brm').onclick = () => arPicRm('cdbg');
$('#ae-save').onclick = async () => { const tag = $('#ae-tag').value.trim(); if (tag.length > 120) return msg('#ae-msg', 'Keep the tagline to 120 characters');
  const page = { tagline: tag, accent: arAcc, heroPos: +$('#ae-pos').value, featured: $('#ae-feat').value, top: arTop.slice(0, 10), sections: { latest: $('#ae-s-latest').checked, top: $('#ae-s-top').checked, albums: $('#ae-s-albums').checked, cds: $('#ae-s-cds').checked, about: $('#ae-s-about').checked }, cdbg: { kind: arBg.kind, color: $('#ae-c1').value, color2: $('#ae-c2').value } };
  const about = { bio: $('#ae-bio').value.trim(), location: $('#ae-loc').value.trim(), website: $('#ae-web').value.trim(), instagram: $('#ae-ig').value.trim(), tiktok: $('#ae-tt').value.trim() };
  try { await api(arPath(), { method: 'POST', body: JSON.stringify({ page, ...about }) }); await arReload(); aboutUI(); msg('#ae-msg', 'Saved. The Artist profile shows it now.', true); } catch (e) { msg('#ae-msg', e.message); } };
async function relink(ids, handle, m) { if (!ids.length) return msg('#ae-rmsg', 'Tick some releases first');
  try { await api('/v1/admin/relink', { method: 'POST', body: JSON.stringify({ ids, handle }) }); await load(); await arReload(); arRels(); msg('#ae-rmsg', m, true); } catch (e) { msg('#ae-rmsg', e.message); } }
$('#ae-unlink').onclick = () => { const ids = $$('#ae-rels input:checked').map(i => i.value); if (ids.length && !confirm('Unlink ' + ids.length + ' release' + (ids.length === 1 ? '' : 's') + ' from @' + arCur.handle + '?')) return; relink(ids, null, ids.length + ' unlinked'); };
$('#ae-link').onclick = () => { const ids = $$('#ae-others input:checked').map(i => i.value); relink(ids, arCur.handle, ids.length + ' linked to @' + arCur.handle); };

/* ---------- Profiles (D1): verify, rename ---------- */
let pfNext = null, pfLoaded = false;
SHOW.profiles = () => { loadFounders(); if (!pfLoaded) return loadProfiles(false); };
async function loadFounders() { try { const j = await api('/v1/admin/founders'); $('#pf-founders').innerHTML = '<div class="chips">' + j.founders.map(f => '<span class="chip"><b>@' + esc(f.handle) + '</b> ' + (f.exists ? esc(f.name || '') + (f.verified ? ' · verified' : '') : '<span class="faint">no profile with this username yet</span>') + '</span>').join(' ') + '</div>'; } catch (e) { $('#pf-founders').textContent = e.message; } }
async function loadProfiles(more) { const q = new URLSearchParams({ limit: '50' }); if ($('#pf-q').value.trim()) q.set('q', $('#pf-q').value.trim()); if ($('#pf-ver').checked) q.set('verified', '1'); if (more && pfNext) q.set('before', pfNext);
  try { const j = await api('/v1/admin/profile-list?' + q); pfNext = j.next; pfLoaded = true; const rows = j.profiles.map(pfRow).join('');
    if (more) $('#pf-rows').insertAdjacentHTML('beforeend', rows); else $('#pf-rows').innerHTML = rows || '<tr><td colspan="5" class="faint">' + (q.has('q') || q.has('verified') ? 'No profile matches.' : 'No profiles yet.') + '</td></tr>';
    $('#pf-more').hidden = !pfNext; msg('#pf-msg'); } catch (e) { msg('#pf-msg', e.message); } }
function pfRow(p) { return '<tr data-h="' + esc(p.handle || '') + '"><td class="nl" data-l="Profile"><div class="inline" style="flex-wrap:nowrap;gap:10px"><div class="av" style="width:30px;height:30px;font-size:13px' + (p.avatar ? ';background-image:url(&quot;' + esc(p.avatar) + '&quot;)' : '') + '">' + (p.avatar ? '' : esc(String(p.name || p.handle || '?').charAt(0).toUpperCase())) + '</div><div style="min-width:0"><b>' + (p.handle ? '@' + esc(p.handle) : '<span class="faint">No username</span>') + '</b><small>' + esc(p.name || '') + '</small></div></div></td>'
  + '<td class="il" data-l="Artist">' + (p.artist ? esc(p.artist) + (p.handle ? '<small><a href="#/artists/' + encodeURIComponent(p.handle) + '">Artist profile</a></small>' : '') : '<span class="faint">None</span>') + '</td><td class="nw il" data-l="Joined">' + esc(day(p.joined)) + '</td>'
  + '<td class="il" data-l="Verified">' + (p.founder ? '<span class="badge bad" title="Fixed in the server code">Founder</span> ' : '') + (p.verified ? '<span class="badge ok">Verified</span>' : p.founder ? '' : '<span class="faint">No</span>') + '</td><td class="nw">' + (p.handle ? '<button class="sm" data-v="' + (p.verified ? 0 : 1) + '">' + (p.verified ? 'Unverify' : 'Verify') + '</button> <button class="sm" data-rn>Rename</button>' : '') + '</td></tr>'; }
$('#pf-find').onclick = () => loadProfiles(false); $('#pf-q').onkeydown = e => { if (e.key === 'Enter') loadProfiles(false); }; $('#pf-ver').onchange = () => loadProfiles(false); $('#pf-more').onclick = () => loadProfiles(true);
$('#pf-rows').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return; const h = b.closest('tr').dataset.h;
  if ('rn' in b.dataset) { $('#pf-from').value = '@' + h; $('#pf-to').value = ''; openSec('pf-rn').scrollIntoView({ behavior: 'smooth', block: 'center' }); return $('#pf-to').focus({ preventScroll: true }); }
  const v = b.dataset.v === '1'; b.disabled = true; try { await api('/v1/admin/profile/verified', { method: 'POST', body: JSON.stringify({ handle: h, verified: v }) }); await loadProfiles(false); msg('#pf-msg', '@' + h + (v ? ' is verified.' : ' is no longer verified.'), true); } catch (er) { msg('#pf-msg', er.message); b.disabled = false; } });
$('#pf-rename').onclick = async () => { const from = clean($('#pf-from').value), to = clean($('#pf-to').value); if (!from || !to) return msg('#pf-rmsg', 'Type the current and the new username');
  try { const r = await api('/v1/admin/profile/rename', { method: 'POST', body: JSON.stringify({ handle: from, to }) }); msg('#pf-rmsg', '@' + from + ' is now @' + (r.handle || to) + '.', true); $('#pf-from').value = $('#pf-to').value = ''; loadProfiles(false); } catch (e) { msg('#pf-rmsg', e.message); } };

/* ---------- Posts (bh-feed-earth): find a post, take it down or put it back; song files and storage ---------- */
let poNext = null, sgNext = null; const mbs = n => ((n || 0) / 1048576).toFixed(1) + ' MB';
/* ---------- The Stream: Compass Picks, tip cuts, tips ledger, timed comments, quotes, tags ---------- */
let stTNext = null, SHOW_STREAM_EXTRA = null;
SHOW.stream = () => { stPicks(); stCuts(); stTips(false); stCom(); stQuo(); stTags(); if (SHOW_STREAM_EXTRA) SHOW_STREAM_EXTRA(); };
const stP = (id, ok) => { const e = $(id); e.textContent = ok || ''; };
async function stPicks() { try { const j = await api('/v1/admin/stream/picks'); $('#st-prows').innerHTML = j.picks.map(x => '<tr data-id="' + esc(x.post) + '"><td class="nl" data-l="Post"><b>' + (x.handle ? '@' + esc(x.handle) : 'Removed post') + '</b><small>' + esc(x.song || x.text || '') + '</small><small class="faint"><code>' + esc(x.post) + '</code></small></td><td data-l="Note">' + esc(x.note) + '</td><td class="nw"><button class="sm danger" data-un="1">Remove</button></td></tr>').join('') || '<tr><td colspan="3" class="faint">No picks yet.</td></tr>'; } catch (e) { msg('#st-pmsg', e.message); } }
$('#st-padd').onclick = async () => { try { await api('/v1/admin/stream/picks', { method: 'POST', body: JSON.stringify({ post: $('#st-pid').value.trim(), note: $('#st-pnote').value.trim() }) }); msg('#st-pmsg', 'Saved.', true); $('#st-pid').value = $('#st-pnote').value = ''; stPicks(); } catch (e) { msg('#st-pmsg', e.message); } };
$('#st-prows').addEventListener('click', async e => { const b = e.target.closest('button[data-un]'); if (!b) return; try { await api('/v1/admin/stream/picks/' + b.closest('tr').dataset.id, { method: 'DELETE' }); stPicks(); } catch (er) { msg('#st-pmsg', er.message); } });
async function stCuts() { try { const j = await api('/v1/admin/stream/settings'); $('#st-free').value = j.free; $('#st-paid').value = j.paid; const p = await api('/v1/admin/tips/paused'); $('#st-paused').textContent = p.profiles.length ? 'Paused: ' + p.profiles.map(x => '@' + x.handle).join(', ') : 'No account is paused.'; } catch (e) { msg('#st-cmsg', e.message); } }
$('#st-csave').onclick = async () => { try { await api('/v1/admin/stream/settings', { method: 'POST', body: JSON.stringify({ free: +$('#st-free').value, paid: +$('#st-paid').value }) }); msg('#st-cmsg', 'Saved. New tips use these percentages.', true); } catch (e) { msg('#st-cmsg', e.message); } };
for (const [id, v] of [['#st-pause', true], ['#st-resume', false]]) $(id).onclick = async () => { try { await api('/v1/admin/tips/pause', { method: 'POST', body: JSON.stringify({ handle: $('#st-ph').value.trim(), paused: v }) }); msg('#st-pamsg', v ? 'Tips paused.' : 'Tips resumed.', true); stCuts(); } catch (e) { msg('#st-pamsg', e.message); } };
async function stTips(more) { const q = new URLSearchParams({ limit: '50' }); if ($('#st-tq').value.trim()) q.set('q', $('#st-tq').value.trim()); if ($('#st-ts').value) q.set('status', $('#st-ts').value); if (more && stTNext) q.set('before', stTNext);
  try { const j = await api('/v1/admin/tips?' + q); stTNext = j.next; const t = j.totals; $('#st-tot').innerHTML = (j.on ? '' : '<b>Stripe keys are not set: tips are off.</b> ') + '<b>' + t.paid + ' tips</b> · gross ' + usd(t.gross) + ' · Stripe fees ' + usd(t.fee) + ' · Compass cut ' + usd(t.cut) + ' · artists ' + usd(t.net) + ' · ' + t.refunded + ' refunded · ' + t.disputed + ' disputed';
    const rows = j.tips.map(x => '<tr><td class="nl" data-l="Artist"><b>@' + esc(x.artist) + '</b>' + (x.paused ? ' <span class="badge bad">Paused</span>' : '') + '</td><td class="il" data-l="From">@' + esc(x.from) + (x.message ? '<small>' + esc(x.message) + '</small>' : '') + '</td><td class="il" data-l="Gross">' + usd(x.gross) + '</td><td class="il" data-l="Stripe fee">' + usd(x.fee) + (x.feeEstimated ? ' <span class="faint small">est.</span>' : '') + '</td><td class="il" data-l="Compass cut">' + usd(x.cut) + ' <span class="faint small">' + x.cutPct + '%</span></td><td class="il" data-l="Artist net">' + usd(x.net) + (x.payout ? ' <span class="faint small">paid out</span>' : '') + '</td><td class="il" data-l="Status"><span class="badge ' + (x.status === 'paid' ? 'ok' : 'bad') + '">' + esc(x.status) + '</span>' + (x.livemode ? '' : ' <span class="badge">Test</span>') + '</td><td class="nw il" data-l="When">' + esc(when(x.created)) + '</td></tr>').join('');
    if (more) $('#st-trows').insertAdjacentHTML('beforeend', rows); else $('#st-trows').innerHTML = rows || '<tr><td colspan="8" class="faint">No tips match.</td></tr>'; $('#st-tmore').hidden = !stTNext; msg('#st-tmsg'); } catch (e) { msg('#st-tmsg', e.message); } }
$('#st-tfind').onclick = () => stTips(false); $('#st-tq').onkeydown = e => { if (e.key === 'Enter') stTips(false); }; $('#st-ts').onchange = () => stTips(false); $('#st-tmore').onclick = () => stTips(true);
async function stCom() { try { const j = await api('/v1/admin/stream/tcomments?q=' + encodeURIComponent($('#st-cq').value.trim())); $('#st-crows').innerHTML = j.comments.map(c => '<tr data-id="' + esc(c.id) + '"><td class="nl" data-l="Comment"><b>@' + esc(c.handle || '?') + '</b><small>' + esc(c.text) + '</small></td><td class="nw il" data-l="At">' + Math.floor(c.at / 60) + ':' + String(Math.floor(c.at % 60)).padStart(2, '0') + '</td><td class="il" data-l="Status">' + (c.removed ? '<span class="badge bad">Taken down</span>' : '<span class="badge ok">Live</span>') + '</td><td class="nw"><button class="sm' + (c.removed ? '' : ' danger') + '" data-rm="' + (c.removed ? 0 : 1) + '">' + (c.removed ? 'Put back' : 'Take down') + '</button></td></tr>').join('') || '<tr><td colspan="4" class="faint">No timed comments.</td></tr>'; msg('#st-cmsg2'); } catch (e) { msg('#st-cmsg2', e.message); } }
$('#st-cfind').onclick = stCom; $('#st-cq').onkeydown = e => { if (e.key === 'Enter') stCom(); };
$('#st-crows').addEventListener('click', async e => { const b = e.target.closest('button[data-rm]'); if (!b) return; try { await api('/v1/admin/stream/tcomments/' + b.closest('tr').dataset.id, { method: 'POST', body: JSON.stringify({ removed: b.dataset.rm === '1' }) }); stCom(); } catch (er) { msg('#st-cmsg2', er.message); } });
async function stQuo() { try { const j = await api('/v1/admin/stream/quotes'); $('#st-qrows').innerHTML = j.quotes.map(x => '<tr data-id="' + esc(x.id) + '"><td class="nl" data-l="Quote"><b>@' + esc(x.handle) + '</b><small>' + esc(x.text) + '</small></td><td class="il" data-l="Post"><code>' + esc(x.id) + '</code></td><td class="nw"><button class="sm danger" data-rm="1">Take down</button></td></tr>').join('') || '<tr><td colspan="3" class="faint">No quote posts.</td></tr>'; } catch (e) { msg('#st-qmsg', e.message); } }
$('#st-qrows').addEventListener('click', async e => { const b = e.target.closest('button[data-rm]'); if (!b || !confirm('Take this quote down? Nobody will see it. You can put it back in Posts.')) return; try { await api('/v1/admin/posts/' + b.closest('tr').dataset.id, { method: 'POST', body: JSON.stringify({ removed: true }) }); stQuo(); } catch (er) { msg('#st-qmsg', er.message); } });
async function stTags() { try { const j = await api('/v1/admin/stream/tags'); $('#st-tags').innerHTML = '<p class="hint">Today: ' + (j.tags.map(x => '#' + esc(x.tag) + ' (' + x.people + ')').join(', ') || 'no tags') + '</p><p class="hint">Hidden: ' + (j.hidden.map(x => '<button class="sm" data-show="' + esc(x.tag) + '">#' + esc(x.tag) + ' Show</button>').join(' ') || 'none') + '</p>'; } catch (e) { msg('#st-gmsg', e.message); } }
$('#st-thide').onclick = async () => { try { await api('/v1/admin/stream/tags', { method: 'POST', body: JSON.stringify({ tag: $('#st-tagin').value.trim() }) }); $('#st-tagin').value = ''; stTags(); } catch (e) { msg('#st-gmsg', e.message); } };
$('#st-tags').addEventListener('click', async e => { const b = e.target.closest('button[data-show]'); if (!b) return; try { await api('/v1/admin/stream/tags', { method: 'POST', body: JSON.stringify({ tag: b.dataset.show, hidden: false }) }); stTags(); } catch (er) { msg('#st-gmsg', er.message); } });
async function cmLoad() { try { const q = new URLSearchParams(); if ($('#cm-q').value.trim()) q.set('q', $('#cm-q').value.trim()); if ($('#cm-rm').checked) q.set('removed', '1'); const j = await api('/v1/admin/communities?' + q);
  $('#cm-rows').innerHTML = j.communities.map(c => '<tr data-id="' + esc(c.id) + '"><td class="nl" data-l="Community"><b>' + esc(c.name) + '</b>' + (c.official ? ' <span class="badge ok">Official</span>' : '') + '<small>@' + esc(c.owner || '?') + ' · ' + esc(c.slug) + (c.note ? ' · ' + esc(c.note) : '') + '</small></td><td class="il" data-l="Members">' + c.members + '</td><td class="il" data-l="Status">' + (c.removed ? '<span class="badge bad">Taken down</span>' : '<span class="badge ok">Live</span>') + '</td><td class="nw"><button class="sm" data-open="1">Open</button> <button class="sm' + (c.removed ? '' : ' danger') + '" data-td="' + (c.removed ? 0 : 1) + '">' + (c.removed ? 'Put back' : 'Take down') + '</button></td></tr>').join('') || '<tr><td colspan="4" class="faint">No communities match.</td></tr>'; msg('#cm-msg'); } catch (e) { msg('#cm-msg', e.message); } }
$('#cm-find').onclick = cmLoad; $('#cm-q').onkeydown = e => { if (e.key === 'Enter') cmLoad(); }; $('#cm-rm').onchange = cmLoad; SHOW_STREAM_EXTRA = cmLoad;
async function cmOpen(id) { try { const j = await api('/v1/admin/communities/' + id), c = j.community; $('#cm-open').innerHTML = '<section class="card" style="margin-top:10px" data-id="' + esc(id) + '"><b style="font-size:17px">' + esc(c.name) + '</b> <span class="faint small">@' + esc(c.owner || '?') + ' · ' + esc(c.slug) + '</span>'
    + '<h3 style="margin:10px 0 4px;font-size:15px">Edit</h3><label class="mt">Name<input id="cm-en" maxlength="50" value="' + esc(c.name) + '" autocomplete="off"></label><label class="mt">Description<textarea id="cm-ea" maxlength="300" rows="2">' + esc(c.about) + '</textarea></label><label class="mt">Rules<textarea id="cm-er" maxlength="1000" rows="2">' + esc(c.rules || '') + '</textarea></label><label class="mt">Tag<input id="cm-et" maxlength="30" value="' + esc(c.tag ? '#' + c.tag : '') + '" autocomplete="off"></label>'
    + '<div class="inline" style="margin-top:8px"><button class="primary sm" data-save="1">Save changes</button> <button class="sm" data-clr="avatar">Clear picture</button> <button class="sm" data-clr="banner">Clear banner</button></div><div class="msg" id="cm-emsg"></div>'
    + '<h3 style="margin:12px 0 4px;font-size:15px">Members</h3>' + (j.members.map(m => '<div>@' + esc(m.handle || m.uid) + ' <span class="faint small">' + esc(m.role) + (m.banned ? ', banned' : '') + '</span> ' + (m.role === 'owner' ? '' : (m.banned ? '' : '<button class="sm" data-role="' + (m.role === 'mod' ? 'member' : 'mod') + '" data-mem="' + esc(m.uid) + '">' + (m.role === 'mod' ? 'Demote' : 'Make moderator') + '</button> ') + '<button class="sm danger" data-mem="' + esc(m.uid) + '">Remove</button>') + '</div>').join('') || 'None')
    + '<h3 style="margin:12px 0 4px;font-size:15px">Posts</h3>' + (j.posts.map(p => '<div>@' + esc(p.handle || '?') + ': ' + esc(p.text) + ' <button class="sm danger" data-post="' + esc(p.id) + '">Remove from community</button></div>').join('') || 'None') + '</section>'; } catch (e) { msg('#cm-msg', e.message); } }
$('#cm-rows').addEventListener('click', async e => { const tr = e.target.closest('tr'); if (!tr) return; const id = tr.dataset.id;
  if (e.target.closest('[data-open]')) return cmOpen(id); const b = e.target.closest('[data-td]'); if (!b) return; const down = b.dataset.td === '1'; if (down && !confirm('Take this community down? Nobody will find it. You can put it back.')) return;
  try { await api('/v1/admin/communities/' + id, { method: 'POST', body: JSON.stringify({ removed: down }) }); cmLoad(); } catch (er) { msg('#cm-msg', er.message); } });
$('#cm-open').addEventListener('click', async e => { const sec = e.target.closest('section'); const id = sec && sec.dataset.id, m = e.target.closest('[data-mem]'), p = e.target.closest('[data-post]'), sv = e.target.closest('[data-save]'), cl = e.target.closest('[data-clr]'); if (!id || !(m || p || sv || cl)) return;
  const post = body => api('/v1/admin/communities/' + id, { method: 'POST', body: JSON.stringify(body) });
  try { if (sv) { await post({ name: $('#cm-en').value.trim(), about: $('#cm-ea').value.trim(), rules: $('#cm-er').value.trim(), tag: $('#cm-et').value.trim() }); msg('#cm-emsg', 'Saved.', true); cmLoad(); return; }
    if (cl) { if (!confirm('Clear the ' + (cl.dataset.clr === 'avatar' ? 'picture' : 'banner') + '? The owner can add a new one.')) return; const o = {}; o[cl.dataset.clr] = null; await post(o); msg('#cm-emsg', 'Cleared.', true); return; }
    if (m && m.dataset.role) { await api('/v1/admin/communities/' + id + '/members/' + m.dataset.mem, { method: 'POST', body: JSON.stringify({ role: m.dataset.role }) }); return cmOpen(id); }
    if (m && !confirm('Remove this member?')) return;
    await api('/v1/admin/communities/' + id + (m ? '/members/' + m.dataset.mem : '/posts/' + p.dataset.post), { method: 'DELETE' }); cmOpen(id); } catch (er) { msg('#cm-emsg', er.message); msg('#cm-msg', er.message); } });
SHOW.posts = () => { loadPosts(false); loadSongs(false); };
async function loadPosts(more) { const q = new URLSearchParams({ limit: '50' }); if ($('#po-q').value.trim()) q.set('q', $('#po-q').value.trim()); if ($('#po-h').value.trim()) q.set('handle', $('#po-h').value.trim()); if ($('#po-songs').checked) q.set('songs', '1'); if ($('#po-rm').checked) q.set('removed', '1'); if (more && poNext) q.set('before', poNext);
  try { const j = await api('/v1/admin/posts?' + q); poNext = j.next; const rows = j.posts.map(poRow).join(''); if (more) $('#po-rows').insertAdjacentHTML('beforeend', rows); else $('#po-rows').innerHTML = rows || '<tr><td colspan="5" class="faint">No posts match.</td></tr>'; $('#po-more').hidden = !poNext; msg('#po-msg'); } catch (e) { msg('#po-msg', e.message); } }
function poRow(x) { return '<tr data-id="' + esc(x.id) + '"><td class="nl" data-l="Post"><b>' + (x.handle ? '@' + esc(x.handle) : '<code>' + esc(x.uid) + '</code>') + '</b>' + (x.reply_to ? ' <span class="faint small">reply</span>' : '') + '<small>' + esc(String(x.text || '').slice(0, 200) || (x.song ? '(song only)' : x.pictures ? '(pictures only)' : '')) + '</small><small class="faint"><code>' + esc(x.id) + '</code> · ' + x.likes + ' likes · ' + x.replies + ' replies' + (x.pictures ? ' · ' + x.pictures + ' pictures' : '') + '</small></td>'
  + '<td class="nw il" data-l="When">' + esc(when(x.created)) + '</td><td class="il" data-l="Song">' + (x.song ? esc(x.song.title) + '<small>' + mbs(x.song.size) + (x.song.original ? ' + original ' + mbs(x.song.original.size) : '') + '</small>' : '<span class="faint">None</span>') + '</td>'
  + '<td class="il" data-l="Status">' + (x.removed ? '<span class="badge bad">Taken down</span>' : '<span class="badge ok">Live</span>') + '</td><td class="nw">' + (x.removed ? '<button class="sm" data-rm="0">Put back</button>' : '<button class="sm danger" data-rm="1">Take down</button>') + '</td></tr>'; }
$('#po-find').onclick = () => loadPosts(false); $('#po-q').onkeydown = $('#po-h').onkeydown = e => { if (e.key === 'Enter') loadPosts(false); }; $('#po-songs').onchange = $('#po-rm').onchange = () => loadPosts(false); $('#po-more').onclick = () => loadPosts(true);
$('#po-rows').addEventListener('click', async e => { const b = e.target.closest('button[data-rm]'); if (!b) return; const id = b.closest('tr').dataset.id, rm = b.dataset.rm === '1';
  if (rm && !confirm('Take this post down? Nobody will see it, its author included. You can put it back.')) return; b.disabled = true;
  try { await api('/v1/admin/posts/' + id, { method: 'POST', body: JSON.stringify({ removed: rm }) }); msg('#po-msg', rm ? 'Post taken down.' : 'Post put back.', true); loadPosts(false); } catch (er) { msg('#po-msg', er.message); b.disabled = false; } });
async function loadSongs(more) { const q = new URLSearchParams({ limit: '50' }); if (more && sgNext) q.set('before', sgNext);
  try { const j = await api('/v1/admin/songs?' + q), t = j.totals; sgNext = j.next;
    $('#sg-tot').innerHTML = '<b>' + t.songs + ' song posts</b> · ' + mbs(t.bytes) + ' played · <b>' + t.originals + ' originals</b> · ' + mbs(t.origBytes) + ' · <b>' + t.pending + ' uploads never posted</b> · ' + mbs(t.pendingBytes) + ' · total ' + mbs(t.bytes + t.origBytes + t.pendingBytes);
    const rows = j.songs.map(x => '<tr data-id="' + esc(x.id) + '"><td class="nl" data-l="Song"><b>' + esc(x.song.title) + '</b><small>' + (x.handle ? '@' + esc(x.handle) : esc(x.uid)) + ' · ' + esc(when(x.created)) + (x.removed ? ' · taken down' : '') + '</small></td><td class="il" data-l="Plays (file)">' + x.song.plays + '<small>' + esc(String(x.song.type || '').replace('audio/', '').toUpperCase()) + ' · ' + mbs(x.song.size) + '</small></td>'
      + '<td class="il" data-l="Original">' + (x.song.original ? esc(String(x.song.original.type || '').replace('audio/', '').toUpperCase()) + ' · ' + mbs(x.song.original.size) : '<span class="faint">None</span>') + '</td><td class="il" data-l="Downloads">' + (x.song.download ? '<span class="badge ok">Allowed</span>' : '<span class="faint">Off</span>') + '</td>'
      + '<td class="nw">' + (x.song.original ? '<button class="sm" data-f="original">Remove original</button> ' : '') + '<button class="sm danger" data-f="song">Remove song</button></td></tr>').join('');
    if (more) $('#sg-rows').insertAdjacentHTML('beforeend', rows); else $('#sg-rows').innerHTML = rows || '<tr><td colspan="5" class="faint">No song posts yet.</td></tr>'; $('#sg-more').hidden = !sgNext;
    $('#sg-up').innerHTML = j.uploads.map(u => '<tr data-up="' + esc(u.id) + '"><td class="nl" data-l="Upload"><code>' + esc(u.id) + '</code><small>' + (u.original ? 'An original' : 'A song') + ' · ' + esc(u.state) + '</small></td><td class="il" data-l="By">' + (u.handle ? '@' + esc(u.handle) : esc(u.uid)) + '</td><td class="il" data-l="Size">' + mbs(u.got) + ' of ' + mbs(u.size) + '</td><td class="nw il" data-l="Started">' + esc(when(u.created)) + '</td><td class="nw"><button class="sm danger" data-up="' + esc(u.id) + '">Remove</button></td></tr>').join('') || '<tr><td colspan="5" class="faint">None.</td></tr>';
    msg('#sg-msg'); } catch (e) { msg('#sg-msg', e.message); } }
$('#sg-more').onclick = () => loadSongs(true);
$('#sg-rows').addEventListener('click', async e => { const b = e.target.closest('button[data-f]'); if (!b) return; const id = b.closest('tr').dataset.id, f = b.dataset.f;
  if (!confirm(f === 'original' ? 'Remove the original file of this song? The post keeps playing its MP3; nobody can download the original any more.' : 'Remove this song from its post? Its audio, original and cover are deleted. The post stays, without the song. This cannot be undone.')) return; b.disabled = true;
  try { await api('/v1/admin/songs/' + id + '?file=' + f, { method: 'DELETE' }); msg('#sg-msg', f === 'original' ? 'Original removed.' : 'Song removed.', true); loadSongs(false); loadPosts(false); } catch (er) { msg('#sg-msg', er.message); b.disabled = false; } });
$('#sg-up').addEventListener('click', async e => { const b = e.target.closest('button[data-up]'); if (!b || !confirm('Remove this upload? It was never posted.')) return; b.disabled = true;
  try { await api('/v1/admin/uploads/' + b.dataset.up, { method: 'DELETE' }); msg('#sg-msg', 'Upload removed.', true); loadSongs(false); } catch (er) { msg('#sg-msg', er.message); b.disabled = false; } });

/* ---------- Reports ---------- */
let rpSt = 'open';
$$('#rp-st button').forEach(b => b.onclick = () => { rpSt = b.dataset.s; $$('#rp-st button').forEach(x => x.classList.toggle('on', x === b)); loadReports(); });
SHOW.reports = () => loadReports();
async function loadReports() { try { const j = await api('/v1/admin/reports?status=' + rpSt); const n = $('#nb-reports'); n.textContent = j.open || ''; n.className = j.open ? 'hot' : '';
    $('#rp-list').innerHTML = j.reports.length ? j.reports.map(repHtml).join('') : '<p class="faint">' + (rpSt === 'open' ? 'No open reports.' : 'No reports here.') + '</p>'; } catch (e) { $('#rp-list').innerHTML = ''; msg('#rp-msg', e.message); } }
function repHtml(r) { const who = (h, u) => h ? '@' + esc(h) : u ? '<code>' + esc(u) + '</code>' : 'someone', ms = (r.payload && r.payload.messages) || [];
  const st = r.status === 'open' ? '<span class="badge warn">Open</span>' : r.status === 'dismissed' ? '<span class="badge">Dismissed</span>' : '<span class="badge ok">Resolved</span>';
  return '<div class="rep" data-id="' + r.id + '"><div class="rep-h">' + st + '<b>' + who(r.reporter_handle, r.reporter) + ' reported ' + who(r.reported_handle, r.reported_uid) + '</b><span class="faint">' + esc(when(r.at)) + ' · report ' + r.id + '</span></div>'
    + (r.reason ? '<q>' + esc(r.reason) + '</q>' : '<p class="faint" style="margin:4px 0">No reason given.</p>')
    + ms.map(x => '<div class="bubble"><small>' + (x.sender && x.sender === r.reported_uid && r.reported_handle ? '@' + esc(r.reported_handle) : x.sender && x.sender === r.reporter && r.reporter_handle ? '@' + esc(r.reporter_handle) : esc(x.sender || '')) + (x.at ? ' · ' + esc(new Date(x.at).toLocaleString()) : '') + '</small><div>' + esc(x.text || '') + '</div></div>').join('')
    + '<div class="inline" style="margin-top:10px">' + (r.status === 'open' ? '<button class="primary sm" data-s="resolved">Mark resolved</button><button class="sm" data-s="dismissed">Dismiss</button>' : '<button class="sm" data-s="open">Reopen</button>') + '</div></div>'; }
$('#rp-list').addEventListener('click', async e => { const b = e.target.closest('button[data-s]'); if (!b) return; const id = b.closest('.rep').dataset.id, s = b.dataset.s; b.disabled = true;
  try { await api('/v1/admin/reports/' + id, { method: 'POST', body: JSON.stringify({ status: s }) }); msg('#rp-msg', 'Report ' + id + (s === 'open' ? ' reopened.' : s === 'resolved' ? ' resolved.' : ' dismissed.'), true); loadReports(); } catch (er) { msg('#rp-msg', er.message); b.disabled = false; } });

/* ---------- Messages (bh-web-messages): counts, public channels, bans, chat file storage. Never any message content from an encrypted chat. ---------- */
const msBytes = n => n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const msPl = (n, w) => fmtN(n) + ' ' + w + (n === 1 ? '' : 's');
const msWho = (h, u) => h ? '@' + esc(h) : u ? '<code>' + esc(u) + '</code>' : '<span class="faint">nobody</span>';
SHOW.messages = () => { msStats(); msChannels(); msBans(); };
$('#ms-refresh').onclick = () => SHOW.messages();
async function msStats() { try { const j = await api('/v1/msg/admin/stats'), C = j.chats, S = j.storage;
    const T = [['Chats', C.total, msPl(C.dm, 'DM') + ' · ' + msPl(C.group, 'group')], ['Channels', C.channelPublic + C.channelPrivate, C.channelPublic + ' public · ' + C.channelPrivate + ' private'], ['Messages today', j.messages.today, fmtN(j.messages.total) + ' in all'],
      ['People with messages on', j.accounts, msPl(j.devices, 'device')], ['Open reports', j.reports.open, j.reports.total + ' in all', '#/reports', j.reports.open > 0], ['Banned from Messages', j.bans == null ? '–' : j.bans, j.bans == null ? 'Apply migration 028' : j.bans === 1 ? 'account' : 'accounts'], ['Chat files', msBytes(S.bytes), msPl(S.files, 'file') + ' that haven\\'t expired']];
    $('#ms-tiles').innerHTML = T.map(t => '<a class="tile' + (t[4] ? ' bad' : '') + '"' + (t[3] ? ' href="' + t[3] + '"' : '') + '><span>' + esc(t[0]) + '</span><b>' + esc(typeof t[1] === 'number' ? fmtN(t[1]) : t[1]) + '</b><small>' + esc(t[2]) + '</small></a>').join('');
    const max = Math.max(1, ...j.messages.days.map(d => d.n));
    $('#ms-days').innerHTML = j.messages.days.map(d => '<div title="' + esc(d.day + ': ' + d.n) + '"><b>' + (d.n || '') + '</b><i style="height:' + Math.round(d.n / max * 100) + '%"></i>' + esc(d.day.slice(8)) + '</div>').join('');
    $('#ms-storage').innerHTML = '<div class="totals"><div><span>Not expired yet</span> <b>' + msBytes(S.bytes) + '</b> <small>' + msPl(S.files, 'file') + '</small></div><div><span>Chat photos (kept)</span> <b>' + msBytes(S.photoBytes) + '</b> <small>' + msPl(S.photos, 'photo') + '</small></div><div><span>Expired, waiting for the hourly cleanup</span> <b>' + msBytes(S.expiredBytes) + '</b> <small>' + msPl(S.expired, 'file') + '</small></div><div><span>Shared from people\\'s clouds</span> <b>' + msBytes(S.cloudRefBytes) + '</b> <small>' + msPl(S.cloudRefs, 'link') + ' (counted in their cloud)</small></div></div>'
      + (S.top.length ? '<div class="acc-tbl free" style="margin-top:8px"><table class="t stack"><thead><tr><th>Most chat files</th><th>Files</th><th>Size</th><th>Of the 2 GB limit</th></tr></thead><tbody>' + S.top.map(x => '<tr><td data-l="Account">' + msWho(x.handle, x.uid) + '</td><td data-l="Files">' + fmtN(x.files) + '</td><td data-l="Size">' + msBytes(x.bytes) + '</td><td data-l="Of the limit">' + Math.round(x.bytes / S.perPersonLimit * 100) + '%</td></tr>').join('') + '</tbody></table></div>' : '<p class="faint">No chat files right now.</p>');
    sum('ms-store', msBytes(S.bytes) + ' in ' + msPl(S.files, 'file'));
  } catch (e) { $('#ms-tiles').innerHTML = '<p class="msg bad">' + esc(e.message) + '</p>'; } }
async function msChannels() { try { const j = await api('/v1/msg/admin/channels?q=' + encodeURIComponent($('#ms-cq').value.trim()));
    $('#ms-crows').innerHTML = j.channels.length ? j.channels.map(c => '<tr data-c="' + esc(c.id) + '"><td data-l="Channel"><b>' + esc(c.title || '') + '</b><br><span class="faint">@' + esc(c.handle || '') + '</span></td><td data-l="Owner">' + msWho(c.ownerHandle, c.owner) + '</td><td data-l="Subscribers">' + fmtN(c.count) + '</td><td data-l="Posts">' + fmtN(c.posts) + '</td><td data-l="Made">' + esc(when(c.created)) + '</td><td><button class="sm" data-cv="' + esc(c.id) + '">View</button></td></tr>').join('') : '<tr><td colspan="6" class="faint">No public channels' + ($('#ms-cq').value.trim() ? ' match' : ' yet') + '.</td></tr>';
    sum('ms-chan', j.channels.length + ' public channel' + (j.channels.length === 1 ? '' : 's')); } catch (e) { msg('#ms-cmsg', e.message); } }
$('#ms-cgo').onclick = () => msChannels(); $('#ms-cq').onkeydown = e => { if (e.key === 'Enter') msChannels(); };
async function msView(id) { const box = $('#ms-cview'); box.innerHTML = '<p class="faint">Loading…</p>';
  try { const j = await api('/v1/msg/admin/channels/' + encodeURIComponent(id)), c = j.channel;
    box.innerHTML = '<section class="card" style="margin-top:10px" id="ms-ch" data-c="' + esc(c.id) + '"><div class="rep-h"><b style="font-size:17px">' + esc(c.title || '') + '</b><span class="faint">@' + esc(c.handle) + ' · ' + fmtN(c.count) + ' subscribers · ' + fmtN(c.posts) + ' posts · owner ' + msWho(c.ownerHandle, c.owner) + '</span></div>' + (c.about ? '<q>' + esc(c.about) + '</q>' : '')
      + '<h3 style="margin:12px 0 4px;font-size:15px">Newest posts</h3>' + (j.posts.length ? j.posts.map(x => '<div class="ms-post"><small>' + msWho(x.handle, x.sender) + ' · ' + esc(new Date(x.at).toLocaleString()) + (x.edited ? ' · edited' : '') + (x.views ? ' · ' + fmtN(x.views) + ' views' : '') + '</small><div>' + (x.deleted ? '<i class="faint">Deleted</i>' : x.unreadable ? '<i class="faint">Couldn\\'t be read</i>' : esc(x.text || '') + (x.poll ? '\\nPoll: ' + esc(x.poll.q) + ' (' + x.poll.opts.map(esc).join(' / ') + ')' : '') + (x.file ? '\\nFile: ' + esc(x.file) : '') + (x.img ? '\\n[Picture]' : '') + (x.voice ? '\\n[Voice message]' : '')) + '</div></div>').join('') : '<p class="faint">No posts.</p>')
      + '<div class="inline" style="margin-top:12px"><input id="ms-tdwhy" placeholder="Reason (kept in the audit log)" autocomplete="off" aria-label="Reason for taking it down"><button class="sm danger" id="ms-td">Take down this channel</button><button class="sm" id="ms-tdx">Close</button></div></section>';
    $('#ms-tdx').onclick = () => { box.innerHTML = ''; };
    $('#ms-td').onclick = async () => { if (!confirm('Take down @' + c.handle + '? It is deleted with its ' + c.posts + ' posts, files and ' + c.count + ' subscribers. This can\\'t be undone.')) return;
      try { const r = await api('/v1/msg/admin/channels/' + encodeURIComponent(c.id) + '/takedown', { method: 'POST', body: JSON.stringify({ reason: $('#ms-tdwhy').value.trim() }) }); box.innerHTML = ''; msg('#ms-cmsg', '@' + c.handle + ' was taken down (' + r.removed.posts + ' posts, ' + r.removed.files + ' files, ' + r.removed.members + ' members).', true); msChannels(); msStats(); } catch (e) { msg('#ms-cmsg', e.message); } };
  } catch (e) { box.innerHTML = ''; msg('#ms-cmsg', e.message); } }
$('#ms-crows').addEventListener('click', e => { const b = e.target.closest('[data-cv]'); if (b) msView(b.dataset.cv); });
async function msBans() { try { const j = await api('/v1/msg/admin/bans');
    $('#ms-bans').innerHTML = j.bans.length ? '<div class="acc-tbl free"><table class="t stack"><thead><tr><th>Account</th><th>Reason</th><th>Banned</th><th>By</th><th></th></tr></thead><tbody>' + j.bans.map(b => '<tr><td data-l="Account">' + msWho(b.handle, b.uid) + '</td><td data-l="Reason">' + esc(b.reason || '') + '</td><td data-l="Banned">' + esc(when(b.at)) + '</td><td data-l="By">' + esc(b.by || '') + '</td><td><button class="sm" data-lift="' + esc(b.uid) + '">Lift ban</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="faint">Nobody is banned from Messages.</p>';
    sum('ms-ban', j.bans.length + ' banned'); } catch (e) { $('#ms-bans').innerHTML = ''; msg('#ms-bmsg', e.message); } }
$('#ms-bgo').onclick = async () => { const who = $('#ms-bwho').value.trim(); if (!who) return msg('#ms-bmsg', 'Type an @username or account ID');
  if (!confirm('Ban ' + who + ' from Messages?')) return;
  try { await api('/v1/msg/admin/bans', { method: 'POST', body: JSON.stringify({ who: /^[a-z0-9_.]{2,20}$/i.test(who) && !/^u[A-Za-z0-9]{20,}$/.test(who) && who.charAt(0) !== '@' ? '@' + who : who, reason: $('#ms-bwhy').value.trim() }) }); $('#ms-bwho').value = ''; $('#ms-bwhy').value = ''; msg('#ms-bmsg', who + ' is banned from Messages.', true); msBans(); msStats(); } catch (e) { msg('#ms-bmsg', e.message); } };
$('#ms-bans').addEventListener('click', async e => { const b = e.target.closest('[data-lift]'); if (!b) return; b.disabled = true;
  try { await api('/v1/msg/admin/bans/' + encodeURIComponent(b.dataset.lift) + '/lift', { method: 'POST', body: '{}' }); msg('#ms-bmsg', 'Ban lifted.', true); msBans(); msStats(); } catch (er) { msg('#ms-bmsg', er.message); b.disabled = false; } });

/* ---------- Activity (bh-presence): who is online, what is stored, clear or force hide ---------- */
const PE_KIND = { online: 'In the app', library: 'In the Library', cdplayer: 'At the CD Player', launcher: 'In the Launcher', social: 'Browsing Social', store: 'Browsing the Store', creator: 'In the Creator', editing: 'Editing songs', drawer: 'In the Content Drawer' };
SHOW.presence = () => peLoad();
async function peLoad() { const q = $('#pe-q').value.trim();
  try { const j = await api('/v1/admin/presence' + (q ? '?q=' + encodeURIComponent(q) : '')), t = j.totals;
    $('#pe-tiles').innerHTML = [['Online now', t.online], ['Hidden by the person', t.hidden], ['Hidden by an admin', t.adminHidden], ['People with a record', t.total]].map(x => '<div class="tile"><b>' + fmtN(x[1]) + '</b><span>' + x[0] + '</span></div>').join('');
    $('#pe-rows').innerHTML = j.rows.map(r => '<tr data-uid="' + esc(r.uid) + '"><td class="nl" data-l="Person"><b>' + (r.handle ? '@' + esc(r.handle) : '<code>' + esc(r.uid) + '</code>') + '</b><small>' + esc(r.name || '') + '</small></td>'
      + '<td class="il" data-l="Status">' + (r.adminHidden ? '<span class="badge bad">Hidden by admin</span>' : r.hidden ? '<span class="badge">Hidden by the person</span>' : r.online ? '<span class="badge ok">Online</span><small>' + esc(r.dev) + '</small>' : r.at ? '<span class="faint">Last active ' + esc(when(r.at)) + '</span>' : '<span class="faint">No activity</span>') + '</td>'
      + '<td class="il" data-l="Doing">' + (r.online ? esc(PE_KIND[r.kind] || r.kind) + (r.playing ? '<small>Listening</small>' : '') : '<span class="faint">None</span>') + '</td>'
      + '<td class="il" data-l="Project and song">' + (r.project || r.song ? (r.project ? '<b>' + esc(r.project) + '</b>' : '') + (r.song ? '<small>' + esc(r.song) + (r.artist ? ' · ' + esc(r.artist) : '') + '</small>' : '') : '<span class="faint">None stored</span>') + '</td>'
      + '<td class="nw"><button class="sm" data-pe="clear">Clear</button> <button class="sm' + (r.adminHidden ? '' : ' danger') + '" data-pe="hide" data-h="' + (r.adminHidden ? 0 : 1) + '">' + (r.adminHidden ? 'Allow again' : 'Force hide') + '</button></td></tr>').join('') || '<tr><td colspan="5" class="faint">' + (q ? 'No profile matches.' : 'Nobody has reported activity yet.') + '</td></tr>'; msg('#pe-msg'); } catch (e) { msg('#pe-msg', e.message); } }
$('#pe-find').onclick = peLoad; $('#pe-refresh').onclick = peLoad; $('#pe-q').onkeydown = e => { if (e.key === 'Enter') peLoad(); };
$('#pe-rows').addEventListener('click', async e => { const b = e.target.closest('button[data-pe]'); if (!b) return; const uid = b.closest('tr').dataset.uid, hide = b.dataset.pe === 'hide', on = b.dataset.h === '1';
  if (!hide && !confirm('Erase the stored activity and last active time for this person?')) return; if (hide && on && !confirm('Force activity off for this person? They cannot switch it back on until you allow it again.')) return; b.disabled = true;
  try { await api('/v1/admin/presence/' + (hide ? 'hide' : 'clear'), { method: 'POST', body: JSON.stringify(hide ? { uid, hidden: on } : { uid }) }); msg('#pe-msg', hide ? (on ? 'Activity is forced off for this person.' : 'They can show their activity again.') : 'Activity cleared.', true); peLoad(); } catch (er) { msg('#pe-msg', er.message); b.disabled = false; } });

/* ---------- Calls (bh-calls): counts and who called whom; no content exists to show ---------- */
const CL_END = { ringing: 'Ringing', active: 'On the call', ended: 'Ended', missed: 'Missed', declined: 'Declined', busy: 'Busy' };
const clDur = ms => { const s = Math.round((ms || 0) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? h + ' h ' + m + ' min' : m ? m + ' min ' + (s % 60) + ' s' : s + ' s'; };
const clWho = x => x ? (x.handle ? '<b>@' + esc(x.handle) + '</b>' + (x.name ? '<small>' + esc(x.name) + '</small>' : '') : '<code>' + esc(x.uid) + '</code>') : '';
SHOW.calls = () => clLoad();
async function clLoad() { const q = $('#cl-q').value.trim();
  try { const j = await api('/v1/admin/calls' + (q ? '?q=' + encodeURIComponent(q) : '')), t = j.totals || {}, d = t.day || {}, w = t.week || {}, mo = t.month || {};
    $('#cl-tiles').innerHTML = [['Going now', t.now | 0], ['Calls, 24 hours', d.placed | 0], ['Calls, 7 days', w.placed | 0], ['Calls, 30 days', mo.placed | 0], ['Answered, 30 days', mo.answered | 0], ['Missed, 30 days', mo.missed | 0], ['Video, 30 days', mo.video | 0], ['Time on calls, 30 days', clDur(mo.talk)]].map(x => '<div class="tile"><b>' + (typeof x[1] === 'number' ? fmtN(x[1]) : esc(x[1])) + '</b><span>' + x[0] + '</span></div>').join('');
    const row = (r, ended) => '<tr><td class="nl" data-l="From">' + clWho(r.caller) + '</td><td class="nl" data-l="To">' + clWho(r.callee) + '</td><td class="il" data-l="Kind">' + (r.video ? 'Video' : 'Voice') + '</td>' + (ended ? '<td class="il" data-l="How it ended"><span class="badge' + (r.status === 'ended' ? ' ok' : '') + '">' + esc(CL_END[r.status] || r.status) + '</span></td><td class="il" data-l="Length">' + (r.duration ? esc(clDur(r.duration)) : '<span class="faint">None</span>') + '</td>' : '<td class="il" data-l="State"><span class="badge ok">' + esc(CL_END[r.status] || r.status) + '</span></td>') + '<td class="il" data-l="' + (ended ? 'When' : 'Started') + '">' + esc(when(r.created)) + '</td></tr>';
    $('#cl-act').innerHTML = j.active.map(r => row(r, false)).join('') || '<tr><td colspan="5" class="faint">No call is going now.</td></tr>';
    $('#cl-acc').innerHTML = j.accounts.map(a => '<tr><td class="nl" data-l="Account">' + clWho(a) + '</td><td data-l="Placed">' + fmtN(a.placed) + '</td><td data-l="Received">' + fmtN(a.received) + '</td><td data-l="Time on calls">' + esc(clDur(a.talk)) + '</td><td class="nw"><button class="sm" data-cl="' + esc(a.handle || a.uid) + '">Show calls</button></td></tr>').join('') || '<tr><td colspan="5" class="faint">' + (q ? 'Shown in the lists around this account.' : 'Nobody has called yet.') + '</td></tr>';
    $('#cl-rec').innerHTML = j.recent.map(r => row(r, true)).join('') || '<tr><td colspan="6" class="faint">' + (j.none ? 'No account matches.' : 'No calls yet.') + '</td></tr>'; msg('#cl-msg'); } catch (e) { msg('#cl-msg', e.message); } }
$('#cl-find').onclick = clLoad; $('#cl-refresh').onclick = clLoad; $('#cl-q').onkeydown = e => { if (e.key === 'Enter') clLoad(); };
$('#cl-acc').addEventListener('click', e => { const b = e.target.closest('button[data-cl]'); if (!b) return; $('#cl-q').value = (/^[a-z][a-z0-9_]{4,31}$/i.test(b.dataset.cl) ? '@' : '') + b.dataset.cl; clLoad(); });

/* ---------- Collaboration (bh-collab): projects with collaborators, members and roles, invites, contribution counts and storage. Never file contents or area data. ---------- */
let coOn = true;
const coWho = x => x ? '<b>' + esc(x.name || (x.handle ? '@' + x.handle : x.uid)) + '</b>' + (x.handle ? ' <span class="faint">@' + esc(x.handle) + '</span>' : '') : '<span class="faint">nobody</span>';
SHOW.collab = async () => { try { const j = await api('/v1/admin/collab'); coOn = j.on; $('#co-state').textContent = j.on ? 'on' : 'OFF'; $('#co-toggle').textContent = j.on ? 'Switch off' : 'Switch on'; $('#co-toggle').className = 'sm' + (j.on ? ' danger' : '');
    $('#co-rows').innerHTML = j.projects.length ? j.projects.map(p => '<tr><td data-l="Project"><b>' + esc(p.name) + '</b></td><td data-l="Owner">' + coWho(p.owner) + '</td><td data-l="Members">' + fmtN(p.members) + '</td><td data-l="Invites open">' + fmtN(p.invites) + '</td><td data-l="Contributions">' + fmtN(p.contribs) + '</td><td data-l="Waiting">' + fmtN(p.pending) + '</td><td data-l="Storage used">' + msBytes(p.bytes) + '</td><td><button class="sm" data-co="' + esc(p.id) + '">Open</button></td></tr>').join('') : '<tr><td colspan="8" class="faint">No project has been opened for collaboration yet.</td></tr>';
  } catch (e) { msg('#co-msg', e.message); } };
$('#co-refresh').onclick = () => SHOW.collab();
$('#co-toggle').onclick = async () => { if (coOn && !confirm('Switch Collaboration off for everyone?')) return; try { await api('/v1/admin/collab/settings', { method: 'POST', body: JSON.stringify({ on: !coOn }) }); msg('#co-smsg', 'Collaboration is now ' + (coOn ? 'off' : 'on') + '.', true); SHOW.collab(); } catch (e) { msg('#co-smsg', e.message); } };
async function coOpen(id) { const box = $('#co-view'); box.innerHTML = '<p class="faint">Loading...</p>';
  try { const j = await api('/v1/admin/collab/' + encodeURIComponent(id));
    box.innerHTML = '<section class="card" style="margin-top:10px" data-p="' + esc(j.id) + '"><div class="rep-h"><b style="font-size:17px">' + esc(j.name) + '</b><span class="faint">owner ' + coWho(j.owner) + '</span></div>'
      + '<h3 style="margin:12px 0 4px;font-size:15px">Members</h3><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Person</th><th>Role</th><th>Status</th><th>Contributions</th><th>Storage</th><th>Joined</th><th></th></tr></thead><tbody>' + (j.members.map(m => '<tr><td data-l="Person">' + coWho(m) + '</td><td data-l="Role">' + esc(m.role) + (m.scope ? ' <span class="faint">(one item)</span>' : '') + '</td><td data-l="Status">' + esc(m.state) + '</td><td data-l="Contributions">' + fmtN(m.contribs) + '</td><td data-l="Storage">' + msBytes(m.bytes) + '</td><td data-l="Joined">' + esc(when(m.joined)) + '</td><td>' + (m.state === 'active' ? '<button class="sm danger" data-rm="' + esc(m.uid) + '">Remove</button>' : '') + '</td></tr>').join('') || '<tr><td colspan="7" class="faint">No members.</td></tr>') + '</tbody></table></div>'
      + '<h3 style="margin:12px 0 4px;font-size:15px">Invites</h3><div class="acc-tbl free"><table class="t stack"><thead><tr><th>Kind</th><th>Role</th><th>For</th><th>Made</th><th>Ends</th><th>Used</th><th>State</th><th></th></tr></thead><tbody>' + (j.invites.map(i => '<tr><td data-l="Kind">' + (i.kind === 'link' ? 'Link' : 'Social') + '</td><td data-l="Role">' + esc(i.role) + '</td><td data-l="For">' + (i.to ? coWho(i.to) : '<span class="faint">anyone with the link</span>') + '</td><td data-l="Made">' + esc(when(i.created)) + '</td><td data-l="Ends">' + (i.expires ? esc(when(i.expires)) : 'never') + '</td><td data-l="Used">' + fmtN(i.uses) + '</td><td data-l="State">' + esc(i.state) + '</td><td>' + (i.state === 'open' ? '<button class="sm" data-rv="' + esc(i.id) + '">Revoke</button>' : '') + '</td></tr>').join('') || '<tr><td colspan="8" class="faint">No invites.</td></tr>') + '</tbody></table></div>'
      + '<div class="inline" style="margin-top:12px"><button class="sm" id="co-close">Close</button></div></section>';
    $('#co-close').onclick = () => { box.innerHTML = ''; };
  } catch (e) { box.innerHTML = ''; msg('#co-msg', e.message); } }
$('#co-rows').addEventListener('click', e => { const b = e.target.closest('[data-co]'); if (b) coOpen(b.dataset.co); });
$('#co-view').addEventListener('click', async e => { const sc = e.target.closest('[data-p]'); if (!sc) return; const id = sc.dataset.p, rm = e.target.closest('[data-rm]'), rv = e.target.closest('[data-rv]');
  try { if (rm) { if (!confirm('Remove this person from the project? They lose access at once.')) return; await api('/v1/admin/collab/' + encodeURIComponent(id) + '/members/' + encodeURIComponent(rm.dataset.rm) + '/remove', { method: 'POST', body: '{}' }); msg('#co-msg', 'Removed.', true); coOpen(id); SHOW.collab(); }
    else if (rv) { await api('/v1/admin/collab/' + encodeURIComponent(id) + '/invites/' + encodeURIComponent(rv.dataset.rv) + '/revoke', { method: 'POST', body: '{}' }); msg('#co-msg', 'Invite revoked.', true); coOpen(id); SHOW.collab(); } } catch (er) { msg('#co-msg', er.message); } });

/* ---------- Logs ---------- */
let lgNext = null;
SHOW.logs = () => loadLogs(false);
async function loadLogs(more) { const q = new URLSearchParams({ limit: '50' }); if ($('#lg-app').value) q.set('app', $('#lg-app').value); if ($('#lg-q').value.trim()) q.set('q', $('#lg-q').value.trim()); if (more && lgNext) q.set('before', lgNext);
  try { const j = await api('/v1/admin/logs?' + q); lgNext = j.next; const sel = $('#lg-app'), v = sel.value; sel.innerHTML = '<option value="">Every app</option>' + j.apps.map(a => '<option value="' + esc(a.app) + '">' + esc(a.app) + ' (' + a.n + ')</option>').join(''); sel.value = v;
    const rows = j.logs.map(l => '<tr><td class="nw il nl faint" data-l="When" title="' + esc(new Date(l.at).toLocaleString()) + '">' + esc(when(l.at)) + '</td><td class="il nl" data-l="App"><span class="badge">' + esc(l.app || '?') + '</span></td><td class="wrap nl o2" data-l="What"><b>' + esc(l.what || '') + '</b></td><td class="wrap nl o2" data-l="Details"><div class="clamp faint" title="Click to show all">' + esc(l.detail || '') + '</div></td><td class="nw nl il small" data-l="Account">' + (l.handle ? '@' + esc(l.handle) + '<small>' + esc(l.uid || '') + '</small>' : '<code>' + esc(l.uid || '') + '</code>') + '</td></tr>').join('');
    if (more) $('#lg-rows').insertAdjacentHTML('beforeend', rows); else $('#lg-rows').innerHTML = rows || '<tr><td colspan="5" class="faint">' + (q.has('app') || q.has('q') ? 'No log matches.' : 'No logs yet.') + '</td></tr>';
    $('#lg-more').hidden = !lgNext; msg('#lg-msg'); } catch (e) { msg('#lg-msg', e.message); } }
$('#lg-go').onclick = () => loadLogs(false); $('#lg-app').onchange = () => loadLogs(false); $('#lg-q').onkeydown = e => { if (e.key === 'Enter') loadLogs(false); }; $('#lg-more').onclick = () => loadLogs(true);
document.addEventListener('click', e => { const c = e.target.closest('.clamp'); if (c) c.classList.toggle('open'); });

/* ---------- Audit ---------- */
let auNext = null;
SHOW.audit = () => loadAudit(false);
async function loadAudit(more) { const q = new URLSearchParams({ limit: '50' }); if (more && auNext) q.set('before', auNext);
  try { const j = await api('/v1/admin/audit?' + q); auNext = j.next;
    const rows = j.rows.map(a => '<tr><td class="nw il nl faint" data-l="When" title="' + esc(new Date(a.at).toLocaleString()) + '">' + esc(when(a.at)) + '</td><td class="wrap il nl faint" data-l="Admin">' + esc(a.email || a.uid || '') + '</td><td class="nl" data-l="What"><b>' + esc(actName(a.action)) + '</b></td><td class="wrap nl" data-l="On">' + esc(a.target || '') + '</td><td class="wrap nl" data-l="Details"><div class="clamp faint">' + esc(a.detail || '') + '</div></td></tr>').join('');
    if (more) $('#au-rows').insertAdjacentHTML('beforeend', rows); else $('#au-rows').innerHTML = rows || '<tr><td colspan="5" class="faint">Nothing yet. Changes made on this site show up here.</td></tr>';
    $('#au-more').hidden = !auNext; msg('#au-msg'); } catch (e) { msg('#au-msg', e.message); } }
$('#au-more').onclick = () => loadAudit(true);

/* ---------- Settings (read only) ---------- */
SHOW.settings = async () => { try { const s = await api('/v1/admin/status'), on = (b, y, n) => '<span class="badge ' + (b ? 'ok' : 'warn') + '">' + (b ? y || 'On' : n || 'Off') + '</span>';
    const R = [['Payments (Stripe checkout)', on(s.pay.on) + (s.pay.on ? ' Albums with Sell with checkout ticked show Buy.' : ' Missing on the Worker: ' + s.pay.missing.map(k => '<code>' + esc(k) + '</code>').join(', ') + '. Free claims, card codes and gifts keep working.')],
      ['File storage (R2)', on(s.storage) + ' Songs, covers, CD designs, pictures and the cloud library.'], ['Messages', on(s.chats)], ['Compass Connect (devices)', on(s.devices)],
      ['Sign-in (Firebase project)', s.firebaseProject ? '<code>' + esc(s.firebaseProject) + '</code> ' + on(s.firebaseWebKey, 'Web key set', 'Web key missing') : on(false, '', 'Not set')],
      ['Token signing key', on(s.tokenKey, 'Set', 'Missing')], ['Message PIN pepper', s.msgPepper ? on(true, 'Set') : '<span class="badge">Not set: uses the token key</span>'],
      ['Admins', s.admins.length ? s.admins.map(esc).join('<br>') : on(false, '', 'None')],
      ['Database: chart tracking (020)', on(s.migrations['020'], 'Applied', 'Not applied')], ['Database: Artist profiles, folders, audit (021)', on(s.migrations['021'], 'Applied', 'Not applied')], ['Database: Messages bans (028)', on(s.migrations['028'], 'Applied', 'Not applied')], ['Database: separate Artist profile info (033)', on(s.migrations['033'], 'Applied', 'Not applied')], ['Database: Activity status (035)', on(s.migrations['035'], 'Applied', 'Not applied')],
      ['Local test sign-in (DEV_AUTH)', s.devAuth ? '<span class="badge bad">On</span> For local tests only. It must never be on in production.' : on(true, 'Off')]];
    const kv = rows => rows.map(r => '<div class="k">' + r[0] + '</div><div class="v">' + r[1] + '</div>').join('');
    $('#st-svc-b').innerHTML = kv(R.slice(0, 4)); $('#st-keys-b').innerHTML = kv(R.slice(4, 7)); $('#st-db-b').innerHTML = kv(R.slice(7));
    sum('st-svc', ['Checkout ' + (s.pay.on ? 'on' : 'off'), 'storage ' + (s.storage ? 'on' : 'off'), 'messages ' + (s.chats ? 'on' : 'off'), 'Connect ' + (s.devices ? 'on' : 'off')].join(' · '));
    sum('st-keys', [s.firebaseProject || 'no Firebase project', 'token key ' + (s.tokenKey ? 'set' : 'missing')].join(' · '));
    sum('st-db', ['020 ' + (s.migrations['020'] ? 'applied' : 'missing'), '021 ' + (s.migrations['021'] ? 'applied' : 'missing'), s.admins.length + ' admin' + (s.admins.length === 1 ? '' : 's'), 'DEV_AUTH ' + (s.devAuth ? 'ON' : 'off')].join(' · ')); msg('#st-msg'); } catch (e) { msg('#st-msg', e.message); } };

function accSums() { if (!acct) return; const A = acct.A, C = A.cloud;
  sum('ac-albums', A.tokens.length + ' album' + (A.tokens.length === 1 ? '' : 's')); sum('ac-plan', $('#a-plan-now').textContent); sum('ac-name', $('#a-who').textContent); }

</script></body></html>`;
