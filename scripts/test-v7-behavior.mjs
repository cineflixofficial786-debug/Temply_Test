import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startV7Preview } from './lib/v7-preview.mjs';

const playwright = process.env.TEMPLY_PLAYWRIGHT_MODULE;
const { chromium } = await import(playwright ? pathToFileURL(playwright).href : 'playwright-core');
const artifacts = resolve('.local/v7-behavior');

async function center(page, selector) {
  await page.locator(selector).first().evaluate((node) => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
}

async function boot(browser, origin, options) {
  const context = await browser.newContext(options);
  await context.route('**/*', (route) =>
    route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const page = await context.newPage();
  const errors = [];
  const apiCalls = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => { if (entry.type() === 'error') errors.push(entry.text()); });
  page.on('request', (request) => { if (request.url().includes('/api/')) apiCalls.push(request.url()); });
  await page.goto(origin + '/');
  try {
    await page.locator('#temply-v7[data-v7-ready="true"]').waitFor({ state: 'attached', timeout: 12_000 });
  } catch (error) {
    console.error('Browser initialization errors:', errors);
    await context.close();
    throw error;
  }
  return { context, page, errors, apiCalls };
}

async function desktop(browser, origin) {
  const { context, page, errors, apiCalls } = await boot(browser, origin, { viewport: { width: 1440, height: 900 } });
  try {
    assert.equal(await page.title(), 'Temply — Temporary Email. Made Simple.');
    const executable = await page.evaluate(() => ({
      gsap: window.gsap.version, scroll: window.ScrollTrigger.version, split: window.SplitText.version,
      overwrittenWidth: document.documentElement.scrollWidth > innerWidth,
    }));
    assert.deepEqual(executable, { gsap: '3.13.0', scroll: '3.13.0', split: '3.13.0', overwrittenWidth: false });
    await page.locator('.intro-mark').waitFor({ state: 'detached' });
    await page.screenshot({ path: join(artifacts, 'desktop-hero.png') });

    await center(page, '.apps .stage');
    await page.waitForFunction(() => document.querySelector('.phone-inbox span')?.textContent.includes('1 message'), undefined, { timeout: 6000 });
    await page.waitForFunction(() => document.querySelector('.phone-inbox span')?.textContent.includes('2 messages'), undefined, { timeout: 8000 });
    await page.screenshot({ path: join(artifacts, 'phone-two-messages.png') });

    await center(page, '#product-film video');
    await page.waitForFunction(() => !document.querySelector('#product-film video').paused, undefined, { timeout: 7000 });
    await page.screenshot({ path: join(artifacts, 'film-playing.png') });
    await center(page, '#hero');
    await page.waitForFunction(() => document.querySelector('#product-film video').paused);
    await center(page, '#product-film video');
    await page.waitForFunction(() => !document.querySelector('#product-film video').paused);
    await page.locator('#product-film video').evaluate((video) => video.pause());
    await center(page, '#hero');
    await center(page, '#product-film video');
    assert.equal(await page.locator('#product-film video').evaluate((video) => video.paused), true);

    await center(page, '#demo');
    await page.locator('#sample-mail').waitFor({ state: 'visible', timeout: 4000 });
    await page.locator('#v7-second').waitFor({ state: 'visible', timeout: 5500 });
    await page.locator('#sample-mail [data-copy]').click();
    assert.equal(await page.locator('#demo-status').textContent(), 'Verification code copied.');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '482913');
    await page.locator('#v7-extend').click();
    assert.match(await page.locator('#demo-status').textContent(), /5 minutes/);
    await page.screenshot({ path: join(artifacts, 'demo-two-messages.png') });
    await page.locator('#load').click();
    assert.equal(await page.locator('#sample-mail').isVisible(), false);

    for (const index of [0, 1, 2, 1, 0]) {
      await page.locator('#steps').evaluate((section, step) => {
        const top = section.getBoundingClientRect().top + scrollY;
        const range = section.offsetHeight - section.querySelector('.how-pin').offsetHeight;
        window.scrollTo({ top: top + range * ((step + 0.35) / 3), behavior: 'instant' });
      }, index);
      await page.waitForFunction((step) => document.querySelectorAll('.how-card .st')[step].classList.contains('on'), index);
    }
    await page.screenshot({ path: join(artifacts, 'steps-reversed.png') });

    await page.locator('#audience button').nth(1).click();
    assert.equal(await page.locator('#audience-example').textContent(), 'Signup flow test');
    const front = await page.locator('.deck .vc.p0').textContent();
    await page.locator('#next-card').click();
    assert.notEqual(await page.locator('.deck .vc.p0').textContent(), front);
    await page.locator('.faq-q summary').nth(1).click();
    await page.waitForFunction(() => {
      const open = document.querySelector('.faq-q details[open] p');
      return open && document.querySelector('#answer').textContent === open.textContent;
    }, undefined, { timeout: 3000 });
    assert.equal(await page.locator('a[data-launch]').first().getAttribute('href'),
      'https://temply-email.magicalpesto4.chatgpt.site/');
    const intercepted = await page.locator('a[data-launch]').first().evaluate((link) => {
      let modifierIntercepted;
      window.addEventListener('click', (event) => {
        modifierIntercepted = event.defaultPrevented;
        event.preventDefault();
      }, { once: true });
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, button: 0 }));
      const normalAcceptedDefault = link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      return { modifierIntercepted, normalAcceptedDefault, wipe: Boolean(document.querySelector('.launch-wipe')) };
    });
    assert.deepEqual(intercepted, { modifierIntercepted: false, normalAcceptedDefault: false, wipe: true });
    assert.deepEqual(apiCalls, []);
    assert.deepEqual(errors, []);

    await page.evaluate(() => {
      history.pushState({}, '', '/inbox');
      dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    });
    await page.locator('#temply-v7').waitFor({ state: 'detached', timeout: 5000 });
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('enhanced')), false);
    await page.goBack();
    await page.locator('#temply-v7[data-v7-ready="true"]').waitFor({ state: 'attached', timeout: 10000 });
    assert.equal(await page.locator('.menu-mobile').count(), 1);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function reduced(browser, origin) {
  const { context, page, errors, apiCalls } = await boot(browser, origin, {
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  try {
    await page.locator('.menu-mobile').click();
    assert.equal(await page.locator('.menu-mobile').getAttribute('aria-expanded'), 'true');
    await page.locator('.menu-mobile').click();
    assert.equal(await page.locator('.menu-mobile').getAttribute('aria-expanded'), 'false');
    await center(page, '#product-film video');
    assert.equal(await page.locator('#product-film video').evaluate((video) => video.paused), true);
    await center(page, '#demo');
    await page.waitForTimeout(1900);
    assert.equal(await page.locator('#sample-mail').isVisible(), false);
    await page.locator('#load').click();
    assert.equal(await page.locator('#sample-mail').isVisible(), true);
    await page.screenshot({ path: join(artifacts, 'mobile-reduced-demo.png') });
    await page.locator('.how-nav button').nth(2).click();
    assert.equal(await page.locator('.how-card .st').nth(2).getAttribute('aria-hidden'), 'false');
    assert.deepEqual(apiCalls, []);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const server = await startV7Preview();
let browser;
try {
  await mkdir(artifacts, { recursive: true });
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  await desktop(browser, server.origin);
  console.log('V7 desktop motion, demo, video, controls and route cleanup verified');
  await reduced(browser, server.origin);
  console.log('V7 mobile interaction and reduced-motion state verified');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
