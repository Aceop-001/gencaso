import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Gencaso: paste a wallet, see the tax";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The card shown when a gencaso.xyz link is shared. */
export default async function Image() {
  // Without the logo's soft glow, whose edge would show at this size
  const svg = (await readFile(path.join(process.cwd(), "public/brand/gencaso-mark.svg"), "utf8")).replace(/<circle[^>]*url\(#g\)[^>]*\/>/, "");
  const mark = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 56, padding: "0 84px", background: "linear-gradient(180deg, #3363ff 0%, #132bcc 55%, #091270 100%)", color: "#ffffff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={mark} width={300} height={300} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 88, letterSpacing: -4, lineHeight: 1 }}>Paste a wallet.</div>
          <div style={{ fontSize: 88, letterSpacing: -4, lineHeight: 1.05 }}>See the tax.</div>
          <div style={{ fontSize: 28, marginTop: 32, color: "#dbe4ff" }}>Perps, prediction markets and NFTs in 22 countries.</div>
          <div style={{ fontSize: 28, marginTop: 8, color: "#dbe4ff" }}>Gencaso only needs a public address.</div>
        </div>
      </div>
    ),
    size,
  );
}
