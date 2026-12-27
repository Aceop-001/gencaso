<a href="https://gencaso.xyz"><img src="docs/art/banner.svg" width="100%" alt="Gencaso. Paste a wallet. See the tax."></a>

<h3 align="center"><a href="https://gencaso.xyz">Open Gencaso</a> &nbsp;&nbsp; <a href="https://gencaso.xyz/ask">Ask it anything</a> &nbsp;&nbsp; <a href="https://gencaso.xyz/docs">Read the docs</a></h3>

Gencaso turns a public wallet address into a crypto tax estimate you can check line by line. It reads your perp, prediction market and NFT trades, applies the tax rules of one of 22 countries, and links the figures back to the trades behind them.

It only reads. It never asks for a private key, a seed phrase or a signature.

<img src="docs/art/flow.svg" width="100%" alt="A public wallet becomes one list of events, then the rules of your country are applied, then you see your tax.">

## See it

<a href="https://gencaso.xyz"><img src="docs/art/result.webp" width="100%" alt="An estimated tax bill for the demo wallet, beside a glowing jellyfish with a world map on its bell"></a>

<table>
<tr>
<td width="50%"><a href="https://gencaso.xyz/ask"><img src="docs/art/chat.webp" alt="The Ask Gencaso chat explaining how Germany taxes staking"></a></td>
<td width="50%"><a href="https://gencaso.xyz"><img src="docs/art/guide.webp" alt="The tax guide showing how losses, fees and one more trade change the tax"></a></td>
</tr>
<tr>
<td><b>Ask Gencaso.</b> Chat about crypto tax, or about your own trades.</td>
<td><b>Tax guide.</b> What lowers your tax, what one more trade would cost, and when to file.</td>
</tr>
<tr>
<td><a href="https://gencaso.xyz/ask"><img src="docs/art/ask.webp" alt="The chat's start screen with questions floating in bubbles"></a></td>
<td><a href="https://gencaso.xyz/stats"><img src="docs/art/stats.webp" alt="A page of published crypto tax figures drawn as jellyfish bells"></a></td>
</tr>
<tr>
<td><b>In plain words.</b> Pick a bubble or type like you'd text a friend.</td>
<td><b>Who pays.</b> What governments have published about crypto tax, with sources.</td>
</tr>
</table>

The demo wallet's trades are made up, and marked that way in the app.

## What it reads

<p>
<img src="public/protocols/hyperliquid.png" width="44" height="44" alt="Hyperliquid" title="Hyperliquid">&nbsp;&nbsp;
<img src="public/protocols/polymarket.png" width="44" height="44" alt="Polymarket" title="Polymarket">&nbsp;&nbsp;
<img src="public/protocols/gmx.png" width="44" height="44" alt="GMX" title="GMX">&nbsp;&nbsp;
<img src="public/protocols/dydx.jpg" width="44" height="44" alt="dYdX" title="dYdX">&nbsp;&nbsp;
<img src="public/protocols/jupiter.png" width="44" height="44" alt="Jupiter Perps" title="Jupiter Perps">&nbsp;&nbsp;
<img src="public/protocols/opensea.png" width="44" height="44" alt="OpenSea" title="OpenSea">&nbsp;&nbsp;
<img src="public/protocols/bulk.png" width="44" height="44" alt="Bulk Trade" title="Bulk Trade">&nbsp;&nbsp;
<img src="public/protocols/hertzflow.png" width="44" height="44" alt="HertzFlow" title="HertzFlow">
</p>

Hyperliquid, Polymarket, GMX (Arbitrum and Avalanche), dYdX, Jupiter Perps, OpenSea, Bulk Trade and HertzFlow are live. For centralised exchanges, upload your trade export and it's read in your browser. New protocols are added once they've been checked against real accounts. The [roadmap](docs/ROADMAP.md) lists what's next.

## What you can do with it

