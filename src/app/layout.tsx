import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { FishCompanion } from "@/components/FishCompanion";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

const title = "Gencaso: crypto tax estimates for traders";
const description = "Paste a public wallet, pick a country and get an auditable crypto tax estimate. Perp DEXs, prediction markets and NFTs. Read-only.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Gencaso", type: "website" },
  twitter: { card: "summary_large_image", title, description, creator: "@aceop_xyz" },
};

export const viewport: Viewport = { themeColor: "#03060f", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${mono.variable} ${serif.variable} antialiased`}>
        {children}
        <FishCompanion />
      </body>
    </html>
  );
}
