import { answer, COUNTRY_WORDS, understand, type Context, type Intent, type Question, type Reply } from "./agent";
import { CUES, SKILLS, TOPICS, type Topic } from "./knowledge";
import { COUNTRY_DOCS } from "./docsCountries";
import { jurisdiction, type CountryCode } from "./tax";
import { Reader, type Phrase, type Words } from "./words";

/**
 * The conversation: works out what someone means, then hands over to a written topic or to the
 * wallet skills in agent.ts. The language model only picks which one. It never writes an answer.
 */
type Target = { topic: Topic } | { skill: Intent };
export interface Mind { reader: Reader; known: { phrase: Phrase; target: Target }[] }
/** What the last answer was about, so "and in Germany?" makes sense */
export interface Turn { q: Question; topic?: Topic }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
const WRITTEN = new Set(TOPICS.flatMap((t) => [t.title ?? "", ...t.asks]).map(plain));

/**
 * Whether Gencaso can answer by itself for sure: safety, wallets, wallet questions in plain words, and
 * questions we wrote an answer for. Everything else is a conversation, so the AI model gets it when it's on.
 */
export function certain(turn: Turn & { near?: Topic[] }, text: string, hasWallet: boolean, last?: Turn): boolean {
  const { q, topic } = turn;
  if (["secret", "safety"].includes(q.intent) || q.addresses.length || q.search.hash) return true;
  if (topic) return WRITTEN.has(plain(text)) || (topic === last?.topic && !!q.country && !!topic.in?.[q.country]);
  if (turn.near) return false;
  const short = text.trim().split(/\s+/).length <= 9;
  return short && ((hasWallet && WALLET.has(q.intent)) || ((q.intent === "deadline" || q.intent === "rules") && !!q.country));
}
const WALLET = new Set<Intent>(["tax", "search", "compare", "whatif", "levers", "open", "accuracy", "profit"]);

export function wake(words: Words): Mind {
  const asks = [...TOPICS.flatMap((topic) => (topic.title ? [topic.title, ...topic.asks] : topic.asks).map((text) => ({ text, target: { topic } as Target }))), ...Object.entries(SKILLS).flatMap(([skill, list]) => list.map((text) => ({ text, target: { skill: skill as Intent } as Target })))];
  const under = new Map<string, Set<string>>();
  for (const { text, target } of asks) for (const w of Reader.split(text)) under.set(w, (under.get(w) ?? new Set()).add(key(target)));
  const reader = new Reader(words, new Map([...under].map(([w, t]) => [w, t.size])), new Set(asks.map((a) => key(a.target))).size);
  return { reader, known: asks.map(({ text, target }) => ({ phrase: reader.read(text), target })) };
}

const key = (t: Target): string => ("topic" in t ? t.topic.id : `skill:${t.skill}`);

/** Closest targets first, each with its best score */
export function rank(mind: Mind, text: string): { target: Target; score: number }[] {
  const heard = mind.reader.read(text);
  const best = new Map<string, { target: Target; score: number }>();
  for (const k of mind.known) {
    const score = mind.reader.match(heard, k.phrase);
    if (score > (best.get(key(k.target))?.score ?? -1)) best.set(key(k.target), { target: k.target, score });
  }
  for (const [id, hit] of best) if (CUES[id.replace("skill:", "")]?.test(text)) hit.score = Math.min(1, hit.score + CUE);
  return [...best.values()].sort((a, b) => b.score - a.score);
}

/** Asked in so many words, so only an almost exact topic match may overrule them */
const firm = (q: Question, text: string) => q.intent === "whatif" || q.intent === "deadline" || q.intent === "open" || (q.intent === "search" && /\b(show|find|list|search|look up|pull up|download)\b/i.test(text));
/** What a give-away word adds to a topic's score */
const CUE = 0.3;
const SURE = 0.5;
const EXACT = 0.9;
const NEAR = 0.34;
/** Topics where the country's own rule is the better half of the answer */
const RULE = { perps: "perps", nft: "nfts", prediction: "prediction" } as const;
const FOLLOW = /^(and|ok(ay)?|so|what about|how about|same|now|in|for|but)\b/i;
const ELSEWHERE = /\b(canad(a|ian)|brazil(ian)?|spain|spanish|ital(y|ian)|netherlands|dutch|portugal|portuguese|switzerland|swiss|poland|polish|mexic(o|an)|argentin(a|e)|thailand|thai|bangladesh(i)?|nepal(i)?|kenyan?|ghana|egypt(ian)?|saudi|qatar|kuwait|israeli?|sweden|swedish|norway|norwegian|denmark|danish|finland|ireland|irish|austrian?|belgi(um|an)|greece|greek|hong kong|taiwan|new zealand|colombian?|chile|peru|iran|iraq|morocco)\b/i;

const runnersUp = (hits: ReturnType<typeof rank>, n: number) => hits.filter((h) => h.score >= NEAR).flatMap((h) => ("topic" in h.target && h.target.topic.title ? [h.target.topic] : [])).slice(0, n);

