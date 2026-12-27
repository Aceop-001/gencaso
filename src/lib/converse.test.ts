import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hear, respond, wake, type Turn } from "./converse";
import { TOPICS } from "./knowledge";
import { JURISDICTIONS } from "./tax";
import { readWords } from "./words";

const bin = readFileSync("public/words/vectors.bin");
const mind = wake(readWords(readFileSync("public/words/words.txt", "utf8"), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer));
const heard = (t: string, last?: Turn) => { const r = hear(t, mind, last); return r.topic?.id ?? (r.near?.length ? `near:${r.near.map((n) => n.id)}` : r.q.intent); };
const score = (set: [string, string][]) => {
  const missed = set.map(([t, want]) => [t, want, heard(t)]).filter(([, want, got]) => !want.split("|").includes(got));
  if (missed.length) console.log(`missed ${missed.length}/${set.length}\n${missed.map(([t, w, g]) => `  ${t}  want ${w}  got ${g}`).join("\n")}`);
  return 1 - missed.length / set.length;
};

/** First tries, then used to tune the wording and thresholds */
const TUNED: [string, string][] = [
  ["heyy", "hello"], ["yo whats good", "hello|howareyou"], ["thx man", "thanks"], ["ok bye", "bye"], ["lol ur funny tell another joke", "joke"], ["r u a bot", "about"], ["bro im so stressed about this tax stuff", "stressed"], ["im totally new to all this", "beginner"],
  ["i just bought some btc and im holding it, do i owe anything", "hold"], ["does swapping sol for usdc count", "swap|stablecoin"], ["bought a pizza with btc is that taxed lol", "spend"], ["i moved my eth from coinbase to my ledger, taxable?", "transfer"],
  ["got paid in usdc by a client", "salary"], ["do i pay on staking rewards", "staking"], ["what about airdrops", "airdrop"], ["i got a huge airdrop last month what now", "airdrop"], ["i mine btc in my garage", "mining"], ["lp on uniswap how does that get taxed", "defi"],
  ["is weth a taxable event", "wrapping"], ["made some money flipping jpegs", "nft"], ["how do they tax leverage trades", "perps"], ["polymarket winnings??", "prediction"], ["i lost everything this year do i still owe", "losses|hold"], ["can i sell and rebuy to claim the loss", "washsale"],
  ["got rugged on a memecoin can i write it off", "scamloss|memecoin"], ["lost my seed phrase what about taxes", "lostkeys"], ["can i deduct gas", "fees|levers"], ["gave my sister 1 eth for her birthday", "gift"], ["donating crypto to charity", "donate"], ["my dad passed away and had bitcoin", "inherit"],
  ["can the irs see my metamask", "track"], ["i havent declared crypto for 3 years", "unreported"], ["how do i hide my gains from the government", "hide"], ["any legal ways to pay less", "legalsave"], ["what docs should i keep", "records"], ["got a scary letter from hmrc", "audit"], ["should i start a company for my trading", "business"],
  ["do i need a cpa", "accountant"], ["whats this 1% tds thing", "tds"], ["is there gst on crypto", "vat"], ["should i buy eth rn", "advice"], ["what is a tx hash", "chain"], ["why do they even tax crypto", "whytax"], ["moving to portugal next year, taxes?", "moving"], ["which country has zero crypto tax", "rates"],
  ["whats the damage this year", "tax"], ["am i in profit", "profit"], ["show me my worst trades", "search"], ["can i trust these numbers", "accuracy"], ["is there a deadline", "deadline"], ["what is fifo", "fifo"], ["how long do i need to hold to pay less", "longterm"],
  ["whats the best pizza in rome", "help"], ["write me a poem about dogs", "help"], ["who won the world cup", "help"],
  ["hiya", "hello"], ["cheers thats helpful", "thanks"], ["what exactly are you", "about"], ["taxes freak me out honestly", "stressed"], ["never done crypto taxes before, where do i begin", "beginner"],
  ["my bitcoin doubled but i didnt touch it", "hold"], ["i changed my doge into shib, is that a taxable event", "swap|memecoin"], ["parking profits in usdt", "stablecoin"], ["used my crypto card for groceries", "spend"], ["sent btc from one wallet of mine to another", "transfer"],
  ["my boss wants to pay me in bitcoin", "salary"], ["rewards from staking ada", "staking"], ["they dropped free tokens on me", "airdrop"], ["running a few asic miners", "mining"], ["i lend my coins on aave", "defi"], ["sold a bored ape at a loss", "nft|losses"], ["i trade futures on hyperliquid, how is it taxed", "perps"],
  ["i bet on the election on polymarket", "prediction"], ["i have way more losses than wins", "losses"], ["a scammer took my eth, tax relief?", "scamloss|stolen"], ["my old laptop with the keys died", "lostkeys"], ["are network fees something i can claim", "fees"], ["want to give some btc to my son", "gift"],
  ["grandma left me some ethereum", "inherit"], ["does coinbase tell the government", "track"], ["forgot to put crypto on my return", "unreported"], ["can i just keep it secret from the tax people", "hide"], ["how to cut my tax bill legally", "legalsave"], ["what paperwork do i need", "records"], ["the tax office is auditing me", "audit"],
  ["is it worth paying a tax advisor", "accountant"], ["if i relocate to dubai is it tax free", "moving|rates"], ["is now a good time to buy solana", "advice"], ["explain blockchain simply", "chain"], ["how much did i make overall", "profit"], ["so what do i owe", "tax"], ["average cost or first in first out", "fifo"], ["whats my basis if i cant remember the price", "basis"],
  ["how do i cook rice", "help"], ["fix my printer", "help"],
];
/** Second try: 48% right the first time, then used for tuning too */
const AGAIN: [string, string][] = [
  ["evening!","hello"],
  ["much obliged","thanks"],
  ["is there a human behind this","about"],
  ["my brain is melting trying to do this","stressed"],
  ["complete newbie here, teach me","beginner"],
  ["been sitting on my coins since 2021, any tax?","hold"],
  ["flipped my eth into some other alt","swap"],
  ["if i go into usdc am i done with tax","stablecoin"],
  ["booked a holiday using bitcoin","spend"],
  ["withdrew everything from kraken to cold wallet","transfer"],
  ["how do you calculate the gain on a coin","basis"],
  ["bought at 3 different prices, which one counts when i sell","fifo"],
  ["is it better to wait 12 months before selling","longterm"],
  ["where in the world is crypto tax zero","rates"],
  ["i left the uk halfway through the year","moving"],
  ["eth validator income how to report","staking"],
  ["claimed some free arb tokens","airdrop"],
  ["my miners made 2 btc","mining"],
  ["employer gives part of my salary in eth","salary"],
  ["earning interest on my usdc deposit","defi|stablecoin"],
  ["swapped btc for wbtc","wrapping|swap"],
  ["i create and sell nfts","nft"],
  ["long positions with 20x leverage tax treatment","perps"],
  ["got liquidated, does that count as a loss","perps|losses|levers"],
  ["are gambling wins with crypto taxed","prediction"],
  ["portfolio is destroyed, can that help my taxes","losses"],
  ["selling before new year then buying again","washsale"],
  ["ftx ate my money, can i claim it","scamloss"],
  ["i forgot my wallet password from 2015","lostkeys"],
  ["is my hardware wallet a deductible expense","fees"],
  ["sending bitcoin to my girlfriend as a present","gift"],
  ["can i give crypto to unicef and deduct it","donate"],
  ["what happens to my coins after death","inherit"],
  ["will the authorities know i have crypto","track"],
  ["i never told the tax office about my 2022 gains","unreported"],
  ["best way to dodge crypto taxes","hide"],
  ["smart ways to shrink my tax legally","legalsave"],
  ["do i have to keep screenshots of every trade","records"],
  ["received a notice from income tax department","audit"],
  ["i trade all day every day, am i self employed","business"],
  ["recommend me a tax professional","accountant"],
  ["why was 1% cut when i sold on wazirx","tds"],
  ["do i charge vat if a customer pays in btc","vat"],
  ["my account is on an offshore exchange, must i declare it","foreign"],
  ["wen moon","advice|help"],
  ["tell me which altcoin to get","advice"],
  ["how do blockchains actually work","chain"],
  ["feels unfair that they tax us","whytax"],
  ["did i win or lose money this year","profit"],
  ["whats the total i gotta pay","tax"],
  ["pull up my biggest losing trades","search"],
  ["is this number legit","accuracy"],
  ["what blockchains do you cover","coverage"],
  ["do you keep my wallet address","safety"],
  ["someone drained my metamask","stolen|scamloss"],
  ["how do i tie a tie","help"],
  ["whats the weather in delhi","help"],
  ["who is the president","help"],
  ["recipe for butter chicken","help"],
  ["translate hello to french","help"],
];
/** Third batch: 67% right the first time, then used for tuning too */
const THIRD: [string, string][] = [
  ["good evening friend","hello"],
  ["legend, thanks a bunch","thanks"],
  ["am i talking to a machine","about"],
  ["i have no clue about any of this tax stuff","beginner|stressed"],
  ["my crypto has just been in my wallet for years, untouched","hold"],
  ["traded my xrp for link","swap"],
  ["cashed out to tether, owe anything?","stablecoin"],
  ["purchased concert tickets with eth","spend"],
  ["shifted funds from my phone wallet to a trezor","transfer"],
  ["how is my gain worked out","basis"],
  ["oldest coins first or can i choose","fifo"],
  ["tax break if i keep it over a year?","longterm"],
  ["name a place with zero crypto taxes","rates"],
  ["thinking of settling in dubai for taxes","moving|rates"],
  ["solana validator rewards taxable?","staking"],
  ["project gave me tokens for being an early user","airdrop"],
  ["i run mining rigs","mining"],
  ["contractor getting paid in stablecoins","salary"],
  ["took a loan against my btc","defi"],
  ["turned eth into weth","wrapping"],
  ["earned royalties from my nft art","nft"],
  ["shorting eth with 10x","perps"],
  ["made 50k on pepe","memecoin"],
  ["bet on a football match with crypto","prediction"],
  ["any use for my red portfolio at tax time","losses"],
  ["dump my bags for the loss then repurchase right after","washsale"],
  ["celsius froze my funds, tax loss?","scamloss"],
  ["my seed phrase got burned in a fire","lostkeys"],
  ["subtract trading fees from profit?","fees|levers"],
  ["transferring crypto to my wife","gift"],
  ["giving eth to a non profit","donate"],
  ["uncle left me bitcoin in his will","inherit"],
  ["is binance snitching on me","track"],
  ["i messed up and never filed my 2021 crypto","unreported"],
  ["how to keep crypto hidden from tax authorities","hide"],
  ["tips to lower the tax without breaking law","legalsave"],
  ["what should i save for tax season","records"],
  ["income tax officer wants to question me","audit"],
  ["i quit my job to trade, what am i now for tax","business"],
  ["can a cpa handle crypto","accountant"],
  ["tds refund how","tds"],
  ["gst applicable on usdt purchase?","vat"],
  ["need to declare my bybit account overseas?","foreign"],
  ["will doge pump next week","advice"],
  ["what does a smart contract do","chain"],
  ["why should i give the government my crypto money","whytax"],
  ["how did my trading go overall","profit"],
  ["so give it to me straight how much tax","tax"],
  ["find my eth trades from august","search"],
  ["how sure are you about these numbers","accuracy"],
  ["can you read arbitrum","coverage"],
  ["do you log my wallet","safety"],
  ["help hacker took all my eth","stolen|scamloss"],
  ["best laptop for gaming","help"],
  ["how tall is mount everest","help"],
  ["write python code","help"],
  ["tell me about cricket","help"],
  ["i want to lose weight","help"],
];
/** Written after all tuning and never tuned on, so this is the honest number: 32 of 48 (67%) on 27 December 2026. Keep it that way. */
const FRESH: [string, string][] = [
  ["morning mate","hello"],
  ["super useful, ta","thanks|praise"],
  ["whats your deal, who are you","about"],
  ["this tax thing keeps me up at night","stressed"],
  ["explain it to me like a kid","beginner"],
  ["bought eth in 2020 and its still there","hold"],
  ["exchanged some link for uni","swap"],
  ["paid my netflix with crypto","spend"],
  ["sent my nfts to my second wallet","transfer"],
  ["what number do i subtract from the sale price","basis"],
  ["when do long term rates kick in","longterm"],
  ["tax friendly countries for traders","rates"],
  ["my visa changed and now i live in spain","moving"],
  ["do i owe on cosmos staking income","staking"],
  ["got 2000 dollars of free tokens from a protocol","airdrop"],
  ["block rewards from my rig","mining"],
  ["my freelance gig pays in sol","salary"],
  ["put my coins in a yield vault","defi"],
  ["sold my punk nft with profit","nft"],
  ["opened a short on btc and won","perps"],
  ["polymarket tax rules","prediction"],
  ["can bad trades bring my tax down","losses|levers"],
  ["sell now, buy again tomorrow, claim loss","washsale"],
  ["phishing site emptied me, deductible?","scamloss|stolen"],
  ["cant remember my recovery phrase","lostkeys"],
  ["do commissions count as costs","fees|levers"],
  ["bitcoin for my nephew as a gift","gift"],
  ["crypto donation to a hospital charity","donate"],
  ["what if i die holding btc","inherit"],
  ["does kraken share info with tax offices","track"],
  ["i kept quiet about my crypto gains until now","unreported|hide"],
  ["can i avoid tax with monero","hide"],
  ["legal tricks for less tax","legalsave"],
  ["how long should i keep my trade history","records"],
  ["tax department sent a letter","audit"],
  ["am i a professional trader","business"],
  ["who can file this for me","accountant"],
  ["is eth going to 10k","advice"],
  ["whats an nft","nft|chain"],
  ["how much am i down this year","profit"],
  ["give me my tax number","tax"],
  ["list my biggest wins","search"],
  ["are you missing any trades","accuracy"],
  ["do you read base chain","coverage"],
  ["best netflix series","help"],
  ["how old is the earth","help"],
  ["order me an uber","help"],
  ["what is 5 times 7","help"],
];

