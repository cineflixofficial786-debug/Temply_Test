import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const kit = new URL('../design/Temply-Design-Kit-V7/', import.meta.url);
const original = await readFile(new URL('reference/Temply-Landing-V7.html', kit));
const approvedHash = '13d291760872f84f9c38b3f45e4046cfa444dd09609d33646a9dc6ca7a3e592b';
if (createHash('sha256').update(original).digest('hex') !== approvedHash) {
  throw new Error('The approved V7 reference no longer matches its recorded SHA-256');
}

const html = original.toString('utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1];
const body = html.match(/<body>([\s\S]*?)<\/body>/i)?.[1];
const title = head?.match(/<title>([^<]+)<\/title>/i)?.[1];
if (!head || !body || !title) throw new Error('Missing source document regions');

const script = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const bodies = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(([, contents]) => contents);
const style = /<style\b[^>]*>[\s\S]*?<\/style>/gi;
const headStyles = [...head.matchAll(style)].map(([block]) => block);
if (headStyles.length !== 3 || bodies.length !== 10) {
  throw new Error('Unexpected V7 style or script structure');
}
let markup = headStyles.join('\n') + '\n' + body.replace(script, '');
const landingCopy = [
  ["Explore Temply’s interactive inbox prototype.", "Temply receives real messages in a private, short-lived inbox."],
  ['Interactive prototype · Simulated mail', 'Live service · Receive-only email'],
  ['32-second product walkthrough · simulated email data', '32-second product walkthrough · sample inbox'],
  ['Temply currently uses sample addresses and simulated messages.', 'Yes. Temply receives messages sent to an active temporary address. It is receive-only; sending or replying is not supported.'],
  ['How long is the demo timer?', 'How long does an inbox last?'],
  ['It starts at 30 minutes. You can extend it while active.', 'Inboxes start at 60 minutes by default. Extend in 10-minute steps up to 24 hours.'],
  ['How do I open the prototype?', 'How do I create an inbox?'],
  ['Choose Open Temply and sign in with the ChatGPT account that has access.', 'Select Open Temply to create a guest inbox. No account is needed.'],
  ['The intended core service is guest-friendly. This hosted prototype may require access to the ChatGPT site.', 'No. Create a guest inbox without an account. Access ends with the inbox or guest-session lifetime.'],
  ['Receiving messages is the planned initial scope. Outbound email is not included.', 'Temply is receive-only. Sending or replying from a Temply address is not supported.'],
  ['Recovery and retention policies are not finalized; save anything important before expiry.', 'An expired inbox cannot be reopened. Save anything important before it expires.'],
];
for (const [before, after] of landingCopy) {
  if (!markup.includes(before)) throw new Error('Missing expected V7 copy before replacement: ' + before);
  markup = markup.replaceAll(before, after);
}
if (/interactive inbox prototype|Interactive prototype|currently uses sample addresses and simulated messages|hosted prototype/i.test(markup)) {
  throw new Error('Prototype-era service copy remains in the prepared V7 landing');
}
const landingDescription = 'Create a temporary email address and receive real messages in a short-lived, receive-only inbox. No account required.';

const publicAssets = new URL('../apps/web/public/v7/', import.meta.url);
const generated = new URL('../apps/web/src/landing/generated/', import.meta.url);
await Promise.all([mkdir(publicAssets, { recursive: true }), mkdir(generated, { recursive: true })]);

for (const [attribute, type, filename] of [
  ['poster', 'image/png', 'Temply-Demo-Preview.png'],
  ['src', 'video/mp4', 'Temply-Product-Demo.mp4'],
]) {
  const pattern = new RegExp(attribute + '="data:' + type + ';base64,([A-Za-z0-9+/=]+)"');
  const match = markup.match(pattern);
  const bytes = await readFile(new URL('assets/' + filename, kit));
  if (!match || !Buffer.from(match[1], 'base64').equals(bytes)) {
    throw new Error('Embedded V7 media does not match ' + filename);
  }
  await writeFile(new URL(filename, publicAssets), bytes);
  markup = markup.replace(pattern, attribute + '="/v7/' + filename + '"');
}

const brand = await readFile(new URL('assets/Temply-Logo-Reversed.svg', kit));
if (createHash('sha256').update(brand).digest('hex') !== '8c68bc0d61a21b247ba367d4791ea2cd8cb8efd9dd9dc3e2f815ba9b074cf789') {
  throw new Error('Unexpected Temply wordmark bytes');
}
await writeFile(new URL('Temply-Logo-Reversed.svg', publicAssets), brand);

await writeFile(new URL('reference.ts', generated),
  '// Generated from the approved V7 HTML by scripts/prepare-v7.mjs.\n' +
  'export const landingTitle = ' + JSON.stringify(title) + ';\n' +
  'export const landingDescription = ' + JSON.stringify(landingDescription) + ';\n' +
  'export const landingMarkup = ' + JSON.stringify(markup) + ';\n');

const [lucide, gsap, scrollTrigger, splitText, lenis, ...behaviors] = bodies;
await writeFile(new URL('libraries.js', publicAssets), [lucide, gsap, scrollTrigger, splitText, lenis].join('\n;\n'));

const phone = 2;
const phoneBefore = behaviors[phone];
behaviors[phone] = phoneBefore
  .replace('if(visible && !cycleActive) playSequence();', 'if(visible && !reduced && !cycleActive) playSequence();')
  .replace('else { visible = true; playSequence(); }', 'else { visible = true; if(!reduced) playSequence(); }');
if (behaviors[phone] === phoneBefore) throw new Error('Missing the V7 phone motion entry points');

const owned = ['document', 'window', 'matchMedia', 'addEventListener', 'setTimeout', 'clearTimeout',
  'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'IntersectionObserver',
  'MutationObserver', 'gsap', 'ScrollTrigger', 'SplitText', 'Lenis', 'lucide'];
await writeFile(new URL('behavior.js', generated),
  'export function runApprovedBehavior(owned) {\nconst { ' + owned.join(', ') + ' } = owned;\n' +
  behaviors.join('\n;\n') + '\n}\n');
await writeFile(new URL('behavior.d.ts', generated), 'export function runApprovedBehavior(owned: object): void;\n');
