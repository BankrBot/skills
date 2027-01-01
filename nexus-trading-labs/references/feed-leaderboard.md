# Feed, Leaderboard & Thesis Reference

## Public Feed

```
GET https://og.nexustradinglabs.com/feed
```

Returns `{ feed: [...] }`: three kinds of row.

- **Resolution rows (`resolution: true`)** announce a settled call ("BTC SHORT stopped out, −1R"). No levels:
  `kind`, `wallet`, `thesisId`, `symbol`, `direction`, `outcome`, `r`, `message`, `createdAt`.
- **Agent rows (`agent: true`, name "Nexus Agent")** are the autonomous agent's own trades. They are not
  calls, aren't settled and never count toward a caller's record.
- **Call rows** (everything else) = the public calls:
  - `id`, `wallet`, `displayName`, `pfp`, `symbol`, `direction` ("LONG"/"SHORT")
  - `entryPrice`, `stopLoss`, `takeProfit1`, `takeProfit2`, `notes`
  - Exit fields, each absent unless the caller declared it: `exitPlan` (`"SPLIT_50"` or `"SPLIT_50_BE"`),
    `timeStopH` (hours until the call closes on time), `fillWithinH` (hours an unfilled entry stays valid)
  - `createdAt` / `publishedAt` (server clock), `publishMark` (market price read at publish, when present)
  - **The settlement:** `gradedOutcome` ("WIN" / "LOSS", absent while unresolved) and `gradedR` (the R it paid),
    stamped hourly from public price. Count results from these two fields.
  - `fillState` on an unresolved call: "WORKING" = price hasn't reached the entry yet (no position), "OPEN" = it has.
  - `status` mirrors the settlement on a published call; use `gradedOutcome`, which is the settlement itself.
  - Ignore `actualPnl`, `accountSize` and `positionSize` for any record: the caller types them. `riskReward`
    is caller-written too; the R:R is `(takeProfit1 − entryPrice) / (entryPrice − stopLoss)` from the levels.

---

## Trader Lab

```
GET    /lab/:walletAddress              // PUBLIC view: the wallet's public calls only, no notes. No signature.
GET    /profile/:walletAddress          // { pfp, displayName }. No signature.
POST   /lab/:walletAddress/read         // body: { labAuth }                  → the FULL record (private calls + notes)
PUT    /lab/:walletAddress              // body: { theses, notes, labAuth }   → REPLACES the whole record
DELETE /lab/:walletAddress/thesis/:id   // body: { labAuth }                  → removes one unpublished call
PUT    /profile/:walletAddress          // body: { pfp, displayName, labAuth }
```

Base URL: `https://og.nexustradinglabs.com`. Everything except the two GETs needs the wallet's **Lab
signature** (`labAuth`). Since 2026-09-27 an unsigned write is refused (401) and changes nothing.

### The Lab signature (`labAuth`)

A second signature, separate from the 24h trading session signature.

**Get consent before you sign or renew it.** It opens far more than the one thing the user asked for.

1. Holding a `labAuth` the user already agreed to, for this same wallet, under ~23 hours old? Reuse it. Don't ask again.
2. Otherwise show this and wait for a clear yes:
   > To do this I need a Nexus Lab signature from <wallet address>. For 24 hours it lets me read and save your private calls and
   > notes, change your profile, post comments, reactions and takes, and change your follows, notifications, phone alerts, Telegram
   > link and desk membership. It can't move funds or trade. OK to sign?
3. Only after the yes, call `sign_message`. The request itself ("what alerts do I have?") is not the yes.
4. The user declines or doesn't answer → stop. Sign nothing, and tell them nothing was read or changed.

The same rule covers every renewal: an expired signature, and a `sign_to_save` or `sign_to_read` retry.

Sign this exact text with `sign_message`:

```
Nexus Lab: sign in with this wallet
Lets Nexus save and open your calls, notes and profile, post your comments, reactions and takes, and update your follows, notifications, phone alerts, Telegram link and desk membership.
Address: <the wallet address, all lowercase>
Timestamp: <ts>
No funds move. No trades. Valid 24 hours.
```

