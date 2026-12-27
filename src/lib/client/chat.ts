import type { ChatAsk, ChatLine } from "../server/chat";

/** After a refusal the AI isn't asked again for a while, so nobody waits for it twice */
let restUntil = 0;
const KEY = "gencaso-ai";
export const aiChosen = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const chooseAi = (on: boolean) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private window */ } };
export const aiReady = () => aiChosen() && Date.now() > restUntil;

/** Asks the AI model through our server. Undefined when it can't answer. */
export async function askAi(ask: ChatAsk, signal: AbortSignal, onText: (all: string) => void): Promise<{ text: string; unchecked: string[] } | Extract<ChatLine, { use: unknown }>["use"] | undefined> {
  let all = "";
  try {
    const res = await fetch("/api/chat", { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(ask) });
    if (!res.ok || !res.body) {
      if (res.status !== 400) restUntil = Date.now() + (res.status === 429 ? 60_000 : 5 * 60_000);
      return undefined;
    }
    const reader = res.body.getReader();
    const decode = new TextDecoder();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      rest += decode.decode(value, { stream: !done });
      const lines = rest.split("\n");
      rest = lines.pop()!;
      for (const l of lines) {
        const line = JSON.parse(l) as ChatLine;
        if ("text" in line) onText((all += line.text));
        else if ("use" in line) return line.use;
        else if ("done" in line) return { text: all, unchecked: line.unchecked };
        else return undefined;
      }
      if (done) return undefined;
    }
  } catch {
    return undefined;
  }
}
