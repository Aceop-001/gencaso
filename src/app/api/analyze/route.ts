import { NextResponse } from "next/server";
import { analyzeWallet, UserError } from "@/lib/server/analyze";
import { clientId, readObject } from "@/lib/server/clientId";
import { allow } from "@/lib/server/ratelimit";
import { streamJson } from "@/lib/server/streamJson";

export const runtime = "nodejs";
/** Large wallets need many paged requests; the default serverless limit is shorter. */
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = await readObject(req);
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  if (typeof body.address !== "string" || body.address.length > 100) {
    return NextResponse.json({ error: "address must be a string" }, { status: 400 });
  }
  const gate = allow(clientId(req));
  if (!gate.ok) {
    return NextResponse.json({ error: `Too many analyses — try again in ${gate.retryAfterS}s.` }, { status: 429, headers: { "Retry-After": String(gate.retryAfterS) } });
  }
  try {
    const dataset = await analyzeWallet(body.address, { refresh: body.refresh === true, skip: Array.isArray(body.skip) ? body.skip.filter((s): s is string => typeof s === "string") : [] });
    console.info(`[audit] analyse address=${dataset.address} events=${dataset.events.length} providers=${dataset.providers.map((p) => `${p.provider}:${p.status}:${p.requests}`).join(",")}`);
    return streamJson(dataset);
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 422 });
    console.error("[analyse] failed", e);
    return NextResponse.json({ error: "Analysis failed unexpectedly." }, { status: 500 });
  }
}
