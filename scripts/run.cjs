'use strict';
// Permite iniciar desde Node 20 en este equipo usando el Node 24 de Codex.
// En un servidor de producción se instala Node 24 y se ejecuta normalmente.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const candidates = [
  process.env.NATIVITAS_NODE,
  Number(process.versions.node.split('.')[0]) >= 24 ? process.execPath : null,
  path.join(os.homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
].filter(Boolean);
const runtime = candidates.find(candidate => {
  if (!fs.existsSync(candidate)) return false;
  const version = spawnSync(candidate, ['--version'], { encoding: 'utf8', windowsHide: true });
  return version.status === 0 && Number(version.stdout.trim().replace(/^v/, '').split('.')[0]) >= 24;
});
if (!runtime) {
  console.error('Se necesita Node.js 24 o posterior. Instálalo o indica su ruta en NATIVITAS_NODE.');
  process.exit(1);
}
const args = process.argv.slice(2);
const result = spawnSync(runtime, args, { stdio: 'inherit', windowsHide: true, cwd: path.resolve(__dirname, '..'), env: process.env });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
