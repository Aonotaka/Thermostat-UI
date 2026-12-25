/** Renders public/icon.svg to the PNG sizes phones need. Requires Playwright:
 *  npx -p playwright node scripts/icons.mjs */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const svg = readFileSync('public/icon.svg', 'utf8');
// iOS and Android cut their own corners, so those two need a full square.
const square = svg.replace('rx="112"', '');
const files = [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, square],
  ['apple-touch-icon.png', 180, square],
];
const browser = await chromium.launch();
for (const [name, size, source] of files) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${source}`);
  await page.screenshot({ path: `public/${name}`, omitBackground: true });
  await page.close();
}
await browser.close();