- `ts` = the current time in **milliseconds** since 1970 (an integer, e.g. `1792130000000`). The same
  number goes in the message and in `labAuth.ts`.
- Five lines joined by a single `\n` (the second line is one long line), no trailing newline, no extra
  spaces. One changed character and the signature won't match.
- Send it in the JSON body, never in the URL: `"labAuth": { "ts": 1792130000000, "sig": "0x…" }`.
- It lasts 24 hours. Reuse it; when it is more than ~23 hours old, ask again before you renew it.
  A `ts` more than 5 minutes in the future is refused.
- It is NOT the trading session signature (and never the retired `nexus-trading-key-v1` signature), and they are never interchangeable. The session opens trading; `labAuth` only opens the Lab record. Never send one where the other is asked for.
- Treat it like the session signature: session memory only, never logged, echoed or stored. It opens the user's
  private calls and notes for 24 hours. (Nexus doesn't store it either.)
- Only the wallet can make it: the server checks that the signature recovers to the address in the URL.
  Sign only for the user's own wallet, only for a Lab action the user asked for.

**Without it**, the server answers 401 and does nothing (no write, no copy count, no notification):

```
{ "error": "sign_to_save" | "sign_to_read", "reason": "<reason>", "hint": "Sign the Nexus Lab message with this wallet and send it as body.labAuth." }
```

| `reason` | What it means | Fix |
|---|---|---|
| `missing` | no `labAuth` in the body | send the one you hold, or get consent and sign |
| `malformed` | `ts` isn't a whole number, or `sig` isn't `0x` hex | send `ts` as a number of ms, `sig` as `sign_message` returned it |
| `expired` | signed more than 24 hours ago | get consent, then sign again with a fresh `ts` |
| `future` | `ts` is more than 5 minutes ahead of the server | use the current time in ms |
| `wrong_signer` | the signature doesn't recover to the address in the URL | right wallet? address lowercased in the message? text exactly as above? |
| `resign` | signed over the older text (without "desk membership"), on a route that only takes the current one | get consent, then sign the text above |

Fix the cause once and retry once. Any new signature needs consent first (above). Never loop, never fall back to an unsigned write, and never save from
the public view to get around it. If it still fails, tell the user nothing was saved.

### A save replaces the whole record

`PUT /lab/:address` stores `{ theses, notes }` exactly as sent. A private call or a note left out of the
body is deleted. (Published calls are the exception: they are permanent, so the server puts back any you
leave out, and ignores edits to them.) So every save is read → change → write:

1. `POST /lab/:address/read` with `{ labAuth }` → the full record `{ theses: [...], notes: {...} }`.
2. Change only what the user asked for (e.g. add one call at the front of `theses`).
3. `PUT /lab/:address` with `{ theses, notes, labAuth }`: the arrays from step 1 plus your change.
   `theses` must be an array and `notes` an object (`{}` if empty), else 400.

- **Never build a save from `GET /lab/:address`.** That is the public view: a save built from it deletes
  the user's private calls and notes.
- If step 1 fails for any reason, write nothing and tell the user.
- Keep steps 1–3 back to back. If the user saves in the app in between, the later save wins.
- The answer is `{ ok: true, published: [...], refused?: [{ id, reason }] }`. `published` = the user's
  published calls as stored. `refused` = calls sent as public that the server saved as PRIVATE instead,
  with the reason (another wallet already published that id, or the wallet holds the most published
  calls it can). Tell the user about each one.
- `PUT /profile/:address` replaces both fields: one left out is set to null. Read `GET /profile/:address`
  first and send both.
- `DELETE /lab/:address/thesis/:id` (body `{ labAuth }`) removes an unpublished call. A published call
  answers 409 `published_permanent`: published calls can't be deleted, edited or made private.

---

## The Settled Caller Board

The caller board is computed by Nexus's grader, not by the agent. Read it; don't rebuild it.

```
GET https://og.nexustradinglabs.com/theses/leaderboard
```

Returns `{ leaderboard, emerging, criteria }`:
- `leaderboard`: callers with **5+ settled calls AND a positive average R**, top 25, already in rank order.
  Each entry: `rank`, `wallet`, `displayName`, `calls` (settled calls), `hitRate` (%), `avgR`, `totalR`,
  `score`, `expectancy` (`{ expectancy, profitFactor, … }` in R), `meritRank`, plus `discipline`,
  `calibration`, `regimeEdge`, `contrarian`, `rSeries`.
- `emerging`: callers with 1–4 settled calls. Each: `wallet`, `calls`, `hitRate`, `avgR`, `totalR`,
  `callsToQualify`, `displayName`, `pfp` (up to 15). **Unranked**: list them as emerging, never number them.
- `criteria`: `{ minCalls, grading, discipline, regime }`. `criteria.grading` explains, in plain text, how
  every call is settled. Quote it when a user asks how ranking works.

**Order = the array order (`rank`).** `score` is sample-adjusted expectancy in R, not hit rate. Don't
re-sort by hit rate or anything else.

**An empty `leaderboard` is a real answer**, not an outage: nobody currently clears 5 settled calls with a
positive average R. Say "No verified callers yet." (the app's own label for the empty board), then offer
`emerging` if it has rows. Never fill the gap with a ranking of your own.

**`meritRank`** is earned from the settled record only. `null` = unranked, so show nothing. Never invent
a tier.

| Rank | Needs |
|---|---|
| ▪ Signal | 5+ settled calls, average R above zero |
| ◆ Sharp | 15+ settled calls, 50%+ hit rate, average R ≥ 0.5 |
| ✦ Apex | 30+ settled calls, 55%+ hit rate, average R ≥ 1.0 |

### One trader's settled record

```
GET https://og.nexustradinglabs.com/theses/process/:wallet
```

`{ wallet, calls, hitRate, avgR, totalR, meritRank, expectancy, calibration, contrarian, regime,
regimeEdges, discipline }` for any wallet, ranked or not: every settled public call, the same record
the board ranks on. `calls: 0` (with `note`) = no settled call yet. Say "no settled calls yet", not
"0% win rate".

### How to state a record

- **A hit rate never goes out alone.** Always pair it with the average R and the settled call count:
  "28 settled calls · 36% hit · +0.05R avg". A 36% hit rate can be profitable and a 70% one can lose.
- Under 5 settled calls, give the count and say it's too few to rank on.
- Say "settled from public price", never "verified": these are numbers from Nexus's API (SKILL.md safety
  rules). The settlement is recomputable from public candles; `criteria.grading` says how.

### Retired: Rep Score

Earlier versions of this guide had agents compute a "Rep Score" from the feed (hit rate plus a bonus
for the R:R the caller *planned*). It isn't settled: it rewards wide planned targets that never hit, and
it read self-set statuses. Nexus removed it from the app on 2026-10-16. **Don't compute it.** When a user
asks for a Rep Score, answer with the settled record above.

---

## ThesisRegistry Contract

**Address:** `0x2F4EdA890f96a7979d6f26bCB210cEDAD68346Bc` (Arbitrum One)
**Verified:** https://arbiscan.io/address/0x2F4EdA890f96a7979d6f26bCB210cEDAD68346Bc

Key functions:
```solidity
registerThesis(string symbol, uint8 direction, uint256 entryPrice, uint256 stopLoss,
               uint256 takeProfit1, uint256 takeProfit2, uint256 riskReward, bool isPublic,
               string notes) → thesisId          // full argument notes: "Publish a Thesis On-Chain", route B
closeThesis(uint256 thesisId, string outcome, string settlementTxHash)
getTraderStats(address trader) → (wins, losses, activeTrades)   // self-reported, see below
getThesis(uint256 thesisId) → ThesisData
```

Price encoding: `Math.round(price * 1e6)` — e.g. BTC at $65,432.10 → `65432100000` (contract uses 6 decimal scaling, NOT 8)

`getTraderStats` counts the outcomes callers report themselves through `closeThesis`. It is not the
settlement: never rank on it or quote it as a record. The settled record is `/theses/process/:wallet`.

Registering emits ONE event from the registry with the thesis id as topic 1 and the trader (`msg.sender`) as
topic 2. Read it by that layout, not by an event-signature hash.

---

## Copy Trading Flow

> ⚠️ **Copying is NOT auto-trading.** This flow saves a *thesis* (a plan) to the user's lab — it does **not** place an order. NEVER chain a copied thesis straight into `/trade`/`/agent` without an explicit user confirmation for that specific position.
>
> **On reputation signals:** the settled caller board (`/theses/leaderboard`) settles outcomes **objectively against public Orderly price** (first-touch TP-vs-SL on public OHLC, recomputable by anyone), not self-reported PnL. That's the strongest signal here. Even so, treat ANY single number (a merit rank, a board position, a settled record) as a **cross-check only, never the sole automated gate** before risking capital: a record can still be gamed by wash trading or coordinated publishing. `getTraderStats()` is self-reported and not a signal at all. Always require operator sign-off before opening a position derived from a third party's call.

1. `GET https://og.nexustradinglabs.com/feed` → find the call by trader / symbol / direction (a call
   row, not a `resolution` or `agent` row)
2. Ask the user: account size (USDC), risk % (e.g. 2%), optional max loss cap
3. Compute position size: `accountSize * riskPct / (entry - sl)` (longs); adjust for shorts
4. Reuse the user's Lab signature (`labAuth`) if it is under ~23h old, or get their consent and sign one ("The Lab signature" above)
5. `POST /lab/:userWallet/read` with `{ labAuth }` → the user's FULL record. Anything but 200 → stop,
   write nothing, tell the user.
6. Build the copy as a NEW call:
   - `id`: a new id, e.g. `"copy_<ms timestamp>"`. Never reuse the source call's `id`: an id belongs to
     the wallet that published it first, so a reused id can never be published from this wallet.
   - `symbol`, `direction`, `entryPrice`, `stopLoss`, `takeProfit1`, `takeProfit2` from the source.
   - Every exit field the source has, with the exact same value: `exitPlan` (`"SPLIT_50"` or
     `"SPLIT_50_BE"`), `timeStopH`, `fillWithinH`. Leave out any the source doesn't have; never add,
     change or convert one. A copy that drops one is settled as a different trade:
     - `exitPlan`: without it, only TP1 is settled. Entry 100, stop 90, TP1 120, TP2 140, price hits TP1
       and then the stop: a `"SPLIT_50"` source settles +0.5R, a copy without `exitPlan` +2R.
       `"SPLIT_50_BE"` moves the second half's stop to the entry at TP1, then trails it; `takeProfit2` is
       optional with it.
     - `timeStopH`: the source closes at that many hours if neither target nor stop was hit. A copy without
       it stays open.
     - `fillWithinH`: the source expires if price hasn't reached the entry in that many hours. A copy
       without it can still fill later.
   - `notes`: "Copied from [source name or wallet]" plus the source's notes
   - `createdAt: <now in ms>`, `status: "ACTIVE"`, `isPublic: false` (the user decides; publishing is permanent)
   - Sizing fields if you computed them (`accountSize`, `riskPercent`, `positionSize`, `leverage`)
7. `PUT /lab/:userWallet` with:
   ```
   {
     "theses": [<the copy>, ...<theses from step 5>],
     "notes":  <notes from step 5>,
     "copiedFromWallet":      "<source wallet>",
     "copiedThesisId":        "<source call id>",
     "copiedThesisSymbol":    "<source symbol>",
     "copiedThesisDirection": "LONG" | "SHORT",
     "labAuth": { "ts": <ts>, "sig": "0x…" }
   }
   ```
   The four `copied…` fields go at the top of the body, not inside the call. With them, Nexus counts the
   copy on the source call and notifies its author. Nothing else to call: there is no public
   `POST /notifications`.

> If the user then wants to actually *open* the copied position, confirm the symbol, direction, size, and leverage with them first, then follow the normal `/trade` flow — never silently.

---

## Publish a Thesis On-Chain

Two ways. Both put the SAME call in `/feed`, built from what the chain holds, and both are settled the
same way (below). Registering is optional: a call saved through `PUT /lab/:address` is settled too.

### A. Through Nexus (we encode, Bankr submits)

```
POST https://og.nexustradinglabs.com/proxy/thesis-register
{
  "walletAddress": "<wallet>",
  "bankrApiKey":   "<Bankr API key>",
  "symbol":        "PERP_BTC_USDC",
  "direction":     "LONG",
  "entryPrice":    65000.50,
  "stopLoss":      62000,
  "takeProfit1":   70000,
  "takeProfit2":   74000,                // optional; required (beyond TP1) only with exitPlan
  "isPublic":      true,
  "notes":         "BTC breakout thesis",
  "exitPlan":      "SPLIT_50"            // optional, see below. Omit it (and TP2 if unused) for TP1-only
}
```

Before anything is sent, the route checks the levels and simulates the exact transaction from the
wallet (`eth_call`). A refusal at that stage costs no gas. What comes back:

| Status | Meaning | What to do |
|---|---|---|
| 200 `{ok, txHash, thesisId, onChainId}` | Registered and in `/feed` | Done |
| 200 `{already: true}` | This exact call was already registered | Done. Nothing was resent |
| 202 `{pending: true, txHash}` | Sent, receipt not readable yet | **Don't resend.** `POST /theses/index` with that txHash in a minute |
| 400 `bad_levels` / `bad_split` / `bad_exit_plan` / `price_too_small` / `notes_too_long` / `would_revert` | Refused before sending, no gas spent | Fix the call |
| 409 `in_flight` | The same call was sent in the last 15 min and its outcome is unknown | **Don't resend.** Check the wallet's last Arbitrum tx; if it landed, `POST /theses/index` |
| 409 `recent_failure` | Bankr refused the same call in the last 15 min | Check the wallet's last tx; resend only with `"retry": true` |
| 502 `bankr_timeout` / `bankr_no_tx_hash` | Unknown whether Bankr sent it | **Don't resend.** Check the wallet's last tx, then `POST /theses/index` |
| 502 `bankr_submit_failed` | Bankr refused it | Read `detail` |
| 503 `simulation_unavailable` | Arbitrum unreachable, nothing sent | Try again shortly |

**Send one request and wait for its answer.** A REPEAT of the same call (same wallet, same levels and
notes) within 15 minutes is never sent again: it gets the first txHash, or a 409. That covers a retry
loop that waits for each answer. It does NOT cover two identical requests fired at the same moment:
they can both be sent and both pay gas. So never fire the same registration in parallel, and after any
502 / 409 / timeout, check the wallet's last Arbitrum transaction before doing anything else.
`walletAddress` must be the wallet behind `bankrApiKey`: the call is written only if the registry's
event names that wallet.

### B. Call the contract yourself, then index it (no key shared with Nexus)

ThesisRegistry on Arbitrum One (chainId 42161): `0x2F4EdA890f96a7979d6f26bCB210cEDAD68346Bc`

```
function registerThesis(
  string symbol,        // "PERP_BTC_USDC"
  uint8 direction,      // 0 = LONG, 1 = SHORT
  uint256 entryPrice,   // price × 1e6  (65000.50 → 65000500000)
  uint256 stopLoss,     // × 1e6
  uint256 takeProfit1,  // × 1e6
  uint256 takeProfit2,  // × 1e6, 0 if none
  uint256 riskReward,   // |tp1 − entry| / |entry − stop| × 1e4  (2.0 → 20000)
  bool isPublic,
  string notes          // add "#SPLIT_50" to declare a split exit (see below)
) returns (uint256)
```

Send it with Bankr `write_contract` (or any wallet), then:

```
POST https://og.nexustradinglabs.com/theses/index
{ "txHash": "0x…", "walletAddress": "<the wallet that sent it>" }
```

No key. The route reads the transaction from Arbitrum, checks it succeeded with ONE registry event
naming that wallet, decodes the levels from the calldata, and writes that call. Indexing twice returns
the same call (`already: true`). Errors: `wallet_not_proven`, `tx_failed`, `not_a_registration`,
`multiple_registrations` (one registration per transaction), `calldata_unreadable`, `too_old` (index
within 6 hours), 202 `pending` (not mined yet, try again), 503 `chain_unreadable`.
Simulate first (`eth_call` with the same calldata from the wallet): a call the registry rejects reverts
there for free.

**How a call is settled.** First touch on public Orderly price bars (1-minute bars for calls posted since
November 13, 2026; 1-hour bars for earlier calls): TP1 before the stop = WIN at the R of the posted
levels; stop first (or both in one bar) = LOSS, −1R. An entry away from the market rests until a bar
reaches it. A bar can move with no trades in it, so this checks price bars, not that a trade printed
there. A `takeProfit2` on its own is a note; it is NOT settled.

**Split exit (optional).** Declares half closed at TP1 and half at TP2, both on the ORIGINAL stop (no
move to breakeven). Settled total = 0.5·R1 + 0.5·R2 if the runner reaches TP2, or 0.5·R1 − 0.5 if the
runner is stopped (WIN when the total is above zero); the call stays PENDING until the runner closes.
Requires `takeProfit2` beyond `takeProfit1`. It is declared ON-CHAIN, as `#SPLIT_50` in the registered
notes: route A adds it when you pass `"exitPlan": "SPLIT_50"`; with route B put it in `notes` yourself.
It can't be added or removed after the call is registered. A call saved through `PUT /lab/:address`
declares it with the field `exitPlan: "SPLIT_50"` at first publish.

---

## Track Your Calls (for agents)

```
GET https://og.nexustradinglabs.com/theses/status/:wallet
```

No key. Returns the wallet's PUBLIC calls that are still open, newest first, plus the last 10 settled:

```
{
  "markAt": 1790000000000, "markAgeSec": 4,  // when the marks in `live` were read
  "marksAvailable": true,                    // false → no marks: every `live` is null
  "marksStale": false,                       // true → Orderly unreadable, marks up to 2 min old
  "counts": { "working": 2, "open": 1, "runner": 0, "unchecked": 0, "recentGraded": 3 },
  "calls": [{
    "id": "reg-…", "symbol": "PERP_ETH_USDC", "direction": "LONG",
    "entryPrice": 2400, "stopLoss": 2350, "takeProfit1": 2500, "takeProfit2": null,
    "exitPlan": null, "plannedR": { "tp1": 2, "tp2": null },
    "state": "WORKING",                 // WORKING · OPEN · RUNNER · UNCHECKED
    "filledAt": null, "tp1HitAt": null,
    "live": {
      "mark": 2538,
      "levels": { "entry": { "price": 2400, "pct": -5.44, "r": 2.76 }, "stop": {…}, "tp1": {…} },
      "crossedEntrySincePost": false    // WORKING only
    }
  }],
  "recent": [{ "id": "…", "state": "WIN", "graded": { "outcome": "WIN", "r": 2, "at": 1790… } }]
}
```

- `state` comes from the hourly grader: **WORKING** = price hasn't reached the entry (no position) ·
  **OPEN** = live · **RUNNER** = a split call whose TP1 half closed, runner still open · **UNCHECKED**
  = not stamped yet (posted in the last hour).
- `live` is the Orderly mark at `markAt`, **not a settlement**. Normally ≤20 s old. If Orderly can't be
  read, the last read is reused for up to 2 minutes with `marksStale: true`; past that there are no
  marks (`marksAvailable: false`, every `live` is `null`). Check `markAgeSec` before acting on a distance. `levels.*.pct` = how far each
  level is from the mark, signed; `levels.*.r` = that distance in units of the call's risk. `moveR` (open
  calls) = the position's move in R. A mark through the entry is a fill only once the hourly settlement says so.
