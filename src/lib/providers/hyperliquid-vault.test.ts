import { describe, expect, it } from "vitest";
import { summarize } from "../engine/summary";
import { HLP_VAULT, ledgerEvents, type HlLedger } from "./hyperliquid";

/** Rows copied from a real HLP depositor's userNonFundingLedgerUpdates (0x029f…a945). Hyperliquid's own
 *  follower stats give realized vault P&L = allTimePnl − pnl = 7,452.85 for this account. */
const ME = "0x029fa9d9a10ea5c8187bfe9fa6a428792cc3a945";
const rows: HlLedger[] = [
  { time: Date.UTC(2024, 11, 21), hash: "0xd1", delta: { type: "vaultDeposit", vault: HLP_VAULT, usdc: "250000.0" } },
  { time: Date.UTC(2025, 2, 13), hash: "0xw1", delta: { type: "vaultWithdraw", vault: HLP_VAULT, requestedUsd: "257452.854486", commission: "0.0", closingCost: "0.0", basis: "249999.999999", netWithdrawnUsd: "257452.854486" } },
  { time: Date.UTC(2025, 4, 15), hash: "0xd2", delta: { type: "vaultDeposit", vault: HLP_VAULT, usdc: "250000.0" } },
];

describe("Hyperliquid vaults", () => {
  it("a withdrawal realizes net withdrawn − basis, matching Hyperliquid's own realized vault P&L", () => {
    const ev = ledgerEvents(rows, ME);
    const w = ev.find((e) => e.realizedPnlUsd !== 0)!;
    expect(w).toMatchObject({ category: "perp", type: "PERP_CLOSE", asset: "HLP vault", entryValueUsd: 249999.999999, exitValueUsd: 257452.854486 });
    expect(w.realizedPnlUsd).toBeCloseTo(7452.85, 2);
    expect(w.openedAt).toBe(Date.UTC(2024, 11, 21));
  });

  it("deposits are not profit; only withdrawals realize", () => {
    const s = summarize(ledgerEvents(rows, ME));
    expect(s.netTradingResult).toBeCloseTo(7452.85, 2);
  });

  it("a loss on withdrawal is realized as a loss; user vaults are named by address", () => {
    const [w] = ledgerEvents([{ time: 1, hash: "0x1", delta: { type: "vaultWithdraw", vault: "0xabcdef0000000000000000000000000000001234", basis: "72590.327117", netWithdrawnUsd: "72509.49", commission: "0.0", closingCost: "0.0" } }], ME);
    expect(w.realizedPnlUsd).toBeCloseTo(-80.84, 2);
    expect(w.asset).toBe("Vault 0xabcd…1234");
  });
});
