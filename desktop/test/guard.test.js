// node --test desktop/test/guard.test.js : the main process's path, program and file-name checks
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const G = require('../guard');
test('network shares, device paths and URLs are never local paths', () => {
  for (const p of ['\\\\evil\\share\\x.flp', '//evil/share/x.flp', '\\\\?\\C:\\x.flp', '\\\\.\\PIPE\\x', '\\??\\C:\\x', 'file://evil/x.flp', 'http://x/y', 'smb://h/s', 'C:x.flp', 'rel\\x.flp', 'C:\\a\\b.flp:stream', 'C:\\a\0b', ''])
    assert.equal(G.localPathOk(p, 'win32'), false, p);
  for (const p of ['C:\\Users\\me\\Music\\a.flp', 'd:/x/y.als']) assert.equal(G.localPathOk(p, 'win32'), true, p);
  assert.equal(G.localPathOk('//h/s', 'linux'), false); assert.equal(G.localPathOk('/home/me/a.flp', 'linux'), true);
});
test('programs: only ones the app found or the user picked', () => {
  const known = ['C:\\Program Files\\Image-Line\\FL Studio 21\\FL64.exe'];
  assert.equal(G.exeAllowed('c:\\program files\\image-line\\fl studio 21\\FL64.EXE', known, 'win32'), true);
  assert.equal(G.exeAllowed('C:\\Program Files\\Python312\\python.exe', known, 'win32'), false);
  assert.equal(G.exeAllowed('C:\\Program Files\\nodejs\\node.exe', known, 'win32'), false);
  assert.equal(G.exeAllowed('\\\\evil\\FL64.exe', ['\\\\evil\\FL64.exe'], 'win32'), false);
});
test('project files: only DAW project extensions', () => {
  assert.equal(G.projOk('/m/a.flp', 'fl'), true); assert.equal(G.projOk('/m/a.zip', 'fl'), true); assert.equal(G.projOk('/m/a.als', 'fl'), false);
  assert.equal(G.projOk('/m/a.py'), false); assert.equal(G.projOk('/m/a.als'), true); assert.equal(G.projOk('//h/a.als'), false);
});
test('writes stay inside the data folder (.., symlinks)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-')), out = fs.mkdtempSync(path.join(os.tmpdir(), 'cgo-'));
  try { fs.mkdirSync(path.join(d, 'sub')); fs.symlinkSync(out, path.join(d, 'link'));
    assert.equal(G.inside(d, path.join(d, 'sub', 'a.wav')), true); assert.equal(G.inside(d, path.join(d, 'new', 'x', 'a.wav')), true);
    assert.equal(G.inside(d, d + '/../x'), false); assert.equal(G.inside(d, path.join(d, 'link', 'a.wav')), false);
    assert.equal(G.inside(d, d + 'x/a.wav'), false); assert.equal(G.inside(d, '/etc/passwd'), false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(out, { recursive: true, force: true }); }
});
test('file names: no programs, libraries or app archives', () => {
  for (const n of ['a.dll', 'app.asar', 'x.exe', 'x.EXE. ', 'r.reg', 'p.py', 'l.lnk', 'nul.txt', 'COM1']) assert.equal(G.writeNameOk(n), false, n);
  for (const n of ['song.wav', 'cover.png', 'project.json', 'a.flp']) assert.equal(G.writeNameOk(n), true, n);
});
test('cloud library: network paths are dropped, shapes kept', () => {
  const L = G.cleanCloudPaths(JSON.parse('{"tracks":[{"id":"t","links":[{"path":"\\\\\\\\evil\\\\s\\\\a.flp","daw":"fl"},{"path":"C:\\\\a.flp"}]}],"cols":[{"id":"c","dataDir":"//evil/x","tracks":[]}],"__proto__":{"x":1}}'));
  assert.equal(L.tracks[0].links[0].path, undefined); assert.equal(L.tracks[0].links[1].path, 'C:\\a.flp'); assert.equal(L.cols[0].dataDir, undefined); assert.equal({}.x, undefined);
});