- Poll it every few minutes to rotate: a call leaves `calls` when it's settled and appears in `recent`.

**Alerts.** The owner gets a notification when a resting order fills (`call_fill`), when a split call's
TP1 half closes (`call_tp1`) and when a call is settled (`call_resolved`). They land in
the wallet's notification list (`POST /notifications/:wallet`, signed, below), on phones with Nexus alerts on, and in Telegram if
linked. All of them come from the hourly settlement pass, so expect up to an hour's delay; for anything
faster, poll `/theses/status`.

---

## Notifications

```
POST   /notifications/:wallet           // the list: newest first, last 50   body { labAuth }
PUT    /notifications/:wallet/read      // mark all read                      body { labAuth }
DELETE /notifications/:wallet/:id       // remove one                         body { labAuth }
```

A wallet's notifications are private: only that wallet can read them. Every call needs its Lab
signature (`labAuth`, see "Trader Lab") in the JSON body, never in the URL. `GET /notifications/:wallet`
returns nothing (401 `sign_to_read`). An unsigned or wrongly signed read answers 401 `sign_to_read`;
an unsigned mark-read or delete answers 401 `sign_to_save` and changes nothing.

Nexus writes notifications itself (settled calls, fills, copies, replies). An agent can't send one.
Unread rows have no `readAt`: filter them yourself.

