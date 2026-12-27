import { NextResponse } from "next/server";
import { ChatOff, converse, readAsk, withinDay } from "@/lib/server/chat";
import { clientId, readObject } from "@/lib/server/clientId";
import { allow } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Streams an AI answer as JSON lines. Any refusal here just means the chat uses its written answers. */
export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  if (Number(req.headers.get("content-length")) > 40_000) return NextResponse.json({ error: "Too long" }, { status: 413 });
  const body = await readObject(req);
  const ask = body && readAsk(body);
  if (!ask) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const who = `chat:${clientId(req)}`;
  if (!allow(who).ok || !withinDay(who)) return NextResponse.json({ error: "Too many questions" }, { status: 429 });

  // On Vercel each request carries a short-lived token for this project, so no key is stored
  const token = process.env.CHAT_URL ? process.env.CHAT_KEY : (req.headers.get("x-vercel-oidc-token") ?? process.env.VERCEL_OIDC_TOKEN);
  const stop = new AbortController();
  const lines = converse(ask, token, AbortSignal.any([req.signal, stop.signal, AbortSignal.timeout(45_000)]));
  let first;
  try {
    first = await lines.next();
  } catch (e) {
    // What was asked is never logged
    console.warn(`[chat] ${e instanceof ChatOff ? e.message : "failed before answering"}`);
    return NextResponse.json({ error: "The AI is off right now" }, { status: 503 });
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(c) { if (first.value) c.enqueue(enc.encode(`${JSON.stringify(first.value)}\n`)); if (first.done) c.close(); },
    async pull(c) {
      try {
        const { done, value } = await lines.next();
        if (done) c.close();
        else c.enqueue(enc.encode(`${JSON.stringify(value)}\n`));
      } catch {
        c.enqueue(enc.encode(`${JSON.stringify({ failed: true })}\n`));
        c.close();
      }
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
