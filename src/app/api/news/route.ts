import { NextResponse } from "next/server";
import { getNews } from "@/lib/server/news";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Crypto tax headlines: title, link, source, date and countries mentioned. Takes no input. */
export async function GET() {
  try {
    return NextResponse.json(await getNews(), { headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600" } });
  } catch {
    return NextResponse.json({ error: "No news source answered. Try again in a minute." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
