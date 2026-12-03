# Outscout — Brand kit

Discover · Plan · Go Together

The icon and lowercase wordmark are hand-reconstructed vector outlines based on the supplied reference board, not the original master artwork. The source is low resolution, so contours and lettering are close approximations. The original four palette labels are retained; ivory is an additional background tone approximated from the reference. SVG files contain paths and require no external fonts. The tagline uses outlined Lato lettering as an approximation.

## Assets
- `logos/`: stacked, horizontal, wordmark-only, symbol-only and tagline lockups. Dark, ivory and (most lockups) pure white options; outline symbol. Transparent SVG and PNG.
- `web/`: ICO, SVG and PNG favicons, Apple touch icon, PWA icons and manifest. `favicon-auto.svg` switches with system color scheme.
- `mobile/`: opaque 1024px iOS/Expo icons, Android adaptive foreground/background and monochrome icon, splash marks, Play Store icon, example Expo configuration.
- `social/`: 1200×630 Open Graph images, light/dark, and 1080px avatar.
- `brand/`: CSS and JSON palette, visual preview.

## Web (Next.js or other web frameworks)
Copy contents of `web/` into your public directory. Copy the required logos and OG images there as well. For Next.js App Router, you can instead place `favicon.ico` in `app/` and configure other paths in metadata. Avoid duplicate icon metadata from old assets.

```ts
export const metadata = {
  title: 'Outscout',
  manifest: '/site.webmanifest',
  icons: {
    icon: [{ url: '/favicon-auto.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }],
    apple: '/apple-touch-icon.png',
  },
  openGraph: { images: ['/og-image-light.png'] },
};
```
Set `metadataBase` to your actual production origin for absolute Open Graph URLs. Configure service worker separately if required. For Capacitor, use the mobile square icon as the input to your native asset generation workflow.

## Expo / React Native
Copy mobile PNGs into `assets/brand/`. Merge `mobile/expo-config.example.json` into your existing configuration (do not overwrite existing plugins, app identifiers or other settings). Install/configure `expo-splash-screen` if necessary, then rebuild your native app to see updated icons and splash. Adaptive and maskable marks are inset to allow system cropping. Preview on devices before release.

## Usage
Use horizontal logos in headers, stacked logos in hero and brand placements, symbol-only for tiny placements. Use dark marks on light backgrounds and ivory/white marks on dark backgrounds. Keep at least one quarter of the mark width as clear space where possible. Do not stretch, rotate or add shadows to the master mark. Suggested minimum widths: 16px symbol, 120px horizontal lockup. The brand palette is aesthetic; check text contrast for each UI combination. No trademark clearance has been performed.
