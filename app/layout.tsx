import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { StaleBar } from "@/components/StaleBar";
import { ToTop } from "@/components/ToTop";

const franklin = localFont({
  src: [
    { path: "./fonts/libre-franklin-latin-wght-normal.woff2", style: "normal", weight: "100 900" },
    { path: "./fonts/libre-franklin-latin-wght-italic.woff2", style: "italic", weight: "100 900" },
  ],
  variable: "--font-franklin",
  display: "swap",
});
const courier = localFont({
  src: [
    { path: "./fonts/courier-prime-latin-400-normal.woff2", style: "normal", weight: "400" },
    { path: "./fonts/courier-prime-latin-700-normal.woff2", style: "normal", weight: "700" },
    { path: "./fonts/courier-prime-latin-400-italic.woff2", style: "italic", weight: "400" },
  ],
  variable: "--font-courier",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Sworn: token filings checked against the chain", template: "%s | Sworn" },
  description:
    "Issuers file Token Transparency disclosures. Sworn checks every claim in them against Coingecko and the Solana chain, every hour, and shows the evidence.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#c5d3e2" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1a29" },
  ],
};

// Sets the stored theme before first paint so there is no flash.
const themeScript = `try{var t=localStorage.getItem("sworn-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${franklin.variable} ${courier.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Header />
        <StaleBar />
        <main id="main">{children}</main>
        <Footer />
        <ToTop />
      </body>
    </html>
  );
}
