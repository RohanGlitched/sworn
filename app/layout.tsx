import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./styles/base.css";
import "./styles/chrome.css";
import "./styles/home.css";
import "./styles/bench.css";
import "./styles/doc.css";
import "./styles/pages.css";
import "./styles/docs.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { StaleBar } from "@/components/StaleBar";
import { RoomGrain } from "@/components/RoomGrain";
import { paletteItems } from "./_lib/site";

const archivo = localFont({
  src: [
    { path: "./fonts/archivo-latin-standard-normal.woff2", style: "normal", weight: "100 900" },
    { path: "./fonts/archivo-latin-standard-italic.woff2", style: "italic", weight: "100 900" },
  ],
  variable: "--font-archivo",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});
const serif = localFont({
  src: [
    { path: "./fonts/source-serif-4-latin-opsz-normal.woff2", style: "normal", weight: "200 900" },
    { path: "./fonts/source-serif-4-latin-opsz-italic.woff2", style: "italic", weight: "200 900" },
  ],
  variable: "--font-serif",
  display: "swap",
});
const mono = localFont({
  src: [{ path: "./fonts/martian-mono-latin-wght-normal.woff2", style: "normal", weight: "100 800" }],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Sworn: token filings checked against the chain", template: "%s | Sworn" },
  description: "Solana token disclosure filings, written by the issuer or prepared by Blockworks from public sources. Sworn checks the claims its reader finds in them (70% recall on a hand-labelled set) against Coingecko and the Solana chain, files a public ruling with the evidence, and seals it on Solana devnet.",
};

export const viewport: Viewport = {
  themeColor: "#1b201e",
  width: "device-width",
  initialScale: 1,
};

// A stored choice wins; with none, the system setting decides. Applied before first paint, with the
// platform for the Ctrl K / Cmd K hint, so the page itself stays static.
const themeScript = `try{var d=document.documentElement;d.classList.add("js");var t=null;try{t=localStorage.getItem("sworn-theme")}catch(e){}if(t!=="light"&&t!=="dark")t=window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";d.setAttribute("data-theme",t);if(/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent))d.setAttribute("data-os","mac")}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const items = await paletteItems();
  return (
    <html lang="en" className={`${archivo.variable} ${serif.variable} ${mono.variable}`} data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <RoomGrain />
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Nav items={items} />
        <StaleBar />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
