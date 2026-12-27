/** Who to rate-limit: the first address in x-forwarded-for (set by the hosting proxy), or "local". */
export const clientId = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

/** A JSON request body as an object; undefined when it isn't JSON or isn't an object (null, a number, a list). */
export async function readObject(req: Request): Promise<Record<string, unknown> | undefined> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}
