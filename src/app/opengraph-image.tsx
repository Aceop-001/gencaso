import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Gencaso: get your crypto tax ready";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The card shown when a gencaso.xyz link is shared. */
export default async function Image() {
  const mark = `data:image/svg+xml;base64,${(await readFile(path.join(process.cwd(), "public/brand/gencaso-mark.svg"))).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 56, padding: "0 84px", background: "linear-gradient(135deg, #03060f 0%, #07163a 60%, #0b2a52 100%)", color: "#eaf1ff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={mark} width={300} height={300} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 92, letterSpacing: -3 }}>Gencaso</div>
          <div style={{ fontSize: 46, marginTop: 10, color: "#6fdcff" }}>Get your crypto tax ready.</div>
          <div style={{ fontSize: 30, marginTop: 30, color: "#a9b8d8" }}>Perp DEXs, prediction markets and NFTs</div>
          <div style={{ fontSize: 30, marginTop: 8, color: "#a9b8d8" }}>22 countries. Read-only, never your keys.</div>
        </div>
      </div>
    ),
    size,
  );
}
