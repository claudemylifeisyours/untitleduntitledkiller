// flcare adopts a project opened straight in FL Studio (not launched from Compass), so APM captures its saves.
// Plain `node desktop/test/apm-fl-adopt.test.js`. No Electron: a JSON file stands in for FL (COMPASS_TEST_FL_STATE).
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fladopt-'));
const flState = path.join(tmp, 'fl.json');
process.env.COMPASS_TEST_FL_STATE = flState;

const H = {}, ipc = { handle: (n, fn) => { H[n] = fn; } };
const saves = [];
const app = { isPackaged: false, getPath: () => tmp };
const h = { onSave: f => saves.push(f), app, win: () => null, flUserDir: () => tmp, dataDir: () => tmp,
  dawScan: () => ({}), exeOk: () => true, installMajor: () => 0, flOpenFile: async () => ({ ok: true }), zipRead: () => [], zipWrite: () => Buffer.alloc(0),
  openPaths: () => [] /* unused in TEST: projects come from the FL state file */ };
require('../flcare-main').register(ipc, h);

const setFL = st => fs.writeFileSync(flState, JSON.stringify(st));
const tick = () => H['tp-fl-care-tick']({});
let fails = 0; const ok = (name, v) => { console.log((v ? '  ok  ' : 'FAIL  ') + name); if (!v) fails++; };

(async () => {
  // a project the owner opened directly in FL (Compass never launched it)
  const dir = path.join(tmp, 'Beat'); fs.mkdirSync(dir); const flp = path.join(dir, 'Beat.flp');
  let mt = Date.now() - 1e6; const write = n => { fs.writeFileSync(flp, crypto.randomBytes(n)); mt += 5000; fs.utimesSync(flp, mt / 1000, mt / 1000); };
  write(1000);

  // FL not running yet: nothing adopted
  setFL({ running: false, titles: [], projects: [flp] });
  await tick(); ok('FL closed: nothing adopted', saves.length === 0);

  // FL running with this project in its window title: adopted, but no version yet (no save since adopt)
  setFL({ running: true, titles: ['FL Studio 21 - Beat'], projects: [flp] });
  const r = await tick(); ok('FL open: the directly-opened project is adopted as a watched session', r.sessions === 1);
  ok('adopting alone makes no version (no churn)', saves.length === 0);

  // a real save (mtime advances): APM is told to capture it
  write(1200); await tick(); ok('a save in FL is captured (onSave fired)', saves.length === 1 && path.resolve(saves[0]) === path.resolve(flp));

  // adopting again does not duplicate the session or re-fire
  await tick(); ok('no duplicate session, no spurious capture on re-tick', (await tick()).sessions === 1 && saves.length === 1);

  // another save fires again
  write(1300); await tick(); ok('a second save is captured too', saves.length === 2);

  // a project NOT named in the title is not adopted
  const dir2 = path.join(tmp, 'Other'); fs.mkdirSync(dir2); const flp2 = path.join(dir2, 'Other.flp'); fs.writeFileSync(flp2, crypto.randomBytes(500));
  setFL({ running: true, titles: ['FL Studio 21 - Beat'], projects: [flp, flp2] });
  const r2 = await tick(); ok('a project not in the FL title is not adopted', r2.sessions === 1);

  console.log(fails ? `\napm-fl-adopt: ${fails} FAILED` : '\napm-fl-adopt: all tests passed');
  process.exit(fails ? 1 : 0);
})();
