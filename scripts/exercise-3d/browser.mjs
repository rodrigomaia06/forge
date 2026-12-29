// Runs the app's own exercise player in Playwright's Chromium for the packing script and the sheet tool, without a
// bundler: this server turns the player's TypeScript into JavaScript and an import map finds three.js.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import ts from 'typescript';

export const root = resolve(import.meta.dirname, '../..');
/** The width and height of the picture in CSS pixels: the card of an iPhone Air, a little rounded. */
export const WIDTH = 384;
export const HEIGHT = 320;

const FOLDERS = {
  '/three/': 'node_modules/three/',
  '/player/': 'src/components/exercise3d/player/',
  '/assets/': 'assets/exercise3d/',
  '/tool/': 'scripts/exercise-3d/',
};
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.webp': 'image/webp' };
const PAGE = `<!doctype html><meta charset="utf-8">
<style>body { margin: 0 } canvas { display: block; width: ${WIDTH}px; height: ${HEIGHT}px }</style>
<script type="importmap">{ "imports": {
  "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/"
} }</script>
<canvas></canvas>
<script type="module" src="/tool/opening.mjs"></script>`;

export const transpile = (source) =>
  ts.transpileModule(source, { compilerOptions: { target: 'ES2022', module: 'ESNext' } }).outputText;

async function serve(url) {
  if (url === '/') return ['text/html', PAGE];
  const folder = Object.keys(FOLDERS).find((prefix) => url.startsWith(prefix));
  if (!folder) return null;
  const base = join(root, FOLDERS[folder]);
  const path = normalize(join(base, url.slice(folder.length)));
  if (!path.startsWith(base)) return null;
  if (folder === '/player/') return ['text/javascript', transpile(await readFile(`${path}.ts`, 'utf8'))];
  return [TYPES[extname(path)] ?? 'application/octet-stream', await readFile(path)];
}

/**
 * Calls `work(page, item)` for every item on `count` pages at once. In a page, `window.exercise3d` holds the functions of
 * opening.mjs.
 */
export async function onPages(items, work, count = 6) {
  const server = createServer((request, response) => {
    serve(new URL(request.url, 'http://localhost').pathname).then(
      (found) => {
        response.writeHead(found ? 200 : 404, found ? { 'content-type': found[0], 'cache-control': 'no-store' } : {});
        response.end(found?.[1]);
      },
      () => response.writeHead(404).end(),
    );
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  const queue = [...items.entries()];
  const results = [];
  try {
    await Promise.all(
      Array.from({ length: Math.min(count, queue.length) }, async () => {
        const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 3 });
        page.on('pageerror', (error) => console.error(String(error)));
        await page.goto(`http://127.0.0.1:${server.address().port}/`);
        await page.waitForFunction(() => 'exercise3d' in window);
        while (queue.length) {
          const [i, item] = queue.shift();
          results[i] = await work(page, item);
        }
      }),
    );
  } finally {
    await browser.close();
    server.close();
  }
  return results;
}
