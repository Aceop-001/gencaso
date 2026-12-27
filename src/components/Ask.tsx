"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { understand, type Context, type Question, type Reply } from "@/lib/agent";
import { toCsv } from "@/lib/check";
import { aiChosen, aiReady, askAi, chooseAi } from "@/lib/client/chat";
import { readWalletSet } from "@/lib/client/read";
import { saveFile } from "@/lib/client/save";
import { certain, hear, respond, wake, type Mind, type Turn } from "@/lib/converse";
import { MAX_WALLETS } from "@/lib/engine/combine";
import { tradingContributionUsd, type EventType, type FinancialEvent, type WalletDataset } from "@/lib/engine/schema";
import { fmtDate, fmtMoney, fmtSigned } from "@/lib/format";
import { eventLinks } from "@/lib/links";
import { protocolById } from "@/lib/registry";
import { jurisdiction, type CountryCode, type TaxProfile } from "@/lib/tax";
import { readWords } from "@/lib/words";
import { Flag } from "./Flag";
import { Logo } from "./Logo";

const KIND: Record<EventType, string> = {
  PERP_OPEN: "Opened", PERP_INCREASE: "Added to", PERP_REDUCE: "Reduced", PERP_CLOSE: "Closed", PERP_FLIP: "Flipped", LIQUIDATION: "Liquidated", FUNDING: "Funding",
  PM_BUY: "Bought", PM_SELL: "Sold", PM_REDEEM: "Paid out", PM_SETTLE_LOSS: "Settled at zero", PM_SPLIT: "Split", PM_MERGE: "Merged", NFT_BUY: "Bought NFT", NFT_SELL: "Sold NFT",
  SPOT_BUY: "Bought", SPOT_SELL: "Sold", REWARD: "Reward", DEPOSIT: "Deposit", WITHDRAWAL: "Withdrawal", TRANSFER: "Transfer",
};

type Message = { id: number; who: "you"; text: string } | { id: number; who: "agent"; reply: Reply };
const PERSON: TaxProfile = { traderType: "individual", otherIncomeLocal: 0 };
const BUBBLES = ["I'm new to this", "Are staking rewards taxed?", "Can the tax office see my wallet?", "Use the demo wallet", "I got scammed, can I deduct it?", "Which countries don't tax crypto?", "What about airdrops?"];

/** What the AI model gets to see of the conversation: the words on screen, where addresses are already shortened */
const heardSoFar = (log: Message[]) =>
  log.slice(-9).map((m) => (m.who === "you" ? { who: m.who, text: m.text.slice(0, 600) } : { who: m.who, text: [...m.reply.text, ...(m.reply.facts ?? []).map((f) => `${f.label}: ${f.value}`)].join(" ").slice(0, 1500) }));

let waking: Promise<Mind | null> | undefined;
/** Loads the word vectors once. Without them the chat still understands direct questions. */
function wakeUp(): Promise<Mind | null> {
  waking ??= Promise.all([fetch("/words/words.txt").then((r) => (r.ok ? r.text() : Promise.reject(r.status))), fetch("/words/vectors.bin").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))])
    .then(([list, bin]) => wake(readWords(list, bin)))
    .catch(() => { waking = undefined; return null; });
  return waking;
}