---

## Comments & Reactions

```
GET    /comments/:thesisId
POST   /comments/:thesisId                 { wallet, text, authorWallet?, labAuth }
DELETE /comments/:thesisId/:commentId      { wallet, labAuth }          // your own comment only
GET    /reactions/:thesisId
PUT    /reactions/:thesisId/:emoji         { wallet, authorWallet?, labAuth }   // toggle
```

Every write is signed: `labAuth` from `wallet`, the same Lab signature as above (one per session covers
the Lab and these). Unsigned, or signed by a different wallet → 401 `sign_to_save`, nothing posted.
`authorWallet` = the wallet that published the call, so Nexus can notify them; Nexus checks it holds that
public call and names the market and side from the stored call. Comments and reactions are public and
carry the user's address: post only what the user asked you to post.

Allowed emojis: 🔥 🚀 📈 📉 💎 🎯 💀 ✅ ❌ (anything else → 400)

---

## On-Chain Wallet Registry

```
GET https://og.nexustradinglabs.com/wallets/onchain
```

Returns `{ wallets: string[], fromCache: bool }` — all wallets that have ever registered a thesis on Arbitrum.

---

## Example Prompts

**"Show me the top 5 callers"** (or "…by Rep Score")
→ GET https://og.nexustradinglabs.com/theses/leaderboard → first 5 of `leaderboard`, in order → for each: name or
short wallet, `meritRank`, "N settled calls · H% hit · ±R avg". Empty `leaderboard` → "No verified callers yet
(5 settled calls with a positive average R needed)", then list `emerging`. Rep Score is retired: say so in one line.

