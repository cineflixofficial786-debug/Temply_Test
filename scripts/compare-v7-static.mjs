import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { kit, startV7Preview } from './lib/v7-preview.mjs';

const dpr = Number(process.env.TEMPLY_COMPARE_DPR ?? '1');
if (dpr !== 1 && dpr !== 2) throw new Error('Comparison DPR must be 1 or 2');
const evidenceDir = resolve('.local/v7-static-diff' + (dpr === 2 ? '-dpr2' : ''));

const sections = [
  ['navigation', '.top'], ['hero', '#hero'], ['phone', '#how'], ['film', '#product-film'],
  ['demo', '#demo'], ['steps', '#steps'], ['features', '#easy'], ['audience', '#foryou'],
  ['deck', '#check'], ['scenarios', '#scenarios'], ['faq', '#faq'], ['cta', '.final2'], ['footer', '.foot2'],
];
const sizes = [[360, 640], [390, 844], [430, 932], [768, 1024], [1024, 768],
  [1280, 800], [1440, 900], [1920, 1080], [844, 390]];
const selected = process.env.TEMPLY_COMPARE_VIEWPORT;
const profiles = selected ? sizes.filter(([width, height]) => width + 'x' + height === selected) : sizes;
if (!profiles.length) throw new Error('Unknown comparison viewport');
const playwright = process.env.TEMPLY_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : 'playwright-core');

function pixelDifference(page, expected, actual) {
  if (expected.equals(actual)) return { exact: 0, beyondRounding: 0 };
  return page.evaluate(async ([reference, exported]) => {
    const getPixels = async (encoded) => {
      const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    };
    const [first, second] = await Promise.all([getPixels(reference), getPixels(exported)]);
    if (first.length !== second.length) return { exact: 1, beyondRounding: 1 };
    let exact = 0;
    let beyondRounding = 0;
    for (let i = 0; i < first.length; i += 4) {
      const delta = Math.max(Math.abs(first[i] - second[i]), Math.abs(first[i + 1] - second[i + 1]),
        Math.abs(first[i + 2] - second[i + 2]), Math.abs(first[i + 3] - second[i + 3]));
      if (delta > 0) exact++;
      if (delta > 1) beyondRounding++;
    }
    const pixels = first.length / 4;
    return { exact: exact / pixels, beyondRounding: beyondRounding / pixels };
  }, [expected.toString('base64'), actual.toString('base64')]);
}

async function position(page, selector) {
  const locator = page.locator(selector).first();
  return locator.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y + window.scrollY, width: rect.width, height: rect.height };
  });
}

async function capture(page, selector, path) {
  await page.bringToFront();
  await page.locator(selector).first().evaluate((node) => {
    window.scrollTo(0, Math.max(0, node.getBoundingClientRect().top + window.scrollY));
  });
  await wait(40);
  return page.screenshot({ animations: 'disabled', path });
}

const server = await startV7Preview();
const { origin } = server;
let browser;
try {
  for (const name of ['Temply-Demo-Preview.png', 'Temply-Product-Demo.mp4']) {
    const response = await fetch(origin + '/v7/' + name);
    const emitted = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !emitted.equals(await readFile(join(kit, 'assets', name)))) {
      throw new Error('Export is missing original media bytes: ' + name);
    }
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  await mkdir(evidenceDir, { recursive: true });
  const details = [];
  let failures = 0;

  for (const [width, height] of profiles) {
    const viewport = { width, height };
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, reducedMotion: 'reduce', javaScriptEnabled: false });
    try {
      const [reference, exported] = await Promise.all([context.newPage(), context.newPage()]);
      await Promise.all([reference.goto(origin + '/reference'), exported.goto(origin + '/')]);
      await Promise.all([reference.evaluate(() => document.fonts.ready), exported.evaluate(() => document.fonts.ready)]);

      const folder = join(evidenceDir, width + 'x' + height);
      await mkdir(folder, { recursive: true });
      for (const [name, selector] of sections) {
        const [expected, actual] = await Promise.all([position(reference, selector), position(exported, selector)]);
        const geometryDiff = Math.max(...Object.keys(expected).map((field) => Math.abs(expected[field] - actual[field])));
        const refPng = await capture(reference, selector, join(folder, name + '-reference.png'));
        const outPng = await capture(exported, selector, join(folder, name + '-export.png'));
        const pixels = await pixelDifference(exported, refPng, outPng);
        if (geometryDiff > 2 || pixels.beyondRounding > 0.01) failures++;
        details.push({ viewport, name, expected, actual, geometryDiff, pixels });
      }
      console.log('Compared ' + width + 'x' + height + ' with ' + failures + ' cumulative failures');
    } finally {
      await context.close();
    }
  }

  await writeFile(join(evidenceDir, selected ? selected + '-report.json' : 'report.json'), JSON.stringify({
    browser: browser.version(), dpr, mode: 'JavaScript disabled, reduced motion',
    pixelChannelTolerance: 1, failures, details,
  }, null, 2));
  if (failures) process.exitCode = 1;
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