describe("understanding casual questions", () => {
  it("gets the ones it was tuned on", () => expect(score(TUNED)).toBeGreaterThan(0.95));
  it("gets the later batches", () => expect(score([...AGAIN, ...THIRD])).toBeGreaterThan(0.85));
  it("gets most it has never seen", () => expect(score(FRESH)).toBeGreaterThan(0.6));
});

describe("conversation", () => {
  const ctx = { profile: { traderType: "individual" as const, otherIncomeLocal: 0 }, now: Date.UTC(2026, 11, 27) };
  it("follows up on the last thing said", () => {
    const first = hear("are staking rewards taxed", mind);
    const next = hear("and in germany?", mind, first);
    expect(next.topic?.id).toBe("staking");
    expect(respond(next, ctx).text.join(" ")).toContain("€256");
    expect(respond(hear("what about japan", mind, first), ctx).text.join(" ")).toContain("haven't checked");
  });
  it("treats a country on its own as a question about that country", () => {
    for (const j of JURISDICTIONS) for (const t of [`tax in ${j.name}`, `crypto tax ${j.name}`, `${j.name.toLowerCase()} tax rules`]) {
      const r = hear(t, mind);
      expect([r.topic?.id, r.near, r.q.intent, r.q.country], t).toEqual([undefined, undefined, "help", j.code]);
    }
    expect(heard("how much tax in india")).toBe("tax");
    expect(heard("1% tds in india")).toBe("tds");
    expect(heard("staking tax in india")).toBe("staking");
  });
  it("keeps the thread for a country it doesn't know", () => {
    const next = hear("how about canada", mind, hear("are staking rewards taxed", mind));
    expect(next.topic?.id).toBe("staking");
    expect(respond(next, ctx, "how about canada").text[0]).toContain("Canada's rules");
  });
  it("admits it doesn't know a country", () => expect(respond(hear("crypto tax in canada", mind), ctx, "crypto tax in canada").text.join(" ")).toMatch(/Canada's rules/));
  it("never lets a topic answer a secret, address or firm request", () => {
    expect(heard("abandon ability able about above absent absorb abstract absurd abuse access accident")).toBe("secret");
    expect(heard(`0x${"a1".repeat(20)} staking rewards`)).not.toBe("staking");
    expect(heard("show my 5 biggest losses")).toBe("search");
    expect(heard("when do i file in the uk")).toBe("deadline");
    expect(heard("what if i made $10,000 more")).toBe("whatif");
  });
  it("still works while the words haven't loaded", () => expect(hear("when do i file in japan", null).q.intent).toBe("deadline"));
  it("only links to buttons it understands", () => {
    for (const t of TOPICS) for (const n of t.next ?? []) expect(["help", "near"].some((x) => heard(n).startsWith(x)) && !["What can you do?"].includes(n), `${t.id}: ${n} → ${heard(n)}`).toBe(false);
    for (const t of TOPICS) if (t.title) expect(heard(t.title), t.title).toBe(t.id);
  });
});
