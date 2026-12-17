import { useEffect, useRef } from 'react';
import { landingDescription, landingMarkup, landingTitle } from './generated/reference';
import { loadLibraries, mountBehavior } from './runtime.web';

const landingScroll = `
html:has(#temply-v7), body:has(#temply-v7), #root:has(#temply-v7) {
  height: auto;
}
body:has(#temply-v7) {
  overflow-x: hidden;
  overflow-y: auto;
}
#root:has(#temply-v7), #temply-v7 {
  display: contents;
}
`;

const sourceCta = 'https://temply-email.magicalpesto4.chatgpt.site/';
const launchOverride = process.env.EXPO_PUBLIC_TEMPLY_CTA_URL?.trim() || '/inbox';

function getLandingMarkup() {
  const withLegalLinks = landingMarkup.replace(
    '<div class="legal">Temporary Email. Made Simple.</div></footer>',
    '<div class="legal">Temporary Email. Made Simple.</div><div class="temply-legal-links"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a></div></footer>',
  );
  if (!launchOverride) return withLegalLinks;
  const origin = 'https://temply.invalid/';
  const url = new URL(launchOverride, origin);
  const internal = launchOverride.startsWith('/') && url.origin === new URL(origin).origin;
  if (!internal && (!launchOverride.startsWith('https://') || url.protocol !== 'https:' || url.username || url.password)) {
    throw new Error('Invalid EXPO_PUBLIC_TEMPLY_CTA_URL');
  }
  const href = internal ? url.pathname + url.search + url.hash : url.href;
  const attribute = href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  return withLegalLinks.replaceAll(sourceCta, attribute);
}
const markup = getLandingMarkup();

export default function Landing() {
  const landing = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = landing.current;
    if (!root) return;
    let active = true;
    let dispose: (() => void) | undefined;
    void loadLibraries().then((libraries) => {
      if (active) dispose = mountBehavior(root, libraries);
    }).catch((error: unknown) => {
      if (active) console.error('V7 behavior could not initialize', error);
    });
    return () => { active = false; dispose?.(); };
  }, []);

  return (
    <>
      <title>{landingTitle}</title>
      <meta name="description" content={landingDescription} />
      <link rel="preload" as="script" href="/v7/libraries.js" />
      <style>{landingScroll}</style>
      <div id="temply-v7" ref={landing} dangerouslySetInnerHTML={{ __html: markup }} />
    </>
  );
}