/** The Gencaso agent. On its own page it remembers the wallet, country and year; under a result it uses that result's. */
export function Ask({ result }: { result?: { dataset: WalletDataset; country: CountryCode; year: string; profile: TaxProfile } }) {
  const open = !result;
  const [log, setLog] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const memory = useRef<{ dataset?: WalletDataset; country?: CountryCode; year?: string; pending?: Question; last?: Turn }>({});
  const [writing, setWriting] = useState(false);
  const [ai, setAi] = useState<"on" | "off" | "resting">("on");
  const stop = useRef<AbortController | null>(null);
  const nextId = useRef(0);
  const run = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) void wakeUp();
  }, [open]);
  useEffect(() => { if (!aiChosen()) setAi("off"); }, []);
  useEffect(() => () => { run.current++; stop.current?.abort(); }, []);
  useEffect(() => {
    const last = box.current?.querySelector("[data-last]");
    if (!box.current || !(last instanceof HTMLElement)) return;
    // Keep the question in view with the start of its answer
    const from = last.previousElementSibling instanceof HTMLElement ? last.previousElementSibling : last;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    if (open) window.scrollTo({ top: window.scrollY + from.getBoundingClientRect().top - 24, behavior });
    else box.current.scrollTo({ top: from.offsetTop - 12, behavior });
    // Only when a message is added: an answer still being written shouldn't pull the page back
  }, [log.length, busy, open]);

  const say = (reply: Reply) => setLog((l) => [...l, { id: nextId.current++, who: "agent", reply }]);

  const ask = async (raw: string) => {
    if (!raw.trim() || busy || writing) return;
    const me = ++run.current;
    const gone = () => run.current !== me;
    const { shown } = understand(raw);
    setText("");
    const before = heardSoFar(log);
    setLog((l) => [...l, { id: nextId.current++, who: "you", text: shown }]);
    setBusy("Thinking");
    // A slow connection shouldn't hold up a direct question for long
    const mind = await Promise.race([wakeUp(), new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
    if (gone()) return;
    setBusy(null);

    const m = memory.current;
    const turn = hear(raw, mind, m.last);
    let q = turn.q;
    // "India" or an address on its own answers what was asked for last
    const bare = q.intent === "help" || (q.addresses.length > 0 && raw.trim().split(/[\s,]+/).length === q.addresses.length) || /^use the demo wallet$/i.test(raw.trim());
    if (!turn.topic) {
      if (m.pending && bare && (q.country || q.addresses.length)) q = { ...m.pending, country: q.country ?? m.pending.country, addresses: q.addresses, year: q.year ?? m.pending.year };
      else if (bare && q.addresses.length) q = { ...q, intent: "tax" };
      else if (bare && q.country) q = { ...q, intent: (m.dataset ?? result) ? "tax" : "rules" };
    }
    m.pending = undefined;

    if (q.addresses.length > MAX_WALLETS) return say({ text: [`I can read up to ${MAX_WALLETS} wallets at once.`] });
    if (q.addresses.length && q.intent !== "secret") {
      setBusy(q.addresses.length > 1 ? `Reading ${q.addresses.length} wallets. This can take a minute.` : "Reading the wallet. A busy one can take a minute.");
      try {
        const { dataset } = await readWalletSet(q.addresses);
        if (gone()) return;
        m.dataset = dataset;
      } catch (e) {
        if (!gone()) say({ text: [`I couldn't read that wallet. ${(e as Error).message}`], next: ["Use the demo wallet"] });
        return;
      } finally {
        if (!gone()) setBusy(null);
      }
    }
    if (!result) {
      m.country = q.country ?? m.country;
      m.year = q.year ?? (q.addresses.length ? undefined : m.year);
    }
    if (q === turn.q && aiReady() && !certain(turn, raw, !!(m.dataset ?? result), m.last)) {
      setBusy("Thinking");
      const ctrl = (stop.current = new AbortController());
      const id = nextId.current++;
      const put = (reply: Reply) => setLog((l) => [...l.filter((x) => x.id !== id), { id, who: "agent", reply }]);
      const said = await askAi({ turns: [...before, { who: "you", text: shown }], country: q.country ?? m.country ?? result?.country, wallet: !!(m.dataset ?? result) }, ctrl.signal, (all) => {
        if (gone()) return;
        setBusy(null);
        setWriting(true);
        put({ ai: true, text: [all] });
      });
      if (gone()) return;
      setBusy(null);
      setWriting(false);
      setAi(aiReady() ? "on" : "resting");
      if (said && "text" in said) {
        m.last = { q, topic: turn.topic };
        return put({ ai: true, text: [said.text], unchecked: said.unchecked, sources: turn.topic?.sources, next: turn.topic?.next?.slice(0, 3) });
      }
      setLog((l) => l.filter((x) => x.id !== id));
      // The model asked for the tax engine: run that skill here, on this device
      if (said) {
        const asked = understand(said.request);
        q = { ...asked, shown: `${shown} ${said.request}`, addresses: [], intent: said.skill === "whatif" && asked.amount === undefined ? "tax" : said.skill, country: said.country ?? asked.country ?? q.country, about: said.skill === "levers" && !asked.about.length ? ["losses", "costs", "status", "hold"] : asked.about };
        turn.topic = undefined;
        turn.near = undefined;
        if (!result) { m.country = q.country ?? m.country; m.year = q.year ?? m.year; }
      }
    }
    const ctx: Context = { dataset: m.dataset ?? result?.dataset, country: m.country ?? result?.country, year: m.year ?? (q.country && q.country !== result?.country ? undefined : result?.year), profile: result?.profile ?? PERSON, now: Date.now() };
    const reply = respond({ ...turn, q }, ctx, raw);
    if (reply.needs) m.pending = q;
    if (turn.topic || q.intent !== "help") m.last = { q, topic: turn.topic };
    say(reply);
  };

  const restart = () => {
    run.current++;
    stop.current?.abort();
    setWriting(false);
    memory.current = {};
    setBusy(null);
    setLog([]);
  };

  const last = log.at(-1);
  const chips = busy || writing ? [] : !last ? (result ? ["Do my losses and fees count?", "Show my 5 biggest losses", "What if I made $10,000 more?", "When do I file?"] : []) : last.who === "agent" ? (last.reply.next ?? []) : [];
  const talking = log.length > 0;

  const messages = (
    <ul className={open ? "space-y-9" : "space-y-6"}>
      {log.map((m, i) => (
        <li key={m.id} data-last={i === log.length - 1 && !busy ? "" : undefined} className={m.who === "you" ? "flex justify-end" : ""}>
          {m.who === "you" ? <p className={`surface-in max-w-[85%] rounded-[22px] rounded-br-[6px] bg-action px-5 py-3 font-medium leading-snug text-on-action [overflow-wrap:anywhere] ${open ? "text-[18px]" : "text-[16px]"}`}><span className="sr-only">You: </span>{m.text}</p> : <Answer reply={m.reply} writing={writing && i === log.length - 1} open={open} fresh={i === log.length - 1} />}
        </li>
      ))}
      {busy && <li data-last="" role="status" className="flex items-center gap-4 text-[16px] text-ink-2"><span aria-hidden className="breath"><i /><i /><i /></span><span className={busy === "Thinking" ? "sr-only" : ""}>{busy}</span></li>}
    </ul>
  );
  const buttons = chips.length > 0 && <div className="flex flex-wrap gap-2">{chips.map((c) => <button key={c} type="button" onClick={() => void ask(c)} className="min-h-11 rounded-full border-[1.5px] border-line-strong px-4 py-1.5 text-left text-[15px] font-medium text-ink transition-colors hover:bg-surface-2">{c}</button>)}</div>;
  const form = (
    <form onSubmit={(e) => { e.preventDefault(); void ask(text); }} className={open ? "sheet flex items-center gap-2 rounded-full p-2 shadow-[0_24px_60px_-18px_rgba(4,8,60,.85)]" : "flex items-center gap-2 border-t border-line p-2 sm:p-3"}>
      <input value={text} onChange={(e) => setText(e.target.value)} onFocus={() => void wakeUp()} aria-label="Your question" placeholder={open ? "Ask anything about crypto tax" : "Ask about these trades, or anything on tax"} maxLength={600} autoComplete="off" spellCheck={false} className={`h-12 min-w-0 flex-1 bg-transparent text-[17px] text-ink placeholder:text-ink-3 focus:outline-none ${open ? "px-4 sm:px-6" : "px-2 sm:px-4"}`} />
      <button type="submit" disabled={!!busy || writing || !text.trim()} className={`btn btn-main shrink-0 ${open ? "!rounded-full" : ""}`}>Ask</button>
    </form>
  );

  const flip = () => { const on = ai === "off"; chooseAi(on); setAi(on ? "on" : "off"); };
  const about = (
    <p className={`text-[14px] leading-snug text-ink-2 ${open ? "px-6 pt-3" : "px-4 pb-4 pt-3 sm:px-7"}`}>
      {ai === "on" ? "An open-source AI model may answer. It sees this chat, with wallet addresses shortened. " : ai === "off" ? "AI is off. Your questions stay in this browser. " : "The AI is off right now, so these are my written answers. "}
      {ai !== "resting" && <button type="button" onClick={flip} className="link">{ai === "on" ? "Turn AI off" : "Turn AI on"}</button>}
    </p>
  );

  if (!open)
    return (
      <div className="flex flex-col overflow-hidden rounded-[24px] border-[1.5px] border-line-strong bg-surface-solid">
        <div ref={box} role="log" aria-label="Conversation" tabIndex={0} className={`relative max-h-[560px] overflow-y-auto overscroll-contain px-4 py-5 sm:px-7 sm:py-7 ${talking ? "" : "hidden"}`}>{messages}</div>
        {buttons && <div className="px-4 py-3 sm:px-7">{buttons}</div>}
        {form}
        {about}
      </div>
    );

  return (
    <div className="relative z-10 mx-auto grid max-w-[1320px] gap-10 px-4 sm:px-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-16">
      <div className="flex min-h-[calc(100dvh-90px)] min-w-0 flex-col">
        <div className={talking ? "flex items-center justify-between gap-4 pb-6 pt-4" : "pt-6 sm:pt-10"}>
          <h1 className={talking ? "semi text-[20px] text-ink" : "wide unfurl text-[clamp(40px,6.4vw,96px)] leading-[0.94] text-ink"}>{talking ? "Ask Gencaso" : "Ask me anything about crypto tax"}</h1>
          {talking && <button type="button" onClick={restart} className="link min-h-11 text-[15px]">Start over</button>}
        </div>
        {!talking && (
          <>
            <p className="mt-5 max-w-[52ch] text-[18px] leading-relaxed text-ink-2">Talk to me like a friend. I know how crypto tax works in 22 countries, and if you paste a public wallet address I&apos;ll dig through its trades.</p>
            <ul aria-label="Things to ask" className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
              {BUBBLES.map((b, i) => <li key={b} className={`bob ${i > 3 ? "hidden lg:block" : ""}`} style={{ animationDelay: `${-i * 1.3}s`, marginTop: `${[0, 26, 6, 34, 10, 28, 2][i]}px` }}><button type="button" onClick={() => void ask(b)} className="bubble">{b}</button></li>)}
            </ul>
          </>
        )}
        <div ref={box} role="log" aria-label="Conversation" className="flex-1">{messages}</div>
        <div className="mt-8">{buttons}</div>
        <div className="sticky bottom-4 z-20 mt-6 pb-2">{form}</div>
        {about}
      </div>
      <div aria-hidden className="hidden lg:block"><div data-medusa="" className="pointer-events-none sticky top-[16vh] aspect-square w-full" /></div>
    </div>
  );
}

/** An AI answer as plain text: any markdown is removed, and the first sentence leads */
function tidy(text: string): string[] {
  const [first = "", ...rest] = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[*_`#]{2,}|`|^\s*(#+|[-*•])\s+/gm, "").split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const cut = first.length > 150 ? /^(.{15,170}?[.!?])\s+(.+)$/.exec(first) : null;
  return cut ? [cut[1], cut[2], ...rest] : [first, ...rest];
}

function Answer({ reply, open, fresh, writing }: { reply: Reply; open: boolean; fresh: boolean; writing: boolean }) {
  // A word joiner keeps a minus sign on the same line as its number
  const [first, ...rest] = (reply.ai ? tidy(reply.text[0]) : reply.text).map((t) => t.replaceAll("−", "−\u2060"));
  const [lead, ...more] = reply.facts || reply.events || reply.countries ? [undefined, ...rest] : rest;
  const words = first.split(" ");
  const body = `mt-3 max-w-[64ch] leading-relaxed text-ink-2 [overflow-wrap:anywhere] ${open ? "text-[17px]" : "text-[15px]"}`;
  return (
    <div className={open ? "grid grid-cols-[36px_minmax(0,1fr)] gap-3 sm:grid-cols-[48px_minmax(0,1fr)] sm:gap-4" : ""}>
      {open && <span aria-hidden className="pt-0.5"><Logo size={38} animated={fresh} /></span>}
      <div className="max-w-[760px]">
        <p className={`leading-snug text-ink [overflow-wrap:anywhere] ${open ? "semi text-[clamp(20px,2vw,26px)]" : "text-[18px] font-semibold"}`}>
          <span className="sr-only">Gencaso: </span>
          {reply.ai ? first : fresh && words.length < 45 ? <><span className="sr-only">{first}</span><span aria-hidden>{words.map((w, i) => <Fragment key={i}><span className="word-in" style={{ animationDelay: `${i * 28}ms` }}>{w}</span>{" "}</Fragment>)}</span></> : first}
        </p>
        <div className={fresh && !reply.ai ? "surface-in" : ""} style={fresh && !reply.ai ? { animationDelay: `${Math.min(words.length, 30) * 28}ms` } : undefined}>
          {lead && <p className={body}>{lead}</p>}
          {reply.facts && reply.facts.length > 0 && (
            <dl className="mt-3">
              {reply.facts.map((f, i) => <div key={`${f.label}${i}`} className="grid gap-x-6 border-t border-line py-2 text-[15px] sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)]"><dt className="text-ink-2 [overflow-wrap:anywhere]">{f.label}</dt><dd className="font-semibold text-ink sm:max-w-[44ch] sm:text-right">{f.value}</dd></div>)}
            </dl>
          )}
          {reply.events && <Found events={reply.events} />}
          {reply.countries && (
            <ol className="mt-3 grid gap-x-8 sm:grid-cols-2">
              {reply.countries.map((c) => <li key={c.code} className="flex items-center gap-2.5 border-t border-line py-2 text-[15px] text-ink"><Flag code={c.code} size={20} /><span className="flex-1">{jurisdiction(c.code).name}</span><span className="num font-semibold">{fmtMoney(c.usd, "USD", "en-US", 0)}</span></li>)}
            </ol>
          )}
          {more.map((t, i) => <p key={i} className={body}>{t}</p>)}
          {reply.ai && !writing && <p className="mt-4 text-[14px] leading-snug text-ink-2">Written by AI, so it can be wrong.{reply.unchecked?.length ? ` Not in our checked notes: ${reply.unchecked.join(", ")}.` : ""}{reply.sources?.length ? " Official pages on this topic:" : ""}</p>}
          {reply.sources && reply.sources.length > 0 && <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">{reply.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="link">{s.title}</a>)}</p>}
        </div>
      </div>
    </div>
  );
}

function Found({ events }: { events: FinancialEvent[] }) {
  const [shown, setShown] = useState(8);
  const save = () =>
    saveFile(
      toCsv([
        ["Date (UTC)", "Protocol", "Type", "Asset", "Quantity", "Price USD", "Result USD", "Fee USD", "Data", "Transaction"],
        ...events.map((e) => [fmtDate(e.timestamp), protocolById(e.protocol)?.name ?? e.protocol, KIND[e.type], e.market?.name ?? e.asset, e.quantity, e.price ?? "", tradingContributionUsd(e), e.feeUsd, e.verification, eventLinks(e)[0]?.href ?? e.txHash ?? ""]),
      ]),
      "gencaso-transactions.csv",
      "text/csv",
    );
  return (
    <div className="mt-3">
      <ul>
        {events.slice(0, shown).map((e) => {
          const net = tradingContributionUsd(e);
          const link = eventLinks(e)[0];
          return (
            <li key={`${e.account}${e.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-t border-line py-2.5">
              <span className="truncate text-[15px] font-semibold text-ink">{KIND[e.type]} {e.market?.name ?? e.asset}</span>
              <span className={`num text-[15px] font-semibold ${net > 0 ? "text-good" : net < 0 ? "text-bad" : "text-ink-3"}`}>{net ? fmtSigned(net) : e.amountUsd ? fmtMoney(e.amountUsd) : "No result"}</span>
              <span className="text-[14px] text-ink-2">{fmtDate(e.timestamp)}, {protocolById(e.protocol)?.name ?? "demo data"}</span>
              {link && <a href={link.href} target="_blank" rel="noopener noreferrer" className="link text-right text-[14px]">{link.label}</a>}
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap gap-x-6 text-[15px]">
        {events.length > shown && <button type="button" onClick={() => setShown((n) => n + 25)} className="link min-h-11">Show more</button>}
        <button type="button" onClick={save} className="link min-h-11">Download {events.length === 1 ? "it" : `all ${events.length.toLocaleString()}`}</button>
      </div>
    </div>
  );
}
