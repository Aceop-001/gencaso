import { basics, buildResult, calendarYear, money, yearParams } from "../common";
import type { Jurisdiction, TaxLine } from "../types";

/**
 * South Korea — virtual-asset income tax (Income Tax Act, other income, separate taxation)
 * was deferred to 1 Jan 2029 by the amendment passed on 2 Dec 2026: until then individual crypto
 * gains are not taxed. From 2029: 22% (20% + 2% local) on annual net gains above ₩2.5m, with
 * losses carried forward for three years. Add that calculation with the 2029 tax year. Calendar year.
 */

const VERSION = "KR-1.3.0";
const YEARS: Record<string, null> = { "2025": null, "2026": null, "2027": null };

export const SouthKorea: Jurisdiction = {
  code: "KR",
  name: "South Korea",
  flag: "🇰🇷",
  currency: "KRW",
  locale: "ko-KR",
  moduleVersion: VERSION,
  supportedYears: Object.keys(YEARS),
  taxYearOf: calendarYear,
  calculate(input) {
    const { unsupported } = yearParams(YEARS, input.taxYear.id);
    const b = basics(input, "KRW");
    const lines: TaxLine[] = [];
    const net = b.perpNet + b.pmNet + b.rewards;

    lines.push({
      label: "Virtual asset income (perps, prediction markets, rewards)",
      category: "Not yet taxable",
      baseLocal: money(net),
      rate: "0%",
      taxLocal: 0,
      rule: "Virtual-asset taxation deferred to 1 Jan 2029 (Income Tax Act amendment, Dec 2026)",
      explanation: "Individual gains on virtual assets realised before 2029 are not subject to income tax.",
    });

    // Unique, collectible NFTs are not virtual assets (FSC guidelines, June 2024), so they stay outside this tax
    if (b.nft.count)
      lines.push({
        label: "NFT sales",
        category: "Not virtual assets — not taxed",
        baseLocal: money(b.nft.net),
        rate: "0%",
        taxLocal: 0,
        rule: "FSC guidelines on when NFTs qualify as virtual assets (10 June 2024); Virtual Asset User Protection Act and its Enforcement Decree",
        explanation: "Unique, collectible NFTs are not virtual assets, so they fall outside virtual-asset income. Individuals have no other tax on them.",
      });

    return buildResult(input, {
      country: "KR",
      version: VERSION,
      rulesEffective: "No virtual-asset income tax before 1 Jan 2029",
      currency: "KRW",
      rows: b.rows,
      taxLocal: 0,
      taxableLocal: 0,
      lines,
      methodology: ["Events converted to KRW at the ECB reference rate on each date.", "No tax is charged on virtual-asset gains made before 2029."],
      assumptions: ["Korean resident individual."],
      uncertainties: [
        "From 2029 the law sets 22% on yearly gains above ₩2.5 million, with losses carried forward for three years. The start has been postponed four times and could change again.",
        "It is not settled whether offshore DEX perpetuals and prediction-market shares count as 'virtual assets' under the Act.",
        ...(b.nft.count ? ["NFTs issued in large series, split into fractions, or usable as payment can be virtual assets under the FSC guideline; those would be taxed like other virtual assets from 2029."] : []),
      ],
      missing: b.missing,
      reporting: ["No crypto income reporting before 2029"],
      references: [
        { title: "Cointelegraph: parliament passes bill delaying crypto tax until 2029", url: "https://cointelegraph.com/news/south-korean-parliament-passes-bill-delaying-crypto-tax-until-2029" },
      ],
      carry: 0,
      unsupportedYear: unsupported,
      provisional: "The tax start has been postponed four times, now to 1 Jan 2029",
    });
  },
};
