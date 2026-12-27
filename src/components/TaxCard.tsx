"use client";

import { useRef, useState } from "react";
import { fmtMoney, fmtPct, fmtSigned, shortAddr } from "@/lib/format";
import { SOCIAL } from "@/lib/social";
import type { CountryCode } from "@/lib/tax";
import { Flag } from "./Flag";

export interface TaxCardData {
  country: CountryCode;
  countryName: string;
  taxUsd: number;
  /** e.g. "¥19,204,903.33", omitted for USD countries */
  localLine?: string;
  yearLabel: string;
  /** Short tax-year id for the file name, e.g. FY2025-26 */
  yearId: string;
  inProgress: boolean;
  netTradingResult: number;
  taxableUsd: number | null;
  effective: number | null;
  address: string;
  isDemo: boolean;
  moduleVersion: string;
  provisional?: string;
}

const W = 1200;
const H = 675;
const SCALE = 2;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** CSS font-family of a next/font variable, e.g. --font-mona */
const family = (v: string, fallback: string) => (getComputedStyle(document.body).getPropertyValue(v).trim() || "") + `, ${fallback}`;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** The logo without its soft glow, which would show a cut edge at this size. */
async function loadMark() {
  const svg = await (await fetch("/brand/gencaso-mark.svg")).text();
  return loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace(/<circle[^>]*url\(#g\)[^>]*\/>/, "")));
}

/** Draws the card from the figures on screen only. Nothing is recalculated here. */
async function drawCard(d: TaxCardData, flagSvg: string | null): Promise<Blob> {
  const sans = family("--font-mona", "system-ui, sans-serif");
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = "alphabetic";
  const type = (weight: number, px: number, wide = false) => {
    ctx.font = `${weight} ${px}px ${sans}`;
    if ("fontStretch" in ctx) ctx.fontStretch = wide ? "expanded" : "normal";
    ctx.letterSpacing = wide ? `${-px * 0.03}px` : "0px";
  };
  await Promise.all([document.fonts.load(`400 20px ${sans}`), document.fonts.load(`750 100px ${sans}`)]).catch(() => undefined);

  // The site's water, lit from the top right
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#3363ff");
  bg.addColorStop(0.5, "#132bcc");
  bg.addColorStop(1, "#091270");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // The jellyfish, large and cropped by the edge, with the fish passing it
  const [mark, fish] = await Promise.all([loadMark().catch(() => null), loadImage("/fish.png").catch(() => null)]);
  if (mark) {
    ctx.save();
    ctx.translate(980, 300);
    ctx.rotate(0.2);
    ctx.globalAlpha = 0.95;
    ctx.drawImage(mark, -230, -250, 460, 460);
    ctx.restore();
    ctx.drawImage(mark, 52, 42, 48, 48);
  }
  if (fish) ctx.drawImage(fish, 668, 78, 96, 64);

  ctx.fillStyle = "#ffffff";
  type(750, 34, true);
  ctx.fillText("Gencaso", 110, 78);

  let x = 60;
  if (flagSvg) {
    const flag = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(flagSvg)).catch(() => null);
    if (flag) {
      ctx.save();
      roundRect(ctx, x, 180, 45, 30, 5);
      ctx.clip();
      ctx.drawImage(flag, x, 180, 45, 30);
      ctx.restore();
      x += 60;
    }
  }
  type(600, 30);
  ctx.fillText(`Estimated tax in ${d.countryName}`, x, 206);

  const amount = fmtMoney(d.taxUsd);
  let size = 124;
  type(750, size, true);
  while (ctx.measureText(amount).width > 800 && size > 56) type(750, (size -= 4), true);
  ctx.fillText(amount, 56, 330);

  type(500, 23);
  ctx.fillStyle = "#dbe4ff";
  ctx.fillText([d.localLine, d.yearLabel + (d.inProgress ? " (in progress)" : "")].filter(Boolean).join(", "), 60, 380);
  if (d.provisional) {
    type(500, 17);
    ctx.fillStyle = "#ffe36b";
    let note = `Provisional: ${d.provisional}`;
    if (ctx.measureText(note).width > 700) {
      while (ctx.measureText(note + "…").width > 700) note = note.slice(0, -1);
      note += "…";
    }
    ctx.fillText(note, 60, 414);
  }

  // Three figures on a sheet
  ctx.fillStyle = "#f4f7ff";
  roundRect(ctx, 40, 446, W - 80, 128, 24);
  ctx.fill();
  const stats: [string, string, string?][] = [
    ["Net trading result", fmtSigned(d.netTradingResult), d.netTradingResult >= 0 ? "#00754c" : "#c0263c"],
    ["Taxable amount", d.taxableUsd != null ? fmtMoney(d.taxableUsd) : "n/a"],
    ["Effective rate", d.effective != null ? fmtPct(d.effective) : "n/a"],
  ];
  stats.forEach(([label, value, color], i) => {
    const sx = 72 + i * 366;
    type(500, 18);
    ctx.fillStyle = "#38427f";
    ctx.fillText(label, sx, 494);
    type(700, 32, true);
    ctx.fillStyle = color ?? "#0a1148";
    ctx.fillText(value, sx, 540);
  });

  type(500, 18);
  ctx.fillStyle = d.isDemo ? "#ffe36b" : "#dbe4ff";
  ctx.fillText(`Estimate, not tax advice. ${d.isDemo ? "Demo wallet, made-up trades" : /\s/.test(d.address) ? d.address : shortAddr(d.address)}`, 60, 628);
  ctx.textAlign = "right";
  ctx.fillStyle = "#dbe4ff";
  ctx.fillText(`gencaso.xyz  ${SOCIAL.x.handle}`, W - 60, 628);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"));
}

/** "Download tax card" — a 2400×1350 PNG of the current estimate, made in the browser. */
export function TaxCardButton({ data }: { data: TaxCardData }) {
  const flagRef = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const run = async () => {
    setState("busy");
    try {
      const svg = flagRef.current?.querySelector("svg");
      const blob = await drawCard(data, svg ? new XMLSerializer().serializeToString(svg) : null);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gencaso-tax-card-${data.country.toLowerCase()}-${data.yearId}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setState("idle");
    } catch {
      setState("error");
    }
  };
  return (
    <>
      <span ref={flagRef} className="hidden" aria-hidden><Flag code={data.country} size={36} /></span>
      <button
        onClick={run}
        disabled={state === "busy"}
        className="btn btn-main"
      >
        {state === "busy" ? "Making card…" : state === "error" ? "Try again" : "Download tax card"}
      </button>
    </>
  );
}
