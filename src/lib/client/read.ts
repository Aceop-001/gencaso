import { combineDatasets } from "../engine/combine";
import type { WalletDataset } from "../engine/schema";
import { shortAddr } from "../format";
import { analyseWallet, withRates } from "./direct";

/** Read every wallet and combine them into one dataset. A wallet that fails becomes a warning, unless all do. */
export async function readWalletSet(addrs: string[], refresh = false, readOne = analyseWallet): Promise<{ dataset: WalletDataset; failed: string[] }> {
  const settled = await Promise.allSettled(addrs.map((a) => readOne(a, refresh)));
  const ok = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const failed = settled.flatMap((r, i) => (r.status === "rejected" ? [`${shortAddr(addrs[i])} could not be analysed: ${(r.reason as Error).message}`] : []));
  if (!ok.length) throw new Error(failed.join(" "));
  const merged = combineDatasets(ok.map((r) => r.dataset));
  const dataset = ok.some((r) => r.needsFx) ? await withRates(merged) : merged;
  return { dataset: failed.length ? { ...dataset, dataWarnings: [...failed, ...dataset.dataWarnings] } : dataset, failed };
}

const WAIT = /try again in (\d+)s/i;

/** The same, one wallet at a time, waiting whenever the server asks us to slow down. For long lists. */
export async function readPatiently(addrs: string[], stopped: () => boolean): Promise<{ dataset: WalletDataset; failed: string[] }> {
  let turn: Promise<unknown> = Promise.resolve();
  return readWalletSet(addrs, false, (a, refresh) => {
    const mine = turn.then(async () => {
      for (let tries = 0; ; tries++) {
        if (stopped()) throw new Error("Stopped.");
        try {
          return await analyseWallet(a, refresh);
        } catch (e) {
          const s = WAIT.exec((e as Error).message)?.[1];
          if (!s || tries >= 4) throw e;
          await new Promise((r) => setTimeout(r, (Number(s) + 1) * 1000));
        }
      }
    });
    turn = mine.catch(() => undefined);
    return mine;
  });
}
