import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { createApp } from '../apps/api/src/app.ts';
import { readGuestConfig } from '../apps/api/src/guest/config.ts';
import { readInboxConfig } from '../apps/api/src/inbox/config.ts';
import { connectSmtpTest, listenSmtpTest } from '../services/mail-ingress/test/smtp.integration.ts';
import { workOnce } from '../services/mail-ingress/src/worker.ts';
import { startV7Preview } from './lib/v7-preview.mjs';
import { startLocalWeb } from './serve-web.mjs';

async function startCaddyFixture(binary, runDir, apiOrigin) {
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const origin = 'http://127.0.0.1:' + reservation.address().port;
  await new Promise((done, reject) => reservation.close((error) => error ? reject(error) : done()));
  const config = await readFile(resolve('infrastructure/Caddyfile'), 'utf8');
  const root = resolve('apps/web/dist').replaceAll('\\', '/');
  const filename = join(runDir, 'Caddyfile');
  await writeFile(filename, '{\n\tadmin off\n}\n\n' + config
    .replace('{$TEMPLY_WEB_HOST}', origin)
    .replaceAll('/var/www/temply', JSON.stringify(root))
    .replace('api:3001', new URL(apiOrigin).host));
  const child = spawn(binary, ['run', '--config', filename, '--adapter', 'caddyfile'], {
    env: { ...process.env, XDG_DATA_HOME: runDir, XDG_CONFIG_HOME: runDir },
    stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
  });
  const exit = once(child, 'close');
  exit.catch(() => {});
  let diagnostics = '';
  child.stderr.on('data', (chunk) => { diagnostics = (diagnostics + chunk).slice(-4000); });
  const close = async () => { child.kill(); await exit; };
  try {
    await once(child, 'spawn');
    for (let i = 0; i < 50; i++) {
      if (child.exitCode !== null) break;
      const response = await fetch(origin, { signal: AbortSignal.timeout(500) }).catch(() => undefined);
      if (response?.ok) { await response.body?.cancel(); return { origin, close }; }
      await delay(100);
    }
    throw new Error('Local Caddy did not serve the Expo export: ' + diagnostics);
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}

export async function verifyBrowserInbox(pool, runDir) {
  const playwright = process.env.TEMPLY_PLAYWRIGHT_MODULE;
  const { chromium } = await import(playwright ? pathToFileURL(playwright).href : 'playwright-core');
  const guestConfig = readGuestConfig({ TEMPLY_WEB_ORIGIN: 'http://127.0.0.1:8081' });
  const root = join(runDir, 'private-attachments');
  const app = createApp(() => pool.query('SELECT 1'), { config: guestConfig, pool }, {
    config: readInboxConfig({}), guestConfig, pool, attachmentRoot: root,
  });
  const evidence = resolve('.local/web-delivery');
  await mkdir(evidence, { recursive: true });
  await pool.query("INSERT INTO domains (hostname, is_active) VALUES ('aaa-web.temply.test', true)");
  let preview;
  let browser;
  const axeSource = process.env.TEMPLY_AXE_SOURCE;
  const accessibility = [];

  async function checkAccessibility(page, scenario) {
    if (!axeSource) return;
    if (!(await page.evaluate(() => Boolean(globalThis.axe)))) await page.addScriptTag({ path: axeSource });
    const result = await page.evaluate(async () => {
      const report = await globalThis.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      const summarize = (rules) => rules.map(({ id, impact, nodes }) => ({
        id, impact, targets: nodes.map(({ target }) => target),
      }));
      return { passes: report.passes.length, violations: summarize(report.violations), incomplete: summarize(report.incomplete) };
    });
    accessibility.push({ scenario, ...result });
  }

  try {
    const api = await app.listen({ host: '127.0.0.1', port: 0 });
    const caddy = process.env.TEMPLY_CADDY_BIN;
    preview = caddy
      ? await startCaddyFixture(caddy, runDir, api)
      : await startLocalWeb({ port: 0, apiPort: Number(new URL(api).port) });
    guestConfig.webOrigin = preview.origin;

    const utility = await fetch(preview.origin + '/inbox');
    const html = await utility.text();
    assert.match(html, /Loading inbox/);
    assert.doesNotMatch(html, /aaa-web\.temply\.test|482913/);
    assert.equal((await fetch(preview.origin + '/unknown-page')).status, 404);
    if (caddy) {
      assert.equal(utility.headers.get('x-robots-tag'), 'noindex, nofollow');
      assert.equal(utility.headers.get('cache-control'), 'private, no-store');
      assert.equal((await fetch(preview.origin + '/api/admin/v1/overview')).status, 404);
      const film = await fetch(preview.origin + '/v7/Temply-Product-Demo.mp4', { method: 'HEAD' });
      assert.equal(film.status, 200);
      assert.equal(film.headers.get('content-type'), 'video/mp4');
    }

    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const owner = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    await owner.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: preview.origin });
    const page = await owner.newPage();
    const faults = [];
    page.on('pageerror', (error) => faults.push(error.message));
    const ready = page.waitForResponse((response) => response.url().includes('/api/v1/events?inboxId=') && response.status() === 200);
    await page.goto(preview.origin + '/inbox');
    const eventRequest = await ready;
    const id = new URL(eventRequest.url()).searchParams.get('inboxId');
    assert.ok(id);
    const mailbox = page.getByRole('textbox', { name: 'Temporary email address' });
    const address = await mailbox.inputValue();
    assert.match(address, /^[a-f0-9]{40}@aaa-web\.temply\.test$/);
    const cookies = await owner.cookies();
    assert.ok(cookies.some(({ name, httpOnly }) => name === 'temply_dev_guest' && httpOnly));
    assert.doesNotMatch(await page.evaluate(() => document.cookie), /temply_dev_guest/);

    const changeAddress = page.getByRole('button', { name: 'Change', exact: true });
    await changeAddress.focus();
    await page.keyboard.press('Enter');
    const changeModal = page.getByRole('dialog', { name: 'Change address' });
    await changeModal.waitFor();
    assert.equal(await changeModal.evaluate((dialog) => dialog.contains(document.activeElement)), true);
    await page.keyboard.press('Escape');
    await changeModal.waitFor({ state: 'hidden' });
    assert.equal(await changeAddress.evaluate((button) => document.activeElement === button), true);
    if (axeSource) {
      const scheme = page.getByRole('combobox', { name: 'Appearance' });
      await scheme.selectOption('light');
      await checkAccessibility(page, 'Empty inbox, light');
      await scheme.selectOption('dark');
      await checkAccessibility(page, 'Empty inbox, dark');
      await scheme.selectOption('light');
    }

    const contents = Buffer.from('Actual local download bytes.');
    const mail = [
      'From: Browser Fixture <browser@sender.test>', 'To: other@elsewhere.test',
      'Subject: Temply browser delivery', 'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="browser"',
      '', '--browser', 'Content-Type: text/plain; charset=utf-8',
      '', 'Your verification code is 482 913.',
      '--browser', 'Content-Type: text/plain; name="delivery.txt"',
      'Content-Disposition: attachment; filename="delivery.txt"', 'Content-Transfer-Encoding: base64',
      '', contents.toString('base64'), '--browser--', '',
    ].join('\r\n');

    const listener = await listenSmtpTest(pool, { maxMessageBytes: 1024 * 1024, maxJobs: 100 });
    try {
      const smtp = await connectSmtpTest(listener.port);
      try {
        assert.equal(await smtp.command('MAIL FROM:<browser@sender.test>'), 250);
        assert.equal(await smtp.command('RCPT TO:<' + address + '>'), 250);
        assert.equal(await smtp.command('DATA'), 354);
        assert.equal(await smtp.command(mail + '.'), 250);
      } finally { smtp.close(); }
    } finally { await listener.stop(); }
    assert.equal(await workOnce(pool, root), 'processed');
    const messageButton = page.getByRole('button', { name: 'View Temply browser delivery' });
    await messageButton.waitFor({ timeout: 6500 });
    await page.screenshot({ path: join(evidence, 'live-inbox.png') });
    await checkAccessibility(page, 'Inbox with unread mail, light');

    await page.reload();
    await messageButton.click();
    assert.equal(await mailbox.inputValue(), address);
    await page.getByRole('heading', { name: 'Temply browser delivery' }).waitFor();
    await page.getByRole('button', { name: 'Copy code' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '482913');
    const nextDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'delivery.txt' }).click();
    const attachment = await nextDownload;
    assert.equal(attachment.suggestedFilename(), 'delivery.txt');
    const downloaded = join(evidence, 'delivery.txt');
    await attachment.saveAs(downloaded);
    assert.deepEqual(await readFile(downloaded), contents);
    await page.screenshot({ path: join(evidence, 'authorized-reader.png') });
    await checkAccessibility(page, 'Authorized reader, light');

    const isolated = await browser.newContext();
    const second = await isolated.newPage();
    await second.goto(preview.origin + '/inbox');
    await second.waitForFunction(() => Boolean(document.querySelector('input[aria-label="Temporary email address"]').value));
    const unauthorized = await second.evaluate(async (inboxId) => {
      const response = await fetch('/api/v1/inboxes/' + inboxId + '/messages');
      return response.status;
    }, id);
    assert.equal(unauthorized, 404);
    await isolated.close();

    await page.getByRole('button', { name: 'Delete message' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByText('Waiting for incoming messages').waitFor();
    await page.locator('.tm-actions').getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByText('No active inbox', { exact: true }).waitFor();
    assert.deepEqual(faults, []);
    if (axeSource) {
      const landing = await owner.newPage();
      await landing.emulateMedia({ reducedMotion: 'reduce' });
      await landing.goto(preview.origin);
      await checkAccessibility(landing, 'Expo V7 landing, reduced motion');
      const baseline = await startV7Preview();
      try {
        await landing.goto(baseline.origin + '/reference');
        await checkAccessibility(landing, 'Original V7 landing, reduced motion');
      } finally { await baseline.close(); }
      await writeFile(join(evidence, 'accessibility.json'), JSON.stringify(accessibility, null, 2) + '\n');
      const [expoLanding, originalLanding] = accessibility.slice(-2);
      assert.deepEqual(expoLanding.violations, originalLanding.violations);
      for (const utilityView of accessibility.slice(0, -2)) {
        assert.deepEqual(utilityView.violations, [], utilityView.scenario);
      }
    }
    console.log(`Expo web through ${caddy ? 'Caddy' : 'local preview'}, cookies and SSE received real SMTP, read, copied OTP, downloaded, isolated and deleted`);
  } finally {
    try { await browser?.close(); }
    finally { try { await preview?.close(); } finally { await app.close(); } }
  }
}
