# Token Deployment Reference

Launch ERC-20 tokens on **Base**, **Robinhood Chain**, **Arbitrum One**, **Arc**, **BNB Chain**, **Ethereum**, **Ink** and **Elysium**. A launch that names no provider runs on the **Bankr Hook** (Bankr's Uniswap v4 hook, `provider: "bankr_v4"`) on every chain but Elysium, which uses **Bankr Launch v3**. **Solana token launches are not supported.** Tokens launched earlier on Doppler, Launch v3 or Clanker stay claimable — fee claims auto-detect each.

The deploy, quote-token and fee endpoints are in the [OpenAPI spec](https://docs.bankr.bot/openapi/api.yaml) and the Hook's `bankrV4` options in the [Deploy reference](https://docs.bankr.bot/token-launching/api-reference/deploy-token-launch); the narrative guide is the [token launching overview](https://docs.bankr.bot/token-launching/overview).

## Chains and providers

| Chain | Provider | Default quote | Other quotes |
|---|---|---|---|
| Base | Bankr Hook | WETH | USDC, AAPLc; BNKR, ba3Pump, cbHYPE, cbZEC, TAO; Coinbase B20 stocks |
| Robinhood Chain | Bankr Hook | WETH | USDG; BNKR, musebook; Robinhood stocks |
| Arbitrum One | Bankr Hook | WETH | USDC |
| Arc | Bankr Hook | USDC | — |
| BNB Chain | Bankr Hook | WBNB | USDT, USDC |
| Ethereum | Bankr Hook | WETH | USDC |
| Ink | Bankr Hook | WETH | USDC |
| Elysium | Bankr Launch v3 | WHYPE | — |

- **Retail launches are never gas-sponsored.** The launch wallet pays the network fee in the chain's native token (USDC on Arc, HYPE on Elysium); a Bankr Hook launch the wallet can't pay for is refused before anything is sent (`400`, `code: launch_gas`, with the amounts). On Ethereum the agent states the fee estimate first and launches only on a yes. Partner launches follow their organization's gas policy. Where Bankr does sponsor gas (fee claims, transfers), a non-partner wallet gets at most **10 sponsored transactions and $3 of sponsored gas per 24-hour window** — past either, it pays its own gas.
- **The default chain differs by surface.** `bankr launch` and the web launch form preselect **Base**; the agent and `POST /token-launches/deploy` fall back to **Robinhood Chain**. Name the chain whenever it matters.
- `bankr launch --chain` takes `base`, `robinhood` or `arbitrum`. Launch on the other chains through the agent ("launch X on bnb"), the web form or the deploy API (`"chain": "arc"`, `"bnb"`, `"ethereum"`, `"ink"` or `"elysium"`).
- **Doppler** serves partner-key launches (Base only) and the tokens launched before the Hook. Where new Doppler launches are closed, a retail launch that sends `"provider": "doppler"` is refused with `400` "New Doppler launches are closed on …" or launched on the chain's default provider; read `provider` in the response.
- Launching needs no tokenized-stock location verification — not for a Robinhood Chain memecoin, not for a stock-paired pool; only trading the stock itself does. Launches have their own region gate (see [Limits](#limits-and-eligibility)).

To launch from your own code with your own wallet, or run your own launchpad on the Bankr Hook, use the Launch SDK (`@bankr/launch-sdk`): [docs](https://docs.bankr.bot/token-launching/launch-sdk/overview).

## Launching

```bash
bankr agent prompt "Launch a token called MOON on base"
bankr launch                                   # interactive wizard
bankr launch --name MOON --chain base -y       # headless
bankr launch --name MOON --simulate            # dry run: predicted address and fee split, nothing broadcast
```

| Field (API / CLI) | Notes |
|---|---|
| `tokenName` / `--name` | Required |
| `tokenSymbol` / `--symbol` | 1–20 characters; defaults to the first 4 characters of the name, uppercased |
| `image` / `--image` | A direct raster image URL. An SVG or a web page (e.g. an x.com post link) is not pinned — the token launches without a logo. In chat, the user can attach the image instead (a Console upload or a texted photo); an attached file that isn't PNG, JPEG, GIF or WebP fails the launch |
| `tweetUrl` / `--tweet`, `websiteUrl` / `--website`, `description` | Optional metadata; the tweet URL must be on x.com or twitter.com |
| `feeRecipient` / `--fee` + `--fee-type` | `{ "type": "wallet" \| "x" \| "farcaster" \| "ens", "value": "…" }`; the CLI's type defaults to `x`. An X or Farcaster username resolves to that account's Bankr wallet, created by the real launch if the account has none (a simulation creates nothing and shows a `null` address). Name lookups are capped at 30 per 10 minutes per launching wallet |
| `simulateOnly` / `--simulate` | Dry run (see [Limits](#limits-and-eligibility)) |
| `provider` / `--provider` (0.3.51+) | Send the value `GET /token-launches/quote-tokens?chain=<chain>` reports: `bankr_v4` on Hook chains, `bankr_v3` on Elysium. A body that carries `bankrV4` needs `"provider": "bankr_v4"`; read `provider` in the response |
| Quote token / `--quote` | The address of a quote-tokens entry, in the field its `deployField` names: `bankrV4.quoteAddress`, `pairedTokenAddress`, `pairedStockAddress` or `launchV3.quoteAddress` (see [Pairing](#pairing-the-pool-with-another-quote-token)) |
| `disableVesting` / `--no-vesting`, `degenMode` (no CLI flag) | Hook and Doppler launches (see [Economics](#economics-bankrs-launchpad)) |
| `bankrV4` | Hook terms (see [Hook options](#hook-options)) |
| `quoteOnlyFees` / `--quote-only-fees` | Doppler only; no effect on the Hook, which always pays creator fees in the quote token |
| `launchV3` | Elysium options (see [Bankr Launch v3](#bankr-launch-v3-elysium)) |

With `--ni`, `bankr launch` needs `--name`; everything else falls back to Base, 15% vesting and WETH.

## Bankr Hook launches

### Economics (Bankr's launchpad)

**Supply is 100 billion, non-mintable.** Every trade pays a **1.75% fee, taken in the quote token**:

| Recipient | Share of volume |
|-----------|-----------------|
| **Creator** — the fee recipients, claimable anytime | **0.95%** |
| Bankr treasury | 0.475% |
| BNKR stakers on Base, Bankr on every other chain | 0.175% |
| Bankr flywheel (BNKR buybacks and Bankr-owned BNKR liquidity) | 0.15% |

- **Locked liquidity is off by default.** `bankrV4.economics.autoLpBps`, or asking the agent to lock a percentage of the fees as liquidity, moves that share of the creator's 0.95% into the pool for good.
- **Creator vesting is on by default:** 15% of supply vests to the first fee recipient (to the launching wallet when that recipient is a contract) over **1 year with a 30-day cliff**. `bankrV4.vestPercent` sets another percentage (up to 50); "deploy with no vesting", `disableVesting: true`, `--no-vesting` or **No vesting** in the web form turns it off.
- **Wallet cap:** for the first 24 hours no wallet may hold more than **2% of supply**. Separate from the anti-snipe fee decay at launch.
- `degenMode: true` (or asking for "degen mode" by name) starts the coin at a $2,500 market cap; a token *named* DEGEN does not enable it.
- Fee schedules never change retroactively: older tokens keep the schedule they launched with.

### Hook options

`bankrV4` carries the launch's own terms: `quoteAddress`, `feeRecipients` (a list whose shares add up to 10,000 bps, in place of `feeRecipient`; the first entry is the creator of record), `vestPercent`, `holderSharePercent`, `allocations`, `economics`, `startFdvUsd`, `startTime`, `metadataAdmin`, `options` and `devBuy`. A field left out takes the launchpad's default; a value outside the launchpad's range answers `400` naming the range. Extensions are approved on a confirm card in the Bankr app, so an API key can't send one (`403`).

**Review, then launch.** A simulation answers `coinTerms` and `resolvedHash`, plus `feeRecipients` and, with a dev buy, `devBuyMinOut`. Send them back as `bankrV4.expectedResolvedHash`, `bankrV4.expectedFeeRecipients` and `bankrV4.devBuy.minOut`: if the terms or a recipient changed, the launch answers `409` (`terms_changed` or `recipients_changed`) with the fresh values and sends nothing.

### Vesting endpoints

The vesting endpoints serve Hook, Doppler and Launch v3 launches:

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /token-launches/{tokenAddress}/vesting?beneficiary=0x…` | None | Schedule and position: `phase` (`cliff` \| `vesting` \| `complete`), `cliffEndsAt`, `vestingEndsAt`, `claimableAmount`, `lockedAmount`, `unlockedPercent`, and whether `beneficiary` is `eligible`. `404` for a non-Bankr token |
| `POST /token-launches/{tokenAddress}/vesting/build-claim` | None | Unsigned claim for an external wallet to send (body `{ "beneficiaryAddress": "0x…" }`); it pays only the vest's current recipient |
| `POST /token-launches/{tokenAddress}/vesting/claim` | Same as fee claims | Custodial claim from your Bankr wallet |
| `POST /token-launches/{tokenAddress}/vesting/build-transfer` | None | Unsigned transfer of the whole vest to another wallet, for an external wallet that is a vesting wallet's beneficiary |

A claim releases everything vested at the moment it mines. Agent: "How much of my MTK allocation has vested?", "Claim my vested MTK".

Hook coins launched from a Bankr wallet since 31 December 2026 hold the vest in a **vesting wallet**, whose beneficiary can hand the whole vest on, for good, in one transaction. A Bankr wallet does that with **Transfer vesting** on the token page at bankr.bot, never with an API key. Which older vests can be redirected is in [Transferring a vest](https://docs.bankr.bot/token-launching/overview#transferring-a-vest).

### Pairing the pool with another quote token

`GET /token-launches/quote-tokens?chain=<chain>` (public; also `bankr launch quotes --chain <chain> [--json]`) lists what a launch can pair with: the chain default first, then the Hook's own quote tokens, then on Base and Robinhood Chain the fixed allowlist and every tokenized stock Bankr can price there. Each entry names its `deployField`, and the response names the `provider`.

- **Send the entry's `address` in that field, together with the response's `provider`.** The API rejects a ticker; the CLI (`--quote <symbol|address>`) and the agent ("paired with TSLA") resolve symbols for you.
- Stocks can carry `illiquid: true` (CLI: `[thin liquidity]`) — the launch still goes through, the pool is just hard to trade. Allowlist entries carry `readiness`; cbHYPE and cbZEC wait on reviewed quote-token liquidity, and a pair that isn't `live` is refused with `409` rather than falling back to WETH.
- One pairing per launch; an arbitrary ERC-20 is never accepted, and partner deploys can't pair.
- cbHYPE and cbZEC are crypto wrappers, not stocks — they go in `pairedTokenAddress`. Stocks go in `pairedStockAddress`: Robinhood Stock Tokens on Robinhood Chain, Coinbase B20 equities on Base. Each allowlist address is valid only on its own chain (Base and Robinhood Chain BNKR are different contracts); `--quote BNKR` picks the right one for `--chain`.

```json
GET /token-launches/quote-tokens?chain=robinhood
→ { "chain": "robinhood", "provider": "bankr_v4", "quoteTokens": [ { "symbol": "WETH", "isDefault": true, "deployField": null, … }, { "symbol": "NVDA", "address": "0x…", "kind": "stock", "deployField": "pairedStockAddress", "illiquid": false, … } ] }

POST /token-launches/deploy
{ "tokenName": "Semis", "chain": "robinhood", "provider": "bankr_v4", "pairedStockAddress": "0x…" }
```

## Doppler launches (partner keys and earlier tokens)

Doppler pools charge the same **1.75% of volume all-in**, split differently: the creator gets **95% of a 0.7% pool fee (0.665%)**, an LP fee (0.285%) compounds as locked liquidity, Bankr's protocol fee takes 0.475%, the BNKR buyback 0.2375% and Doppler ~0.0875%. Creator fees accrue in the token and the quote token unless the launch opted into **quote-only fees** (`quoteOnlyFees: true`), whose fee entry lives on the hook contract's fees manager — Bankr's claim and transfer endpoints resolve it. A non-partner Doppler launch vests 15% like the Hook and caps every wallet at 2% of supply for its first **five minutes**; `degenMode` starts it at a $2,500 market cap. Org Partner Key launches never vest and can't pair the pool, and a partner deploy that asks for `degenMode` gets a `400`.

## Bankr Launch v3 (Elysium)

Elysium launches use Bankr Launch v3 (`provider: "bankr_v3"`), quoted in WHYPE; Arc launches and some Arbitrum ones used it before the Hook. A `bankr_v3` pick on a chain where v3 isn't open is refused with `400 LAUNCH_PROVIDER_UNAVAILABLE`; the deploy response's `provider` field says which provider served a launch.

**Economics:** one v3 pool at the 1% fee tier, LP fees split **creator 70% / Bankr 30%**, **1 billion** supply, no Bankr launch fee. **Vesting is off by default on the API and agent** (omit `vestPercent` for 0); the web launch form preselects 15%, which `GET /launch-v3/quotes` reports as `defaultVestPercent`.

On a v3 launch, options go in the deploy body's `launchV3` object (the agent takes them as plain fields):

| Field | Meaning |
|---|---|
| `vestPercent` | 0–50; omitted means **0** on the API and agent (the web form preselects 15); 15 = the standard 15% / 1 year / 30-day cliff |
| `devBuy: { amount }` | A buy in the quote token's units (WHYPE on Elysium), executed as the pool's first swap; `POST /launch-v3/dev-buy-quote` prices it |
| `holderSharePercent`, `holderMode` | Stream 1–100% of the creator fee leg to token holders, paid in `token`, `paired` (the quote) or `both` |
| `holderVestPercent` | Stream part of the vested slice to holders (needs `vestPercent`, `holderSharePercent` and a `token` or `both` holder mode) |
| `creatorFeeMode` | `quote` (default: Bankr's keeper converts the token-side fees into the quote, at most 5% price impact per fill), `both` (each leg in kind) or `token` |

- **Hook and Doppler options don't apply.** On a v3 launch the deploy API answers `400` to `bankrV4` and to `disableVesting`, `quoteOnlyFees` or `degenMode` set to `true`, and ignores `pairedTokenAddress` and `pairedStockAddress` (the agent rejects those five Doppler fields). Vesting is set with `vestPercent`, and the quote with `launchV3.quoteAddress` from `GET /launch-v3/quotes?chain=<chain>` — on Elysium that list is WHYPE only.
- **Fund gas and the dev buy up front.** A wallet that can't cover them is refused before signing, with the amounts.
- `GET /launch-v3/{tokenAddress}/fees?account=0x…` reads a v3 token's claimable fees.

**Writes come in pairs** — an unauthenticated builder that returns an unsigned transaction (sign it yourself: `/wallet/sign` + `/wallet/submit`, or any wallet) and a custodial route that needs a signed-in Bankr Console session:

| Builder (no auth) | Custodial (session) | Does |
|---|---|---|
| `POST /launch-v3/{token}/recipient/build` `{ account, newRecipient }` | `…/recipient/transfer` | Hands the fee recipient role to another address |
| `POST /launch-v3/{token}/operator/build` | `…/operator/grant` | Lets an operator claim on your behalf (payout stays yours) |
| `POST /launch-v3/{token}/holders/build-claim` | `…/holders/claim` | Holder-reward claim |
| `POST /launch-v3/{token}/fees/build-claim` | — | Creator fee claim |

The builders take no credential (an `X-API-Key` is simply ignored); the transaction signature authorizes the write. The custodial routes never read `X-API-Key`, so a key-only request gets `401`. From an API key, use the builder — or `POST /token-launches/{tokenAddress}/fees/claim` for fees. Both recipient paths answer `403` unless the signer is the current recipient and `400` when `newRecipient` already is. Claim accrued fees first if they should stay with the old address; the creator-vesting allocation stays with the recipient recorded at launch.

## Limits and eligibility

Every provider shares these; the gates run on every launch path (API, web, agent and social).

| Rule | Value |
|---|---|
| Launch quota | **3 counted launches per wallet per rolling 24 h** — Standard, Bankr Club, partner-organization and provisioned wallets alike |
| Rate | One deploy per minute per account, one in flight at a time |
| Simulations | 10 a minute, apart from the launch rate, and 20 per wallet per 24 h. They never consume a launch slot, but are refused once the wallet's 3 launches are used |
| Same token name | 3 per account per hour; 10 across all accounts per hour |
| Fee-recipient address | 20 launches per 24 h across all accounts |
| Per network (IP) | 10 successful non-partner API or web deploys per client IP per 24 h (`429` "Too many token deployments from this network") — the ceiling a single deploying host hits first, so pace deploys |
| Email-only wallet | Can't launch until 72 h old; linking an X, Farcaster or Telegram account lifts the wait |
| Region | Launches are geo-gated |
| Bankr Club gate | A runtime switch that may be on. When it is, a wallet without Bankr Club gets `403` "Token launches are available to Bankr Club members only."; partner deploys are exempt |
| Wallet age / minimum ETH | Runtime switches that may be on (24 h wallet age, a minimum native balance) — handle `TOKEN_LAUNCH_WALLET_TOO_NEW` and `TOKEN_LAUNCH_MIN_BALANCE_REQUIRED`. Arc's 0.5 USDC and Elysium's 0.01 HYPE minimums always apply |

- **Only launches that went out consume budget.** Quota is reserved just before metadata pinning; validation, recipient-resolution and pricing failures before that never cost a slot. A launch that may have been broadcast keeps its slot (and its name and fee-recipient allowance) — never assume a failed deploy was free.
- **A deploy request can time out while the launch completes.** Don't resubmit: while it runs, new deploys answer `429` "Deploy already in progress"; then check your recent launches.
- Partner deploys are exempt from the IP cap, the simulation cap, the per-account name cap and the region / wallet gates — not from the 3-per-24h quota.
- On X, repeatedly breaching the one-per-minute limit restricts the account for 24 hours (login, balances and withdrawals still work). For legitimate high-volume deploying, open a support ticket first.

| Response | Meaning | Do |
|---|---|---|
| `429` | A quota, rate, name, fee-recipient, lookup, IP, simulation or in-flight limit, named in `code` (e.g. `launch_quota_exceeded`, `deploy_burst_limit`, `deploy_in_flight_limit`) | Wait for `Retry-After` when it's sent, otherwise the window; don't retry into it |
| `403 TOKEN_LAUNCH_NOT_AVAILABLE` | Deliberately generic: a region block, or an email-only wallet inside its 72 h wait | Link X, Farcaster or Telegram if the wallet is email-only; otherwise treat as terminal |
| `403 TOKEN_LAUNCH_MIN_BALANCE_REQUIRED` | Below the chain's minimum native balance | Fund the wallet |
| `403 TOKEN_LAUNCH_WALLET_TOO_NEW` | The wallet is younger than the 24 h minimum (a runtime switch) | Wait it out, or launch from an older wallet |
| `403` Token launches are available to Bankr Club members only | The Club-only gate is on | Launch from a Bankr Club wallet |
| `403` Restricted API key | The key has a recipient allowlist and the fee recipient is neither the key's wallet nor on it | Use an allowed fee recipient |
| `400` `launch_gas` | The wallet can't pay a Bankr Hook launch's network fee; nothing was deployed | Add the chain's native token and launch again |
| `409` | Selected quote token not ready (cbHYPE / cbZEC), or a reviewed Hook launch's terms or recipients changed | Retry once it is `live`; review the fresh values and launch again |
| `503 TOKEN_LAUNCH_PRICE_UNAVAILABLE`, `TOKEN_LAUNCH_ELIGIBILITY_UNAVAILABLE`, `TOKEN_LAUNCH_MAINTENANCE` | Nothing was launched | Retry after ~60 s |

## After launch

- **Claim fees:** "Claim fees for my token MTK", `bankr fees` / `bankr fees claim <tokenAddress>`, or `POST /token-launches/{tokenAddress}/fees/claim` (auto-detects Doppler, Clanker, Launch v3 or the Bankr Hook). "Claim legacy Clanker fees" covers older tokens. On a Bankr Hook coin the agent also claims holder rewards, an extension payee's fees and every Hook coin's fees on a chain at once, and moves one fee recipient's share to a new wallet. `GET /token-launches/{tokenAddress}/fees` reads a Hook coin's claimable fees too (`source: "bankr_v4"`, no history).
- **Transfer fee rights (Doppler):** see [Transferring fees](https://docs.bankr.bot/token-launching/transferring-fees). Fees not yet claimed go to whoever is the beneficiary at claim time, so claim first; the vest stays where it is and moves only by [its own transfer](#vesting-endpoints).
- **Name and logo:** the fee recipient can set a Bankr-only display name and logo (Discover, the token page) from Bankr Console's token drawer or `PATCH /token-launches/{tokenAddress}/metadata` with `name` and/or `imageUri` (`null` clears). The on-chain name, symbol and launch metadata are immutable. Legacy Clanker tokens can still have their image and metadata updated through the agent.
- **Taking profit (Glidepath):** builders exit gradually with a **Glidepath** — a capped, AI-paced sell set up from the token page at [bankr.bot](https://bankr.bot) for Base and Robinhood Chain launches; a web feature, not a CLI/API action ([Glidepath docs](https://docs.bankr.bot/token-launching/glidepath)). On Base, Bankr may refuse to sell a token you earn fees on through its swap and order tools and point you to Glidepath instead; buying and transferring are never affected.
- **Raydium CPMM lock NFTs (Solana):** "claim my Raydium CPMM fees" claims the trading fees of a Raydium CPMM locked-liquidity position whose lock NFT the wallet holds. It covers that position only, not tokens launched through Bankr, which use the fee claim above.
