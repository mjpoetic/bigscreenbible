export const VIDEO = {
  width: 1080,
  height: 1920,
  fps: 30,
  durationInFrames: 450, // 15.0s exact
} as const;

// Intersection of TikTok and Instagram Reels UI safe zones on 1080x1920.
// Every headline, caption, badge, and CTA stays inside this box.
export const SAFE_ZONE = {
  top: 260,
  bottom: 440,
  left: 70,
  right: 160,
  get width() {
    return VIDEO.width - this.left - this.right; // 850px
  },
  get height() {
    return VIDEO.height - this.top - this.bottom; // 1220px
  },
  get maxY() {
    return VIDEO.height - this.bottom; // 1480px
  },
  get maxX() {
    return VIDEO.width - this.right; // 920px
  },
} as const;

export const COLORS = {
  // Default Big Screen / Dark Aurora palette from assets/bible-app.css
  auroraDeep: "#071724",
  auroraMid: "#102433",
  auroraChrome: "#111d37",
  auroraViolet: "#261336",
  auroraTealGlow: "rgba(68, 215, 187, 0.30)",
  auroraVioletGlow: "rgba(171, 110, 255, 0.32)",
  auroraBlueGlow: "rgba(65, 116, 224, 0.22)",
  auroraMint: "#b9fff0",
  auroraTeal: "#78d9d1",

  // Sunset presentation palette from assets/theme-catalog.js
  sunsetDeep: "#241326",
  sunsetGlow: "rgba(241, 132, 91, 0.28)",

  // Sapphire light palette from assets/bible-app.css
  sapphireLight: "#dbeafe",
  sapphirePaper: "#fbfdff",
  sapphireInk: "#07111f",
  sapphireAccent: "#1f5f9c",

  // Core text & brand gold tokens
  inkLight: "#f4f7ff",
  inkIvory: "#f3efe6",
  mutedLight: "#bac7dd",
  gold: "#d8a144",
  goldBright: "#f4c974",
  goldDeep: "#ad7414",
  goldGlow: "rgba(216, 161, 68, 0.42)",
  redLetter: "#ff858b",

  // Liquid Glass control surface tokens from assets/liquid-glass.css
  glassFill: "rgba(20, 31, 46, 0.68)",
  glassEdge: "rgba(255, 255, 255, 0.30)",
  glassHighlight: "rgba(255, 255, 255, 0.45)",
} as const;

export const FONTS = {
  brand: '"Cinzel", Georgia, serif',
  scripture: '"Literata", Georgia, serif',
  ui: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
} as const;

// 15.0s = 450 frames @ 30fps
export const BEATS = {
  hook: { from: 0, duration: 80 },          // 0.00s – 2.67s
  bigScreen: { from: 80, duration: 96 },    // 2.67s – 5.87s
  parallel: { from: 176, duration: 64 },    // 5.87s – 8.00s
  reader: { from: 240, duration: 48 },      // 8.00s – 9.60s (John 3:16 -> Cross-References sheet)
  themes: { from: 288, duration: 42 },      // 9.60s – 11.00s (Aurora -> Sunset -> Paper)
  payoff: { from: 330, duration: 60 },      // 11.00s – 13.00s
  cta: { from: 390, duration: 60 },         // 13.00s – 15.00s
} as const;
