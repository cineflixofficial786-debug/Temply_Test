type Cleanup = () => void;
type GsapContext = { add(callback: () => void): unknown; revert(): void };
type GsapTicker = { add(callback: unknown): unknown; remove(callback: unknown): void; lagSmoothing(a: number, b?: number): void };
type VendorLibraries = {
  gsap: { context(callback: () => void, scope: HTMLElement): GsapContext; ticker: GsapTicker };
  ScrollTrigger: { enable?: () => void; disable?: () => void };
  SplitText: { create(...args: unknown[]): { revert(): void } };
  Lenis: new (...args: unknown[]) => { destroy(): void };
  lucide: object;
};

import { runApprovedBehavior } from './generated/behavior.js';

let pendingLibraries: Promise<VendorLibraries> | undefined;
const libraryPath = '/v7/libraries.js';

export function loadLibraries() {
  if (pendingLibraries) return pendingLibraries;
  pendingLibraries = new Promise<VendorLibraries>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = libraryPath;
    script.async = true;
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load V7 animation libraries'));
    };
    script.onload = () => {
      const libraries = window as unknown as VendorLibraries;
      if (!libraries.gsap || !libraries.ScrollTrigger || !libraries.SplitText || !libraries.Lenis || !libraries.lucide) {
        script.remove();
        reject(new Error('Missing V7 animation library exports'));
        return;
      }
      resolve(libraries);
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    pendingLibraries = undefined;
    throw error;
  });
  return pendingLibraries;
}

function facade<T extends object>(source: T, overrides: Record<PropertyKey, unknown>) {
  return new Proxy({} as T, {
    has(_target, key) { return Object.hasOwn(overrides, key) || Reflect.has(source, key); },
    get(_target, key) {
      if (Object.hasOwn(overrides, key)) return overrides[key];
      const value: unknown = Reflect.get(source, key, source);
      return typeof value === 'function' ? value.bind(source) : value;
    },
  });
}

export function mountBehavior(root: HTMLElement, libraries: VendorLibraries): Cleanup {
  const signal = new AbortController();
  const timeouts = new Set<number>();
  const intervals = new Set<number>();
  const frames = new Set<number>();
  const cleanupTasks: Cleanup[] = [];
  const originals = root.innerHTML;
  const html = document.documentElement;
  const ownedClasses = new Map(['motion', 'enhanced'].map((name) => [name, html.classList.contains(name)]));
  const { gsap, ScrollTrigger, Lenis, SplitText, lucide } = libraries;
  const context = gsap.context(() => undefined, root);

  function scopedListener(target: EventTarget) {
    return (type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean) => {
      const configuration = typeof options === 'boolean' ? { capture: options } : options;
      target.addEventListener(type, listener, { ...configuration, signal: signal.signal });
    };
  }

  function scheduleTimeout(callback: () => void, delay?: number) {
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      if (!signal.signal.aborted) callback();
    }, delay);
    timeouts.add(id);
    return id;
  }

  function scheduleInterval(callback: () => void, delay?: number) {
    const id = window.setInterval(callback, delay);
    intervals.add(id);
    return id;
  }

  function frame(callback: FrameRequestCallback) {
    const id = window.requestAnimationFrame((time) => {
      frames.delete(id);
      if (!signal.signal.aborted) callback(time);
    });
    frames.add(id);
    return id;
  }

  const scheduler = {
    setTimeout: scheduleTimeout,
    clearTimeout: (id: number) => { timeouts.delete(id); window.clearTimeout(id); },
    setInterval: scheduleInterval,
    clearInterval: (id: number) => { intervals.delete(id); window.clearInterval(id); },
    requestAnimationFrame: frame,
    cancelAnimationFrame: (id: number) => { frames.delete(id); window.cancelAnimationFrame(id); },
    addEventListener: scopedListener(window),
    matchMedia: (query: string) => {
      const list = window.matchMedia(query);
      return facade(list, { addEventListener: scopedListener(list) });
    },
  };

  class TrackedIntersection extends IntersectionObserver {
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      super((entries, observer) => {
        if (!signal.signal.aborted) callback(entries, observer);
      }, options);
      cleanupTasks.push(() => this.disconnect());
    }
  }

  class TrackedMutation extends MutationObserver {
    constructor(callback: MutationCallback) {
      super((records, observer) => {
        if (!signal.signal.aborted) callback(records, observer);
      });
      cleanupTasks.push(() => this.disconnect());
    }
  }

  const scopedDocument = facade(document, {
    querySelector: root.querySelector.bind(root),
    querySelectorAll: root.querySelectorAll.bind(root),
    addEventListener: scopedListener(document),
    body: facade(document.body, { append: root.append.bind(root) }),
  });

  const animationMethods: Record<string, (...args: unknown[]) => void> = {};
  for (const method of ['from', 'fromTo', 'to', 'set']) {
    animationMethods[method] = (...args) => {
      context.add(() => { Reflect.apply(Reflect.get(gsap, method), gsap, args); });
    };
  }
  const scopedGsap = facade(gsap, {
    ...animationMethods,
    ticker: facade(gsap.ticker, {
      add: (callback: unknown) => {
        gsap.ticker.add(callback);
        cleanupTasks.push(() => gsap.ticker.remove(callback));
      },
      lagSmoothing: (limit: number) => {
        gsap.ticker.lagSmoothing(limit);
        cleanupTasks.push(() => gsap.ticker.lagSmoothing(500, 33));
      },
    }),
  });
  const scopedSplit = facade(SplitText, {
    create: (...args: unknown[]) => {
      const split = SplitText.create(...args);
      cleanupTasks.push(() => split.revert());
      return split;
    },
  });
  const trackedLenis = new Proxy(Lenis, {
    construct(Constructor, args) {
      const lenis = new Constructor(...args);
      cleanupTasks.push(() => lenis.destroy());
      return lenis;
    },
  });

  const owned = {
    ...scheduler, document: scopedDocument,
    gsap: scopedGsap, ScrollTrigger, SplitText: scopedSplit, Lenis: trackedLenis, lucide,
    IntersectionObserver: window.IntersectionObserver ? TrackedIntersection : undefined,
    MutationObserver: TrackedMutation,
  };

  function cleanup() {
    signal.abort();
    timeouts.forEach((id) => window.clearTimeout(id));
    intervals.forEach((id) => window.clearInterval(id));
    frames.forEach((id) => window.cancelAnimationFrame(id));
    context.revert();
    for (const dispose of cleanupTasks.reverse()) dispose();
    ScrollTrigger.disable?.();
    root.querySelector('video')?.pause();
    root.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    for (const [name, existed] of ownedClasses) html.classList.toggle(name, existed);
    delete root.dataset.v7Ready;
    root.innerHTML = originals;
  }

  try {
    ScrollTrigger.enable?.();
    context.add(() => runApprovedBehavior({ ...owned, window: facade(window, owned) }));
    root.dataset.v7Ready = 'true';
  } catch (error) {
    cleanup();
    throw error;
  }
  return cleanup;
}
