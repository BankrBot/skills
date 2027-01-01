# Bankr Skill — Agent Module (drop-in)

> Add this to the Nexus Bankr skill. It lets a user deploy, fund, control, and kill
> a non-custodial autonomous trading agent by chat. LIVE on `https://og.nexustradinglabs.com`.
> All endpoints shipped + smoke-tested (2026-06-02). Companion to `bankr-agent-spec.md`.

## What it is (tell the user)
"Nexus can run an autonomous trading strategy on your account. It hunts funding-rate +
open-interest edges 24/7 inside hard limits you set. It uses an **order-only key —
it can trade but never withdraw your funds.** Starts in risk-free PAPER mode; you
flip it live when you trust it."

## Auth model
- **Every mutation requires the trading `session`** (SKILL.md, "CRITICAL": `GET /v2/session/new` → sign its
  `message` → `{session, issued, expires, sig}`) — including PAPER. Agent control (activate, mode, config,
  deactivate, kill, webhooks) changes account state, so the server checks the session was signed by the agent's
  own wallet; otherwise `401 session_required`. Pass it in the JSON body, never a query string. Only
  `GET /agent/{addr}` is public (read-only). One session lasts 24 hours: reuse it, mint a new one when it expires.
- **ASSISTED / AUTONOMOUS** (live) trade with the wallet's registered trading key (random, `read,trading`, 30 days;
  it can never withdraw). No key → `409 key_required` (expired → `409 key_expired`): run the Registration Flow
  (`POST /v2/key/bankr-register`), then retry. The agent opens nothing whose max hold runs past the key's expiry,
  and nothing at all without `maxHoldHours`: always set it on a live config.
- **AUTONOMOUS** also needs `confirm: "GO LIVE"` — ALWAYS get an explicit yes from the user before sending it —
  and the going-live challenge: `GET /auth/challenge?wallet={addr}&action=agent.activate` (activate) or
  `action=agent.mode` (mode) → `sign_message({message: challenge})` → add `nonce` + `v2Sig` to the body. Raising
  `capitalPerTrade` or `leverage` on an AUTONOMOUS agent needs the same with `action=agent.config`. 120 s, single
  use: fetch it after the user's yes, right before the call.

## Config — the full control surface (all of this is user-set)

Pass any of these in the `config` object on `activate`; omitted fields use the
default. Everything is tunable later via the same call or `/bankr/mode`.

**Strategy — `signalMode`** (how funding + OI combine):
| Mode | Behavior | Tier |
|---|---|---|
| `CONFLUENCE` *(default)* | funding extreme **AND** OI-divergence must agree — strictest, best trades | free |
| `FUNDING_ONLY` | fade funding extremes only | free |
| `OI_ONLY` | OI-divergence only | free |
| `MOMENTUM` | trade **with** a price move > threshold (trend-follow) | **PRO** |
| `MEAN_REVERSION` | **fade** a price move > threshold (buy dip / sell rip) | **PRO** |

> `MOMENTUM` / `MEAN_REVERSION` require **Nexus PRO**. If the user isn't PRO, tell
> them those are PRO strategies and default to `CONFLUENCE`. Don't push a PRO mode
> as if it's free.

**Signal sensitivity:** `fundingThreshold` (%, default 0.01), `oiChangeThreshold`
(% min OI move to count, default 0), `priceChangeThreshold` (% move for
MOMENTUM/MEAN_REVERSION, default 0.5).

**Market regime filter — `respectRegime`** (boolean, default `false`, opt-in): when
`true`, the agent skips NEW entries that fight a strong market tape — it won't go
**LONG in a broad RISK-OFF** regime or **SHORT in a broad RISK-ON** regime. It never
flips direction or touches an open position; it only suppresses a fresh entry. Good
for users who don't want to fade a strong trend. Set via config, e.g.
`{respectRegime:true}`. Suggest testing in PAPER first.
> Example: "only trade with the market, skip counter-trend entries" → `{respectRegime:true}`.

**Risk & execution:** `symbols` (watchlist, e.g. `["PERP_BTC_USDC","PERP_ETH_USDC"]`),
`leverage`, `capitalPerTrade` (margin per trade), `tpPercent`, `slPercent`,
`maxHoldHours`, `maxTradesPerDay`, `maxDailyLossUsdc`.

**Example prompts → config:**
- "run my agent in mean-reversion mode on ETH, $40/trade at 3x" →
  `{signalMode:"MEAN_REVERSION", symbols:["PERP_ETH_USDC"], capitalPerTrade:40, leverage:3}` *(PRO)*
