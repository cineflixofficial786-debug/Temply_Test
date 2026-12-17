import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [target, output = '.local/baseline/v7'] = process.argv.slice(2);
const source = pathToFileURL(resolve('design/Temply-Design-Kit-V7/reference/Temply-Landing-V7.html'));
const url = target ?? source.href;
const root = resolve(output);
const playwrightModule = process.env.TEMPLY_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwrightModule ? pathToFileURL(playwrightModule).href : 'playwright-core');
const browser = await chromium.launch({ channel: 'msedge', headless: true });

const sections = [
  ['navigation', '.top'], ['hero', '#hero'], ['phone', '#how'], ['film', '#product-film'],
  ['demo', '#demo'], ['steps', '#steps'], ['features', '#easy'], ['audience', '#foryou'],
  ['deck', '#check'], ['scenarios', '#scenarios'], ['faq', '#faq'], ['cta', '.final2'], ['footer', '.foot2'],
];
const viewports = [[360, 640], [390, 844], [430, 932], [768, 1024], [1024, 768],
  [1280, 800], [1440, 900], [1920, 1080], [844, 390]];

try {
  await mkdir(root, { recursive: true });
  const evidence = [];
  for (const [width, height] of viewports) {
    const viewport = { width, height };
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(url, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const geometry = await page.evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        ratio: window.devicePixelRatio,
      }));
      if (geometry.width !== width || geometry.height !== height) {
        throw new Error('Unexpected viewport: ' + JSON.stringify(geometry));
      }

      const folder = join(root, width + 'x' + height);
      await mkdir(folder, { recursive: true });
      const bounds = {};
      for (const [name, selector] of sections) {
        const entry = page.locator(selector).first();
        await entry.evaluate((node) => window.scrollTo(0, Math.max(0, node.getBoundingClientRect().top + window.scrollY)));
        await page.screenshot({ path: join(folder, name + '.png'), animations: 'disabled' });
        bounds[name] = await entry.boundingBox();
      }
      evidence.push({ viewport, geometry, bounds, errors });
      console.log('Captured ' + width + 'x' + height);
    } finally {
      await context.close();
    }
  }
  await writeFile(join(root, 'evidence.json'), JSON.stringify({ url, browser: browser.version(), evidence }, null, 2));
} finally {
  await browser.close();
}