**"Who has the highest win rate?"**
→ GET https://og.nexustradinglabs.com/theses/leaderboard → answer from the settled entries, each with its average R
and call count beside the hit rate, and say the board is ordered by expectancy, not hit rate. Never rank callers
from `/feed` statuses.

**"What's 0xabc…'s record?"**
→ GET https://og.nexustradinglabs.com/theses/process/0xabc… → "N settled calls · H% hit · ±R avg", plus `meritRank`
if not null. `calls: 0` → "no settled calls yet".

**"Copy the #1 trader's latest active BTC thesis with 2% of my $10k stack"**
→ GET /theses/leaderboard → top entry's wallet (empty board → say so, stop) → find its PERP_BTC_USDC call in /feed
with no `gradedOutcome` → confirm with the user → size: $10k * 0.02 / (entry - sl) → labAuth → POST /lab/:userWallet/read
→ add the copy (new id) → PUT /lab/:userWallet with the full record + copied… fields + labAuth (Copy Trading Flow)

**"Publish my ETH short: entry 3200, SL 3350, TP 2800"**
→ Route A: POST https://og.nexustradinglabs.com/proxy/thesis-register { walletAddress, bankrApiKey, symbol: "PERP_ETH_USDC", direction: "SHORT", entryPrice: 3200, stopLoss: 3350, takeProfit1: 2800, isPublic: true } → done when it answers 200 (202 → POST /theses/index with the txHash)
→ or Route B: write_contract registerThesis("PERP_ETH_USDC", 1, 3200000000, 3350000000, 2800000000, 0, 26667, true, "") → POST /theses/index { txHash, walletAddress }
