import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const root = resolve(process.argv[2] || 'apps/web/dist/verein');
const stats = JSON.parse(readFileSync(resolve(root, 'stats.json'), 'utf8'));
const initial = new Set();

/**
 * Erfasst einen Einstiegspunkt samt statisch eingebundenen JavaScript-Abhängigkeiten.
 * @param {string} name - Dateiname aus der esbuild-Ausgabestatistik.
 * @throws {Error} Wenn die Statistik eine unbekannte statische JavaScript-Ausgabe referenziert.
 */
function visit(name) {
  if (initial.has(name)) return;
  const output = stats.outputs[name];
  if (!output) throw new Error('Unbekannte Build-Ausgabe: ' + name);
  initial.add(name);
  for (const dependency of output.imports || []) {
    if (dependency.kind === 'import-statement' && !dependency.external) visit(dependency.path);
  }
}

for (const [name, output] of Object.entries(stats.outputs)) {
  if (output.entryPoint === 'src/main.ts' || name.endsWith('.css')) visit(name);
}

/**
 * Misst Dateigröße und reproduzierbare Komprimierungsgrößen einer Browserdatei.
 * @param {string} name - Dateiname relativ zum Browser-Ausgabeordner.
 * @returns {{name:string,bytes:number,gzip:number,brotli:number}} Größen in Byte; keine HTTP-Header.
 */
function measure(name) {
  const data = readFileSync(resolve(root, 'browser', name));
  return {
    name,
    bytes: data.length,
    gzip: gzipSync(data).length,
    brotli: brotliCompressSync(data, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
    }).length,
  };
}

const rows = [];
for (const name of Object.keys(stats.outputs)) {
  if (/\.(js|css)$/.test(name)) rows.push({ ...measure(name), initial: initial.has(name) });
}
const totals = { bytes: 0, gzip: 0, brotli: 0 };
for (const row of rows) {
  if (row.initial) {
    totals.bytes += row.bytes;
    totals.gzip += row.gzip;
    totals.brotli += row.brotli;
  }
}
const assets = [];
for (const name of readdirSync(resolve(root, 'browser/media'))) {
  assets.push({ name: basename(name), bytes: statSync(resolve(root, 'browser/media', name)).size });
}
console.log(
  JSON.stringify({ node: process.version, initial: totals, files: rows, media: assets }, null, 2),
);