- "deploy paper, confluence, BTC + SOL, tighter funding threshold 0.02%" →
  `{signalMode:"CONFLUENCE", symbols:["PERP_BTC_USDC","PERP_SOL_USDC"], fundingThreshold:0.02}`
- "make it funding-only and cap me at 5 trades a day" →
  `{signalMode:"FUNDING_ONLY", maxTradesPerDay:5}`
- "switch my agent to momentum" → PRO check first, else CONFLUENCE.
- "only trade with the regime" → `{respectRegime:true}`.

## Strategy presets (one-line deploys)

> The strategies on Nexus's public /proof page are not these presets. To start one of those by its name (Paper or Dry run by
> call; Assisted or Live through the /proof copy sheet), use references/strategy-start.md.

Curated configs the user can name directly. Apply the preset's `config` on
`activate`/`mode`, keeping the user's chosen mode (default PAPER — presets do NOT set
mode). PRO presets need Nexus PRO (PRO-check first; else suggest a free preset).
Scale `capitalPerTrade` down if free collateral is low (capital guardrail below).

| Preset | `config` | Tier |
|---|---|---|
| **Funding Harvester** *(conservative)* | `{signalMode:"CONFLUENCE", symbols:["PERP_BTC_USDC"], leverage:3, capitalPerTrade:30, tpPercent:1.2, slPercent:0.6, maxHoldHours:6, maxTradesPerDay:6, maxDailyLossUsdc:10, fundingThreshold:0.015}` | free |
| **Blue-Chip Confluence** *(balanced)* | `{signalMode:"CONFLUENCE", symbols:["PERP_BTC_USDC","PERP_ETH_USDC"], leverage:5, capitalPerTrade:40, tpPercent:1.5, slPercent:0.75, maxHoldHours:4, maxTradesPerDay:8, maxDailyLossUsdc:12}` | free |
| **OI Divergence Hunter** *(balanced)* | `{signalMode:"OI_ONLY", symbols:["PERP_BTC_USDC","PERP_ETH_USDC"], leverage:5, capitalPerTrade:40, tpPercent:1.5, slPercent:0.8, maxHoldHours:4, maxTradesPerDay:8, maxDailyLossUsdc:12, oiChangeThreshold:0.5}` | free |
| **Funding Scalper** *(aggressive)* | `{signalMode:"FUNDING_ONLY", symbols:["PERP_BTC_USDC","PERP_ETH_USDC","PERP_SOL_USDC"], leverage:8, capitalPerTrade:30, tpPercent:0.8, slPercent:0.5, maxHoldHours:2, maxTradesPerDay:14, maxDailyLossUsdc:12, fundingThreshold:0.008}` | free |
| **Momentum Rider** *(PRO · trend)* | `{signalMode:"MOMENTUM", symbols:["PERP_BTC_USDC","PERP_ETH_USDC","PERP_SOL_USDC"], leverage:8, capitalPerTrade:40, tpPercent:2, slPercent:1, maxHoldHours:4, maxTradesPerDay:10, maxDailyLossUsdc:15, priceChangeThreshold:0.6}` | **PRO** |
| **Mean Reversion Fade** *(PRO · fade)* | `{signalMode:"MEAN_REVERSION", symbols:["PERP_BTC_USDC","PERP_ETH_USDC"], leverage:6, capitalPerTrade:30, tpPercent:1.5, slPercent:1, maxHoldHours:3, maxTradesPerDay:10, maxDailyLossUsdc:12, priceChangeThreshold:0.7}` | **PRO** |

> "deploy the Funding Scalper preset in paper" → `activate {mode:"PAPER", config:{…Funding Scalper…}}`.
> "load Mean Reversion Fade and go live" → PRO-check → confirm GO LIVE → `mode {mode:"AUTONOMOUS", confirm:"GO LIVE", session, nonce, v2Sig, …}` after applying the preset config. Combine a preset with `respectRegime:true` for a trend-aware version.

## Intents → calls

**⚠️ AUTH: every agent MUTATION below requires the trading `session` in the JSON body** — including PAPER
activate/mode and config changes. The server rejects it (`401 session_required`) unless the agent's own wallet
signed it. NEVER pass it in a query string. Only `GET /agent/{addr}` is public. Reuse the session you hold. Calls
marked ⚡ also need the going-live challenge (`nonce`, `v2Sig`).

