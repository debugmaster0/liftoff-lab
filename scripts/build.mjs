// Bundles everything into one HTML file that works from file:// with no network.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const common = { bundle: true, minify: true, write: false, absWorkingDir: root, loader: { '.jpg': 'dataurl', '.woff2': 'dataurl', '.json': 'json' } };

// A file:// page cannot load a worker from a separate file, so its source travels inside the app.
const worker = await build({ ...common, entryPoints: ['src/coach/worker.js'], format: 'iife', target: 'es2020' });
const js = await build({
  ...common, entryPoints: ['src/main.js'], format: 'iife', target: 'es2020', legalComments: 'inline',
  define: { COACH_WORKER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
});
const css = await build({ ...common, entryPoints: ['src/styles/app.css'] });
const html = readFileSync(`${root}/src/index.html`, 'utf8')
  .replace('/*CSS*/', () => css.outputFiles[0].text)
  .replace('/*JS*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));
writeFileSync(`${root}/LiftoffLab.html`, html);
console.log(`LiftoffLab.html ${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB`);
