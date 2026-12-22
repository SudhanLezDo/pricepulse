# Price Plus (PricePulse) — Project Context & Changelog

## Overview
- **Current Version:** `v1.0.56` (build `57`)
- **Live Web / OTA URL:** `https://price-tracker-chi-two.vercel.app`
- **Purpose:** Personal price tracker web app + signed Android WebView APK (`android-app/PricePulse.apk`).

## Key Files
- `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.json`, `version.json` — Root web app assets (synced into `android-app/` and `vercel-deploy/` by `./release.sh`).
- `api/` — Vercel serverless API endpoints.
- `android-app/` — Android WebView wrapper (`build-apk.sh`, `AndroidManifest.xml`, `PricePulse.apk`).
- `release.sh` — Bumps `version.json`, syncs `app.js` / `AndroidManifest.xml` / `sw.js`, builds `PricePulse.apk`, syncs `vercel-deploy/`, and deploys to Vercel (`vercel --prod --yes`).

## Build & Deploy
- Signing: `android-app/pricepulse-signing.p12` (chmod 600, git-ignored via `*.p12`) + macOS Keychain item "PricePulse signing key"; `android-app/build-apk.sh` reads it with `security find-generic-password` (or `KS_PASS`) and passes it via the environment; the build fails instead of generating a new key. Backup: `~/Documents/Pulse Apps Signing Key Backup/` (certificate SHA-256 0bb9e653…91f4, unchanged).
- Build & Deploy: `./release.sh "<release notes>"`

## Rules & Constraints
- Material 3 Expressive floating pill bottom navigation bar with the shared Pulse frosted-bar look (52%/58% surface tint, 24px blur ×1.7 saturation, hairline rim, no shadow) (`bottom-nav`, `56px × 32px` `--primary-container` `.nav-pill` indicator).
- Supports Dark, Light, and Pure AMOLED themes.

## Recent Changes
- **v1.0.56 (build 57):** Accent colour, same `Accent` block (`app.js`, after `Motion`) and accent CSS block (end of `styles.css`) as SoundPulse: keep identical. Port of CricPulse's Accent.kt (Oklab tones). Settings › Preferences: `Dynamic colour` row (only when Android sent wallpaper colours) + `Accent colour` row (name + dot) → sheet with Iris (own look, = no override), 10 colours, Mono, your own colour (hue), Vibrancy; picking turns Dynamic off; localStorage `pulse_accent_v1`. `meta theme-color` follows `--bg-app` (`onChange`); Android back closes the sheet (`handleAndroidBack`). `Accent.init` is safe to call again (`initSettings` runs several times).
- **v1.0.55 (build 56):** Material 3 Expressive motion. `Motion` (top of `app.js`) and the motion block (end of `styles.css`) are the same in PricePulse and SoundPulse: keep them identical. Real `MotionScheme.expressive()` springs as `linear()` curves (`--spring-*`, cubic-bezier fallback for old WebViews): `exits` (elements hidden with `.hidden` play out as `.leaving`), `arrive` (page parts come in once), `list` (kept rows glide, new pop in, removed shrink), `roll` (only changed digits), `slide`, `bump`, `melt` (theme cross-fade), `.is-busy` (shape-changing loading sign). Corners that morph use real half-heights, not 9999px. All off with Android's Remove animations. Here also: the price line draws itself, unchanged lists are no longer rebuilt (`shownCards`).
- **v1.0.54 (build 55):** In-app header logo (`.brand-logo` in `index.html` + `styles.css`) now uses the new premium price-tag logo instead of the old trend-arrow.
- **v1.0.53 (build 54):** Premium logo (charcoal tile, emerald→cyan→violet glowing price tag + pulse line; `res/drawable/ic_launcher_*.xml`, monochrome layer, `ic_stat_notify` notification icon, `icon.svg`). Background alerts fixed: `PriceFetcher.java` shares the foreground fetch (browser headers + `/api/price` fallback) with `PriceCheckJobService` (hourly job, all store links, target price, 3h retry on failure, rescheduled on launch). Job results go to prefs `watchlist_json` + `bg_alerts_json`; `app.js` `mergeBackgroundUpdates()` pulls them in on open/resume (no duplicate notification). One-time battery-optimisation prompt (`requestBackgroundAccess`).
- **v1.0.52 (build 53):** Floating pill bottom nav uses the PulseBrowser frosted-bar recipe: `color-mix(--surface-high 52% dark / 58% light, transparent)`, `backdrop-filter: blur(24px) saturate(170%)`, 0.7px hairline rim (`--frost-rim`), no drop shadow (`styles.css`, end of file). The `+` FAB keeps its primary-container colour.
- **v1.0.51 (build 52):** Restored Material 3 Expressive floating pill navigation bar.
- **v1.0.50 (build 51):** Tested liquid-glass nav bar (reverted in v1.0.51).
