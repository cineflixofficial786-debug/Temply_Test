/* Generated from temply.tokens.json. Landing and app tokens intentionally separate. */
export const templyTokens = {
  "version": "7.0.0",
  "authority": {
    "landing": "Approved V7 HTML and CSS cascade; normalized tokens are a convenience, not a substitute for exact selectors.",
    "app": "Earlier app design kit and proposed cross-platform mapping; not separately approved as final mobile screens."
  },
  "landing": {
    "color": {
      "background": "#F6F5F1",
      "ink": "#1C1A3B",
      "primary": "#5B4BFF",
      "muted": "#5A5770",
      "lavenderSurface": "#E9E3FA",
      "deep": "#0F0E22",
      "band": "#1C1A3B",
      "paleIndigo": "#CFC6FF",
      "pink": "#FFBCF2",
      "lavender": "#F0D7FF",
      "sun": "#FFA946",
      "white": "#FFFFFF",
      "paper": "#FFFDF9",
      "line": "#D9D6CC",
      "primaryBorder": "#241C81",
      "success": "#1E7A4C"
    },
    "sourceRootVariables": {
      "--bg": "#F6F5F1",
      "--sand": "#E9E3FA",
      "--ink": "#1C1A3B",
      "--sub": "#5A5770",
      "--cta": "#5B4BFF",
      "--coral": "#5B4BFF",
      "--mint": "#CFC6FF",
      "--deep": "#0F0E22",
      "--band": "#1C1A3B",
      "--pink": "#FFBCF2",
      "--lav": "#F0D7FF",
      "--sun": "#FFA946"
    },
    "font": {
      "heading": "Georgia, \"Times New Roman\", serif",
      "body": "system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif",
      "code": "monospace"
    },
    "layout": {
      "wrapMaxPx": 1200,
      "wrapGutterPx": 16,
      "navTopPx": 12,
      "filmMaxContentPx": 1100,
      "filmRadiusPx": 48,
      "phoneWidthPx": 322,
      "phoneHeightPx": 655,
      "mobileStepsHeight": "300svh",
      "mobilePinHeight": "100svh"
    },
    "breakpoint": {
      "smallMobileMax": 560,
      "compactFlowMax": 600,
      "tabletMax": 900,
      "desktopMin": 901,
      "wideAdjustmentMax": 1100,
      "shortHeightMax": 650
    },
    "type": {
      "heroDesktop": "clamp(52px,8.2vw,112px)",
      "heroSmall": "clamp(46px,12vw,62px)",
      "sectionHeadingBase": "clamp(46px,6.5vw,92px)",
      "cardHeadingBase": "clamp(30px,3.4vw,46px)"
    },
    "radius": {
      "button": 12,
      "smallButton": 10,
      "nav": 14,
      "film": 22,
      "phoneOuter": 54,
      "phoneInner": 44,
      "section": 48
    },
    "motion": {
      "headingRevealMs": 800,
      "wordStaggerMs": 45,
      "phoneEntranceMs": 1100,
      "launchMs": 600,
      "phoneLoopMs": 10800,
      "phoneEventsMs": [
        900,
        2800,
        5200,
        7600
      ],
      "videoVisibilityThreshold": 0.45,
      "demoInitialDelayMs": 1700,
      "demoSecondDelayMs": 2400,
      "demoLifetimeSeconds": 1800,
      "demoExtendSeconds": 300,
      "stepRevealMs": 450,
      "stepEasing": "cubic-bezier(.2,.8,.2,1)",
      "cardTransitionMs": 650,
      "scenarioEntranceMs": 650,
      "scenarioStaggerMs": 80,
      "nextSampleMs": 520,
      "reducedMotion": "manual navigation and static content; no autoplay for film"
    }
  },
  "app": {
    "color": {
      "primary": "#5B4BFF",
      "primaryHover": "#4939E8",
      "ink": "#1C1A3B",
      "background": "#F6F5F1",
      "surface": "#FFFFFF",
      "neutral": "#E3E0D6",
      "muted": "#5A5770",
      "line": "#D9D6CC",
      "control": "#5A5770",
      "success": "#1E7A4C",
      "warning": "#8A5A00",
      "error": "#B42318",
      "info": "#1E5BB8",
      "link": "#5B4BFF"
    },
    "dark": {
      "background": "#0F0E22",
      "surface": "#1C1A3B",
      "neutral": "#2A2753",
      "ink": "#F6F5F1",
      "muted": "#A7A3C2",
      "line": "#2F2C56",
      "control": "#6F6A96",
      "link": "#8B82FF",
      "success": "#5FD39A",
      "warning": "#F5C451",
      "error": "#FF8A80",
      "info": "#8FB4FF"
    },
    "font": {
      "heading": "Plus Jakarta Sans",
      "body": "Inter",
      "code": "JetBrains Mono"
    },
    "spacing": [
      4,
      8,
      12,
      16,
      24,
      32,
      48
    ],
    "radius": 12,
    "minimumTouchTarget": 44
  }
} as const;
export const landing = templyTokens.landing;
export const app = templyTokens.app;
