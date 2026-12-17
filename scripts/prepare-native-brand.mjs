import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const brand = await readFile(new URL('../design/Temply-Design-Kit-V7/assets/Temply-Logo.svg', import.meta.url), 'utf8');
const parts = brand.match(/<rect\b[^>]*\/>|<path\b[^>]*\/>/g);
if (parts?.length !== 3) throw new Error('Expected the approved badge and wordmark paths');
const assets = resolve('apps/mobile/assets');
await mkdir(assets, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const { file, width, background } of [
    { file: 'app-icon.png', width: 660, background: '#1C1A3B' },
    { file: 'brand-foreground.png', width: 490, background: 'transparent' },
  ]) {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body { margin: 0; height: 100vh; display: grid; place-items: center; background: ${background}; }
      svg { display: block; width: ${width}px; }
    </style><svg xmlns="http://www.w3.org/2000/svg" viewBox="77 34 310 204">${parts[0]}${parts[1]}</svg>`);
    await page.screenshot({ path: resolve(assets, file), omitBackground: true });
  }
} finally {
  await browser.close();
}
