import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startV7Preview } from './lib/v7-preview.mjs';

const playwright = process.env.TEMPLY_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : 'playwright-core');
const artifacts = resolve('.local/utility-layout');
const server = await startV7Preview();
let browser;

try {
  await mkdir(artifacts, { recursive: true });
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  for (const [width, height] of [[360, 640], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: 'light' });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const response = await page.goto(server.origin + '/inbox');
      assert.equal(response.status(), 200);
      assert.equal(await page.title(), 'Inbox | Temply');
      assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex, nofollow');
      assert.equal(await page.locator('.tm-generator h1').textContent(), 'Your temporary email address');
      assert.deepEqual(await page.locator('.tm-actions button').allTextContents(), [' Copy', ' Refresh', ' Change', ' Delete']);
      const geometry = await page.locator('.tm-tool').evaluate((node) => ({
        overflow: node.scrollWidth > node.clientWidth,
        viewport: innerWidth,
        background: getComputedStyle(node.querySelector('.tm-masthead')).backgroundColor,
      }));
      assert.deepEqual(geometry, { overflow: false, viewport: width, background: 'rgb(28, 26, 59)' });
      assert.equal(await page.locator('.tm-top img').evaluate((image) => image.complete && image.naturalWidth > 0), true);
      await page.screenshot({ path: join(artifacts, width + '-light.png') });
      const theme = page.getByLabel('Appearance');
      await theme.focus();
      await theme.press('End');
      await page.locator('.tm-tool[data-theme="dark"]').waitFor({ timeout: 3000 });
      await page.screenshot({ path: join(artifacts, width + '-dark.png') });
      await page.reload();
      await page.locator('.tm-tool[data-theme="dark"]').waitFor({ timeout: 3000 });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log('Utility direct navigation, private-index policy, media, responsive layout and keyboard theme verified');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