function decide(q: Question, text: string, mind: Mind | null): { q: Question; topic?: Topic; near?: Topic[] } {
  if (q.intent === "secret" || q.addresses.length || q.search.hash || !mind) return { q };
  // "tax in India", "crypto tax rules uk": only a country and general words, so it's about that country.
  // Left as "help", which the chat turns into the wallet's tax there, or the country's rules without a wallet
  if (q.country && ["tax", "rules", "help"].includes(q.intent) && !/\bhow (much|is|are|does|do)\b|\bowe\b/i.test(text)) {
    const left = COUNTRY_WORDS.reduce((t, [, re]) => t.replace(new RegExp(re, "gi"), " "), text).replace(/\b(the|in|for|of|on|and|a|is|my|me|what|whats|about|tell|crypto\w*|bitcoin|tax(es|ed|ation)?|rules?|rates?|laws?|please|pls|yo|bro|hey|us|uk|20\d\d)\b|[^a-z]/gi, "");
    if (!left) return { q: { ...q, intent: "help" } };
  }
  const hits = rank(mind, text);
  const [top] = hits;
  if (firm(q, text) && top.score < EXACT) return { q };
  if (top.score >= SURE) {
    // "How is crypto taxed in India": the country's rules say more than the general answer
    if ("topic" in top.target) return top.target.topic.id === "overview" && q.country ? { q: { ...q, intent: "rules" } } : { q, topic: top.target.topic, near: top.score < 0.7 ? runnersUp(hits.slice(1), 1) : undefined };
    return { q: { ...q, intent: top.target.skill, about: top.target.skill === "levers" && !q.about.length ? ["losses", "costs", "status"] : q.about } };
  }
  if (q.intent !== "help" && (q.intent !== "search" || q.search.text.length) && (top.score >= NEAR || q.country)) return { q };
  return { q: { ...q, intent: "help" }, near: runnersUp(hits, 3) };
}

/** Works out a message. `last` lets short follow-ups lean on what was just said. */
export function hear(text: string, mind: Mind | null, last?: Turn): Turn & { near?: Topic[] } {
  const q = understand(text);
  const bare = q.intent === "help" && !q.addresses.length;
  const words = text.trim().split(/\s+/).length;
  // "and Germany?", "2024?": same question, new country or year
  if (last && words <= 6 && (q.country || q.year) && (bare || q.intent === "rules") && (FOLLOW.test(text.trim()) || words <= 2)) return { q: { ...last.q, shown: q.shown, addresses: [], country: q.country ?? last.q.country, year: q.year ?? last.q.year }, topic: last.topic };
  // "how about Canada?": no rules for it, but the topic still stands
  if (last?.topic && words <= 6 && bare && ELSEWHERE.test(text) && (FOLLOW.test(text.trim()) || words <= 2)) return { q, topic: last.topic };
  if (last && /^(but )?(why|how come|explain|tell me more|go on|more)\b.{0,18}$/i.test(text.trim())) {
    if (last.topic?.next) return { q, near: last.topic.next.flatMap((n) => TOPICS.filter((t) => t.title === n)) };
    if (last.q.intent === "tax") return { q: { ...last.q, shown: q.shown, addresses: [], intent: "levers", about: ["losses", "costs", "status", "hold"] } };
  }
  return decide(q, text, mind);
}

const place = (c: CountryCode) => (c === "US" ? "the US" : c === "GB" ? "the UK" : jurisdiction(c).name);
const named = (s: string) => s.replace(/\b[a-z]/g, (x) => x.toUpperCase());

export function respond(turn: Turn & { near?: Topic[] }, ctx: Context, text = ""): Reply {
  const { q, topic, near } = turn;
  const other = !q.country && ELSEWHERE.exec(text)?.[0];
  if (topic) {
    const small = !topic.title;
    const code = q.country ?? ctx.country;
    const rule = topic.id in RULE ? RULE[topic.id as keyof typeof RULE] : undefined;
    const note = code && (topic.in?.[code] ?? (rule && { text: `${COUNTRY_DOCS[code][rule]}. Legal basis: ${COUNTRY_DOCS[code].basis}.`, source: undefined }));
    const others = topic.in ? (Object.keys(topic.in) as (keyof typeof topic.in)[]).filter((c) => c !== code).slice(0, 2) : [];
    return {
      // A country's own rule comes first: it's the answer, the rest is background
      text: note ? [`In ${place(code)}: ${note.text}`, ...topic.text] : q.country && !small && topic.about !== q.country ? [`I haven't checked this one for ${place(q.country)}. Here's how it usually works, so confirm it locally.`, ...topic.text] : other && !small ? [`I don't know ${named(other)}'s rules. Here's how it usually works, so confirm it locally.`, ...topic.text] : topic.text,
      sources: [...(note?.source ? [note.source] : []), ...(topic.sources ?? [])],
      // Not fully sure what was meant: the runner-up goes first
      next: [...new Set([...(near ?? []).map((t) => t.title!), ...others.map((c) => `What about ${place(c)}?`), ...(topic.next ?? [])])].filter((n) => !ctx.dataset || n !== "Use the demo wallet").slice(0, 4),
    };
  }
  if (other && ["rules", "tax", "deadline", "help"].includes(q.intent) && !ctx.dataset) return { text: [`I haven't learned ${named(other)}'s rules yet, and I'd rather say so than guess.`, "I know 22 countries so far. The general ideas are similar in many places, so I can still explain how things usually work."], next: ["How is crypto taxed?", "Which countries don't tax crypto?"] };
  if (q.intent === "help") {
    if (near?.length) return { text: ["Not sure I got that. Did you mean one of these?"], next: near.map((t) => t.title!) };
    return { text: ["Hmm, that's outside my waters. I stick to crypto tax and what's in your wallet.", "Try something like \"do I pay tax on staking\", or paste a public address."], next: ["How is crypto taxed?", "What can you do?", "Use the demo wallet"] };
  }
  return answer(q, ctx);
}
