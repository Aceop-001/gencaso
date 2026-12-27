const CHUNK = 256 * 1024;

/**
 * JSON sent in chunks. A busy wallet's dataset can be tens of MB, and serverless hosts cap a buffered
 * response (Vercel: 4.5 MB) but not a streamed one.
 */
export function streamJson(value: unknown): Response {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(at, (at += CHUNK)));
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