| | |
|---|---|
| **Switch country instantly** | The same trades are taxed again in your browser under any of 22 rule sets, each with its legal sources and open questions |
| **Combine wallets** | Up to five at once, or a file from an exchange |
| **Check a return** | Tax offices and accountants can compare up to 20 declared amounts with what the wallets show |
| **Hand it over** | One spreadsheet with the summary, the calculation and each transaction, ready for an accountant |
| **Share it** | A tax card made in your browser |
| **Follow the rules** | Crypto tax news and published figures by country |

## The AI talks. The code counts.

Language models are good at conversation and bad at sums, so Gencaso keeps the two apart.

- **An open-weight model** (`openai/gpt-oss-120b` by default) handles the chat. It gets Gencaso's checked notes with every question, and its answers are labelled as AI.
- **The tax engine** produces the figures for your wallet. When a question needs one, the model has to call the engine, which runs in your browser on your own trades.
- **Figures are checked.** Money and percentages in an AI answer that aren't in the notes or the conversation are pointed out.
- **Privacy comes first.** Wallet addresses are shortened before the model sees them, seed phrases are stopped in the browser and again on the server, and only providers that don't train on prompts are used.
- **It works without AI too.** Visitors can turn it off. Then a [3.6 MB open-source model](https://huggingface.co/minishlab/potion-base-4M) in the browser picks from answers written in advance.

## Run it

You need Node.js 20 or newer.

```bash
git clone https://github.com/Aceop-001/gencaso.git
cd gencaso
npm install
npm run dev
```

Open http://localhost:3000 and choose **Try a demo wallet**. `npm test` runs the money and tax tests, `npm run typecheck` and `npm run build` do what they say.

<details>
<summary><b>Optional settings</b></summary>

Put these in `.env.local` and never commit it.

| Variable | Purpose |
|---|---|
| `OPENSEA_API_KEY` | **Recommended.** OpenSea requires a key. Without one, Gencaso tries a free 7-day key; if OpenSea still can't be read, it rebuilds NFT trades from on-chain data on Ethereum, Optimism, Base, Arbitrum and Polygon (no key needed). Get a key at opensea.io (Settings → Developer) to cover every chain. |
| `OPENSEA_AUTO_KEY=0` | Turn automatic OpenSea keys off |
| `SURF_API_KEY` | Optional [Surf](https://asksurf.ai) Data API key (server-side only). Adds older Hyperliquid fills and a Polymarket stand-in. Without it, Surf is simply skipped. |
| `SURF_MIN_BALANCE` | Skip Surf when the workspace has fewer credits than this (default 500) |
| `SURF_MAX_PAGES` | Cap on Surf backfill pages per analysis (default 20) |
| `CHAT_MODEL` | Another model for the chat, by its [AI Gateway](https://vercel.com/ai-gateway/models) name |
| `CHAT_URL`, `CHAT_KEY` | Your own model server instead, if it speaks the OpenAI chat format, such as Ollama. The key is only sent to that server |

On Vercel the chat signs in to AI Gateway as your project, so it needs no key. Your account needs AI Gateway credit.

`GET /api/usage` counts API calls. `GET /api/news` returns the headlines.

</details>

## Look inside

- [Architecture](docs/ARCHITECTURE.md): how an address becomes a number
- [Roadmap and verification log](docs/ROADMAP.md): what was checked, how, and what's still open
- [Docs](https://gencaso.xyz/docs) and [legal page](https://gencaso.xyz/legal)

## Help out

The most useful thing you can send is a tax rule correction with a link to an official source. [Open an issue](https://github.com/Aceop-001/gencaso/issues) or a pull request.

## The small print

Gencaso gives estimates. It isn't tax, legal or financial advice, so have an accountant confirm anything you file.

[MIT](LICENSE) © 2026 Aceop. Protocol names and logos in `public/protocols/` belong to their owners and are used only to show supported integrations; they are not covered by the MIT license. Map outlines come from Natural Earth (public domain).

Follow the build on [X](https://x.com/aceop_xyz).
