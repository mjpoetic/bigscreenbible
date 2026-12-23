# Big Screen Bible — Promo Brand System

Ground-truth brand specification extracted from `assets/bible-app.css`, `assets/liquid-glass.css`, `assets/theme-catalog.js`, `ABOUT.md`, and `store-assets/`.

## Identity
- **App Name:** Big Screen Bible
- **Domain:** `bigscreenbible.com`
- **Taglines:** `Read. Study. Share.` · `Scripture, Without the Distractions`
- **Live Platforms:** Web (`bigscreenbible.com`), Apple App Store (`id6823966917`), Google Play (`com.bigscreenbible.app`) — Free, zero ads.

## Color Tokens
- **Aurora (Hero Dark / Default Big Screen):**
  - Base gradient: `linear-gradient(140deg, #071724 0%, #102433 48%, #261336 100%)`
  - Radial glows: Teal `rgba(68, 215, 187, 0.28)` (top-left), Violet `rgba(171, 110, 255, 0.30)` (top-right)
  - Primary Ink: `#f4f7ff`
  - Muted Ink: `#bac7dd`
  - Accent Mint: `#b9fff0` / `#78d9d1`
- **Brand Gold:** `#d8a144` (dark surfaces) / `#ad7414` (light surfaces), soft warm glow `#f5d28b`
- **Sapphire (Default Light Reader):** `#f8fbff` → `#dbeafe` → `#c7d8ee`, ink `#07111f`, accent `#1f5f9c`
- **Liquid Glass Control Finish:** `rgba(24, 34, 45, 0.64)` with `backdrop-filter: blur(20px) saturate(145%)` and `1px solid rgba(255, 255, 255, 0.28)` border.

## Typography
- **Brand Wordmark:** `Cinzel` 900 (`assets/fonts/cinzel-900-latin.woff2`)
- **Scripture:** `Literata` 400/600/700 (`assets/fonts/literata-*.ttf`)
- **UI & Headlines:** `Inter` 400/500/600/700 (`assets/fonts/inter-*.ttf`)

## 9:16 Safe Zones (`1080×1920`, TikTok + Instagram Reels Intersection)
- **Top:** `y >= 260px`
- **Bottom:** `y <= 1480px`
- **Left:** `x >= 70px`
- **Right:** `x <= 920px`
- **Golden Safe Box:** `850px × 1220px` (`x: 70–920`, `y: 260–1480`)

## Do-Not-Claim Guardrails
- Do **not** claim built-in Chromecast/AirPlay Cast button, Smart TV app, or phone-to-TV remote control (Big Screen displays full-screen on the connected device/browser).
- Do **not** claim offline access for licensed online translations (only BSB, KJV, WEB, ASV, BBE, YLT are bundled offline).
- Do **not** claim Read Aloud for all translations or non-beta Audio Bible.
- Prefer **BSB** / **KJV** / **WEB** in ad recordings for clean Scripture licensing.