| User says | Call |
|---|---|
| "Deploy my agent (paper) on BTC, $30/trade 5x" | `POST /agent/{addr}/bankr/activate` `{mode:"PAPER", config:{symbols:["PERP_BTC_USDC"],capitalPerTrade:30,leverage:5}, session}` |
| "Arm it in assisted mode" | `POST /agent/{addr}/bankr/activate` `{mode:"ASSISTED", session}` |
| "Make it live / go autonomous" | confirm first → ⚡ `POST /agent/{addr}/bankr/mode` `{mode:"AUTONOMOUS", confirm:"GO LIVE", session, nonce, v2Sig}` (challenge `agent.mode`) |
| "Pause my agent" | `POST /agent/{addr}/bankr/mode` `{mode:"ASSISTED", session}` |
| "Set it back to paper" | `POST /agent/{addr}/bankr/mode` `{mode:"PAPER", session}` |
| "Change to $20/trade at 3x" | `PUT /agent/{addr}/config` `{config:{capitalPerTrade:20,leverage:3}, session}` (⚡ challenge `agent.config` only if AUTONOMOUS and either number goes up) |
| "Deploy the Blue-Chip Confluence preset (paper)" | `POST /agent/{addr}/bankr/activate` `{mode:"PAPER", config:{…preset…}, session}` (see Strategy presets) |
| "Turn on the market regime filter" | `POST /agent/{addr}/bankr/activate` `{mode:<current>, config:{respectRegime:true}, session}` |
| "Run Quiet reclaim on paper" / any Nexus strategy by name | `POST /agent/{addr}/start` `{strategy, mode:"paper", session}` (references/strategy-start.md) |
| "Start Quiet reclaim as a dry run" (a strategy the agent isn't on yet) | `POST /agent/{addr}/start` `{strategy, mode:"dry run", session}` (references/strategy-start.md). Settings left out use the strategy's own |
| "Switch my agent to dry run" / "do a dry run" with an agent already set up, named strategy or own settings | wait until `state.current_position` is `null`, then `POST /agent/{addr}/bankr/mode` `{mode:"dry_run", session}`. Coins, margin and leverage stay. Never `/start` here: it resets whatever you leave out |
| "Tell me when BTC hits 60k" | a price alert, not the agent: references/price-alerts.md |
| "How's my agent?" | `GET /agent/{addr}` → format `state` (public read, no sig) |
| "Fund my agent $50" | `POST /deposit/prepare` `{wallet, amount:50, accountId}` → sign+submit, then suggest capital (below) |
| "Stop my agent" | `DELETE /agent/{addr}` `{session}` (⚠️ warn: leaves an open position unmanaged — offer KILL) |
| "Kill it / close everything" | `POST /agent/{addr}/kill` `{session}` (no challenge: stopping stays one call) |
| "Top Nexus agents" | `GET /agents/leaderboard` |
| "Is the record real?" | `GET /agents/ledger` (SHA-256 root + on-chain anchor) |

## Capital guardrail (avoid Orderly −1101 "margin insufficient")
`capitalPerTrade` is the margin per trade. Keep a buffer below free collateral:
```
suggestedCapital = floor(freeCollateral * 0.6)
```
Read balance via `POST /balance` `{walletAddress, session}` (never put the session in a query string — it's a
credential that can leak into logs/proxies until it expires). Never set `capitalPerTrade` above
~60% of free collateral, or live entries will margin-reject. State it:
"With $52 free, I'd run ~$30/trade so margin keeps a buffer."

## Status formatter (from `GET /agent/{addr}` → `state`)
Say what the position is from `config.mode`: simulated (Paper), hypothetical (Dry run), real once confirmed (Assisted, Live), or
unverified. Rules and empty states: references/strategy-start.md → "Check on it".
```
🟢 {mode} · {active ? "ON" : "OFF"}
{current_position ? "in {dir} {symbol} @ {entry}, {pnl_percent}%" : "flat — waiting on a confluence signal"}
{trades_today}/{maxTradesPerDay} trades today · daily P&L {daily_pnl}
```

## Response copy
- **Activated (paper):** "✅ Agent deployed in PAPER on {symbols} — ${cap}/trade, {lev}x,
  TP +{tp}% / SL −{sl}%. Simulated, zero risk. Say 'go live' when you're convinced."
- **Before live:** "⚠️ This trades real funds within your limits. The key is order-only —
  it can never withdraw. Reply GO LIVE to confirm." → then send `confirm:"GO LIVE"`.
- **Killed:** "🛑 Agent killed — position closed, key removed, deactivated. Re-deploy anytime."

## Safety rules (non-negotiable)
1. Never send `mode:"AUTONOMOUS"` without an explicit user "go live".
2. Default every deploy to PAPER unless the user clearly asks for live.
3. KILL always works and needs no confirmation — it's the safety verb.
4. If `DELETE` (stop) is requested while a position is open, warn it leaves the
   position unmanaged and offer KILL instead.
5. Always remind: the agent's key is **order-only — it cannot withdraw funds.**
