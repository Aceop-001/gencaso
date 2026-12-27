import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Mona_Sans } from "next/font/google";
import { FishCompanion } from "@/components/FishCompanion";
import { Ocean } from "@/components/ocean/Ocean";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const sans = Mona_Sans({ variable: "--font-mona", subsets: ["latin"], axes: ["wdth"] });
// Figures in columns: Mona Sans's tabular digits crowd the decimal point
const figures = Geist({ variable: "--font-figures", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const title = "Gencaso: crypto tax estimates for traders";
const description = "Paste a public wallet, pick a country and get an auditable crypto tax estimate. Perp DEXs, prediction markets and NFTs. Read-only.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Gencaso", type: "website" },
  twitter: { card: "summary_large_image", title, description, creator: "@aceop_xyz" },
};

export const viewport: Viewport = { themeColor: "#264ff5", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${mono.variable} ${figures.variable} antialiased`}>
        <Ocean />
        {children}
        <FishCompanion />
      </body>
    </html>
  );
}
