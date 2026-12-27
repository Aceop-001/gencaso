import { FEEDS, mergeNews, parseFeed, type NewsItem, type NewsReply } from "@/lib/news";
import { getText } from "./http";

const FRESH_MS = 5 * 60_000;
const g = globalThis as unknown as { __gencasoNews?: { reply?: NewsReply; lists: Map<string, NewsItem[]>; pending?: Promise<NewsReply> } };
const store: NonNullable<typeof g.__gencasoNews> = (g.__gencasoNews ??= { lists: new Map() });

async function read(): Promise<NewsReply> {
  const now = Date.now();
  const sources = await Promise.all(
    FEEDS.map(async (f) => {
      try {
        store.lists.set(f.id, parseFeed(f, await getText(`news-${f.id}`, f.url), now));
        return { name: f.name, ok: true };
      } catch (e) {
        console.warn(`[news] ${f.id}: ${(e as Error).message}`);
        return { name: f.name, ok: false }; // its last headlines, if any, stay
      }
    }),
  );
  if (!store.lists.size) throw new Error("No news source answered");
  return { items: mergeNews([...store.lists.values()], now), checkedAt: now, sources };
}

/** Headlines at most five minutes old; one read at a time however many people ask. */
export async function getNews(): Promise<NewsReply> {
  if (store.reply && Date.now() - store.reply.checkedAt < FRESH_MS) return store.reply;
  store.pending ??= read().finally(() => (store.pending = undefined));
  return (store.reply = await store.pending);
}
