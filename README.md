# PricePulse

Mobile-first **Material 3 Expressive** e-commerce price tracker & Android APK.

- **Live Web App:** https://price-tracker-chi-two.vercel.app
- **Android APK:** https://price-tracker-chi-two.vercel.app/PricePulse.apk

## Features
- **In-App Browser Price Picker (`PricePickerActivity`):** Automatic & Manual price detection plus live title & image extraction on Amazon, Flipkart, and any store.
- **Material 3 Expressive UI:** Tonal surfaces, adaptive Material You colors, edge-to-edge transparent gesture pill, draggable bottom navigation bar with the shared Pulse frosted-glass look (live 24px blur, light tint, hairline rim — same as PulseBrowser), and **List / Grid / Compact** card views.
- **Analytics & Watch Log:** `1D / 1W / 1M / 1Y` price history chart, `Lowest / Highest / Checks` insights, deal notes, and grouped Watch Log timeline.
- **Notification Rules & Background Sync:** `Price Drop`, `Price Increase`, and `Significant Change (>5%)` rules with native Android `JobScheduler` background checks and `View / Ignore / Mute` actions.
- **1-Click Release:** Run `./release.sh "Release notes"` (or double-click `Deploy PricePulse.command`) to bump versions, build `PricePulse.apk`, and deploy to Vercel.
