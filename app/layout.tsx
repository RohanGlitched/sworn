import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./styles/tokens.css";
import "./styles/ui.css";
import "./styles/home.css";
import "./styles/register.css";
import "./styles/filing.css";
import "./styles/pages.css";
import "./styles/docs.css";
import "./styles/touch.css";
import { Nav } from "@/components/ui/Nav";
import { Footer } from "@/components/ui/Footer";
import { Palette } from "@/components/ui/Palette";
import { StaleBar } from "@/components/ui/StaleBar";
import { IconSprite } from "@/components/ui/Icons";
import { paletteItems, SITE_URL } from "./_lib/site";

// Self-hosted at build time by next/font: no request to Google from the visitor's browser.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Sworn: token disclosures, checked against the chain", template: "%s | Sworn" },
  description:
    "Solana token disclosure filings, written by the issuer or prepared by Blockworks from public sources. Sworn checks the claims its reader finds in them (70% recall on a hand-labelled set) against Coingecko and the Solana chain, files a public ruling with the evidence, and seals it on Solana devnet.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#08090a" },
    { media: "(prefers-color-scheme: light)", color: "#fbfbfc" },
  ],
  width: "device-width",
  initialScale: 1,
};

// A stored choice wins; with none, the system setting decides. Applied before first paint, with the
// platform for the Ctrl K / Cmd K hint, so the page itself stays static.
const themeScript = `try{var d=document.documentElement;d.classList.add("js");var t=null;try{t=localStorage.getItem("sworn-theme")}catch(e){}if(t!=="light"&&t!=="dark")t=window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";d.setAttribute("data-theme",t);if(/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent))d.setAttribute("data-os","mac")}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const items = await paletteItems();
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`} data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <IconSprite />
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Nav />
        <StaleBar />
        <main id="main">{children}</main>
        <Footer />
        <Palette items={items} />
      </body>
    </html>
  );
}
