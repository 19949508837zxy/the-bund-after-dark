// 构建脚本：把 Three.js + 后处理打包，并把全部源码内联进单个 index.html
// 用法：npm run build
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const r = (p) => resolve(root, p);

await mkdir(r('dist'), { recursive: true });

await build({
  entryPoints: [r('src/vendor-entry.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  legalComments: 'none',
  outfile: r('dist/vendor.bundle.js'),
});

const [template, css, vendor, core, poster, world, main] = await Promise.all([
  readFile(r('src/template.html'), 'utf8'),
  readFile(r('src/styles.css'), 'utf8'),
  readFile(r('dist/vendor.bundle.js'), 'utf8'),
  readFile(r('src/app-core.js'), 'utf8'),
  readFile(r('src/poster2d.js'), 'utf8'),
  readFile(r('src/world3d.js'), 'utf8'),
  readFile(r('src/main.js'), 'utf8'),
]);

const app = [core, poster, world, main].join('\n\n');

await writeFile(r('dist/app.readable.js'), app, 'utf8');

const html = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__VENDOR__*/', () => vendor.replace(/<\/script/gi, '<\\/script'))
  .replace('/*__APP__*/', () => app.replace(/<\/script/gi, '<\\/script'));

await writeFile(r('index.html'), html, 'utf8');
console.log(`index.html built · ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
