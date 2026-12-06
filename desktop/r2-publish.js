// Publishes the installer, the update feed and the hotfix page files to Cloudflare R2 (the compass-files bucket).
// Installed copies of Compass Music Player fetch these from Compass's own worker (/dl/...), never from GitHub, so
// the repository is never used as a file host. Used by the build and hotfix workflows.
// Needs CLOUDFLARE_API_TOKEN (and account) in the environment; the bucket + account come from the worker's wrangler.toml.
const { execSync } = require('child_process'), fs = require('fs'), path = require('path');
const CFG = path.join(__dirname, '..', 'backend', 'token-server', 'wrangler.toml');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.exe': 'application/octet-stream', '.dmg': 'application/octet-stream', '.apk': 'application/vnd.android.package-archive' };
function put(key, file) {
  const ct = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  execSync(`npx -y wrangler@3 r2 object put "compass-files/${key}" --file "${file}" --config "${CFG}" --content-type "${ct}"`, { stdio: 'inherit' });
}
function putDir(prefix, dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); e.isDirectory() ? putDir(prefix + '/' + e.name, f) : put(prefix + '/' + e.name, f); } }
for (const a of process.argv.slice(2)) { const i = a.indexOf('='), k = a.slice(0, i), v = a.slice(i + 1); k.startsWith('dir:') ? putDir(k.slice(4), v) : put(k, v); }
