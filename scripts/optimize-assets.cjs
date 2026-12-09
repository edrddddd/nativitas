'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
let sharp;
try { sharp = require('sharp'); }
catch {
  try { sharp = require(path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp')); }
  catch { console.error('Para regenerar fotografías instala sharp como herramienta de desarrollo: npm install --save-dev sharp. Las imágenes generadas ya vienen incluidas.'); process.exit(1); }
}
const root = path.resolve(__dirname, '..');
const assets = path.join(root, 'tacos-nativitas', 'assets');
const output = path.join(assets, 'optimized');
const jobs = [
  ['media/2.png', 'hero-wide', 1800, 1000],
  ['media/2.png', 'hero', 1500, 1100],
  ['media/2.png', 'hero-small', 760, 800],
  ['media/23.png', 'pastor', 800, 640],
  ['media/IMG_3413.jpg', 'alambre', 800, 640],
  ['media/flan.jpg', 'flan', 800, 640],
  ['media/trompo.jpg', 'restaurant', 1000, 1000],
  ['media/trompo.jpg', 'banquetes', 1200, 900],
  ['media/caldos.jpg', 'caldos', 800, 640],
  ['media/cebollitas.jpg', 'cebollitas', 800, 640],
  ['media/IMG_3518.jpg', 'quesadilla', 800, 640],
  ['media/IMG_3482.jpg', 'especialidad', 800, 640],
  ['media/IMG_3464.jpg', 'guacamole', 800, 640],
  ['mascota.svg', 'mascota', 160, 160]
];
(async () => {
  await fs.mkdir(output, { recursive: true });
  const sizes = [];
  for (const [source, name, width, height] of jobs) {
    const target = path.join(output, name + '.webp');
    await sharp(path.join(assets, source)).rotate().resize({ width, height, fit: name === 'mascota' ? 'inside' : 'cover', withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toFile(target);
    const before = (await fs.stat(path.join(assets, source))).size;
    const after = (await fs.stat(target)).size;
    sizes.push({ source, output: name + '.webp', originalBytes: before, optimizedBytes: after });
  }
  for (let index = 1; index <= 4; index++) {
    const source = path.join(assets, 'menu', index + '.png');
    const target = path.join(output, 'menu-' + index + '.webp');
    await sharp(source).resize({ width: 1800, withoutEnlargement: true }).webp({ quality: 88, effort: 5 }).toFile(target);
    sizes.push({ source: 'menu/' + index + '.png', output: 'menu-' + index + '.webp', originalBytes: (await fs.stat(source)).size, optimizedBytes: (await fs.stat(target)).size });
  }
  await fs.copyFile(path.join(root, 'data', 'content.json'), path.join(assets, 'content.json'));
  await fs.writeFile(path.join(root, 'docs', 'asset-sizes.json'), JSON.stringify(sizes, null, 2) + '\n');
  console.log('Imágenes optimizadas y contenido estático generados.');
  console.table(sizes.map(row => ({ archivo: row.output, KiB: (row.optimizedBytes / 1024).toFixed(1), reduccion: (100 - row.optimizedBytes / row.originalBytes * 100).toFixed(1) + '%' })));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
