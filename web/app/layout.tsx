import type { Metadata, Viewport } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import localFont from "next/font/local";
import { Suspense } from "react";
import { APP, THEME } from "@travel-board/shared";
import { Providers } from "./providers";
import { PublicSiteHeader } from "@/components/public-site-header";
import "./globals.css";

const themeTokens = [
  ...Object.entries(THEME.colors).map(([name, color]) => [
    `--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
    color,
  ] as const),
  ...Object.entries(THEME.shadows).map(([name, shadow]) => [
    `--shadow-${name}`,
    shadow,
  ] as const),
];
const themeCss = `:root { --radius: ${THEME.radii.lg}px; ${themeTokens.map(([name, value]) => `${name}: ${value.light};`).join("")} }
  :root.dark { ${themeTokens.map(([name, value]) => `${name}: ${value.dark};`).join("")} }`;

// Terra Nova Travel typography (DESIGN.md): Plus Jakarta Sans, weights 400–800.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Used only for contextual editorial moments (the Date theme and place titles).
// Vendored locally so production builds never depend on a font CDN lookup.
const playfair = localFont({
  variable: "--font-editorial",
  display: "swap",
  fallback: ["Georgia", "serif"],
  src: [
    { path: "./fonts/playfair-display-latin.woff2", weight: "400 900", style: "normal" },
    { path: "./fonts/playfair-display-italic-latin.woff2", weight: "400 900", style: "italic" },
  ],
});

export const metadata: Metadata = {
  title: {
    default: `${APP.name} — Explore`,
    template: `%s — ${APP.name}`,
  },
  description: APP.description,
  applicationName: APP.name,
  authors: [{ name: APP.companyName }],
  manifest: "/brand/web/site.webmanifest",
  icons: { apple: "/brand/web/apple-touch-icon.png" },
  openGraph: { images: ["/brand/social/og-image-light.png"] },
};

/**
 * `viewportFit: cover` lets the Capacitor Android demo and notched phones draw
 * into the safe area; `globals.css` keeps the chrome clear of the cutout.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FAF8F3",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${geistMono.variable} ${playfair.variable} h-full antialiased font-sans`}
    >
      <head><style>{themeCss}</style></head>
      <body className="min-h-full flex flex-col">
        <Providers>
          <Suspense fallback={null}>
            <PublicSiteHeader />
          </Suspense>
          {children}
        </Providers>
      </body>
    </html>
  );
}
