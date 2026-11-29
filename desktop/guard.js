// What the page may ask the desktop shell to touch (security). Plain Node, no Electron, so test/guard.test.js can check it directly.
// The page is treated as untrusted: a path or program it sends is only used when these checks pass.
const path = require('path');
const fs = require('fs');

/* A local, absolute file path. Never a network share (\\host\share, //host/share: Windows would send the user's NTLM hash
   to that host just by looking), a device or long-path namespace (\\?\, \\.\, \??\), a URL (file:, http:, smb:...), or
   anything with NUL / control characters. `plat` lets tests check Windows rules on Linux. */
function localPathOk(p, plat = process.platform) {
  if (typeof p !== 'string' || !p || p.length > 1000 || /[\x00-\x1f]/.test(p)) return false;
  if (/^[\\/]{2}/.test(p) || /^\\\?\?\\/.test(p)) return false; // UNC, //host, \\?\, \\.\, \??\
  if (/^[a-z][a-z0-9+.-]+:/i.test(p) && !/^[a-z]:[\\/]/i.test(p)) return false; // a URL scheme (a drive letter is fine)
  if (plat === 'win32') { if (!/^[a-z]:[\\/]/i.test(p)) return false; if (/:/.test(p.slice(2))) return false; } // drive paths only; no alternate data streams
  else if (!p.startsWith('/')) return false;
  return true;
}
const norm = (p, plat = process.platform) => { const P = plat === 'win32' ? path.win32 : path.posix; const r = P.resolve(p); return plat === 'win32' || plat === 'darwin' ? r.toLowerCase() : r; };
// The real path of p's deepest existing part, plus the not-yet-existing rest: a symlink or junction inside a folder can't lead out of it.
function realish(p) {
  let cur = path.resolve(p); const rest = [];
  for (let i = 0; i < 200; i++) {
    try { return path.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch (e) {}
    const up = path.dirname(cur); if (up === cur) break; rest.push(path.basename(cur)); cur = up;
  }
  return path.resolve(p);
}
/* p is root itself or inside it, after resolving "..", case (Windows/macOS) and symlinks. */
function inside(root, p, plat = process.platform, real = true) {
  if (!localPathOk(root, plat) || !localPathOk(p, plat)) return false;
  const P = plat === 'win32' ? path.win32 : path.posix;
  if (String(p).split(/[\\/]+/).includes('..')) return false;
  const r = norm(real ? realish(root) : root, plat), f = norm(real ? realish(p) : p, plat);
  return f === r || f.startsWith(r.endsWith(P.sep) ? r : r + P.sep);
}
const insideAny = (roots, p, plat, real) => [...roots].some(r => inside(r, p, plat, real));

/* Project files a DAW opens, by DAW. The page can only open these, and only with that DAW's program. */
const PROJ_EXT = { fl: ['flp', 'zip'], ableton: ['als'], logic: ['logicx'], studioone: ['song'], reaper: ['rpp'], cubase: ['cpr'], bitwig: ['bwproject'], protools: ['ptx'], reason: ['reason'], garageband: ['band'] };
const ALL_PROJ = [].concat(...Object.values(PROJ_EXT));
const PROJ_RE = new RegExp('\\.(' + ALL_PROJ.join('|') + ')$', 'i');
const projOk = (f, daw) => localPathOk(f) && new RegExp('\\.(' + (PROJ_EXT[daw] || ALL_PROJ).join('|') + ')$', 'i').test(f);

/* A program the page may start: exactly one the app found itself (DAW scan) or one the user picked in a native file dialog.
   Living under Program Files is not enough (anything there, like python.exe or node.exe, would run a planted file). */
function exeAllowed(f, known, plat = process.platform) {
  if (!localPathOk(f, plat)) return false;
  const k = norm(f, plat); for (const x of known) if (typeof x === 'string' && norm(x, plat) === k) return true;
  return false;
}

/* Files the page may write: never programs, scripts, libraries or anything Windows runs or loads. */
const EXEC_EXT = /\.(exe|bat|cmd|com|ps1|psm1|psd1|vbs|vbe|js|jse|mjs|cjs|wsf|wsh|msi|msp|mst|scr|hta|lnk|pif|cpl|jar|reg|url|scf|app|command|sh|dll|sys|drv|ocx|asar|node|py|pyw|pyc|ps|inf|appref-ms|settingcontent-ms|library-ms|gadget|application|xbap|website|desktop|workflow|action|terminal|bash|zsh|csh|ksh|chm|msc|diagcab|iso|img|vhd|vhdx)$/i;
const writeNameOk = n => typeof n === 'string' && !!n && !EXEC_EXT.test(n.replace(/[\s.]+$/, '')) && !/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n.split(/[\\/]/).pop());

/* Cloud library objects (index.html cleans them too): paths that came from the cloud are only kept when they are plain local paths. */
const PATHY = /^(path|file|dir|dataDir|diskDir|exe|folder)$/i;
function cleanCloudPaths(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 8) return o;
  if (Array.isArray(o)) return o.map(x => cleanCloudPaths(x, depth + 1));
  for (const k of Object.keys(o)) { const v = o[k];
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') { delete o[k]; continue; }
    if (typeof v === 'string' && PATHY.test(k) && !localPathOk(v, /^[a-z]:[\\/]/i.test(v) ? 'win32' : 'posix')) delete o[k];
    else if (v && typeof v === 'object') o[k] = cleanCloudPaths(v, depth + 1); }
  return o;
}

module.exports = { localPathOk, inside, insideAny, realish, exeAllowed, projOk, PROJ_EXT, PROJ_RE, EXEC_EXT, writeNameOk, cleanCloudPaths };
