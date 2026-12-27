# Start a Strategy by Name (Paper or Dry Run)

Switch the user's agent onto one of Nexus's own strategies with one call. No settings to fill in, no trading key, no real
orders. Base URL: `https://og.nexustradinglabs.com`.

| | Paper | Dry run |
|---|---|---|
| What it does | makes simulated trades and keeps a record of them | runs a live agent's checks on real prices and the real order book, then stops before sending |
| Real orders | never | never |
| Record | yes: closed trades, after fees and funding | none: a log of what it would have done |
| Good for | seeing how the strategy does | seeing what would stop or allow a real trade |

**This can't go live.** These strategies run on Paper and Dry run only. If the user asks for live, say so and offer one of the
two. Never quietly start Paper in place of a live request, and never rebuild the strategy by hand to get around it.

---

## Start

```
POST /agent/<walletAddress>/start
{
  "strategy": "quiet_reclaim",    // its id or its short name
  "mode":     "paper",            // "paper" (default) or "dry run"
  "margin":   50,                 // optional, USD per trade: 10 to 1000
  "leverage": 3,                  // optional, whole number: 1 to 10
  "coins":    ["BTC", "ETH"],     // optional, only coins this strategy offers
  "session":  { … }               // the 24h trading session (SKILL.md, "CRITICAL")
}
```

- **Send only these fields.** Any other one is refused and nothing starts. Stops, targets and hold time are the strategy's own.
- Leave out what the user didn't say: the strategy's own size and coins are used. Never fill in a number for them.
- `margin` × `leverage` must be at least $50.
- One agent per wallet. Starting a strategy replaces the settings of a paper or dry run agent that holds no trade. If it is
  already running something else (`GET /agent/<walletAddress>` → `state.active`), tell the user before you replace it.

**Which strategy**
- Ids come from `GET /signals/story` → `board.rows[].axis`. Send `axis`, not `name`: the names there are full descriptions,
  and this route takes the id or the short name ("Quiet reclaim").
- The user picks. If they ask for "the best one", show the records first, losing strategies included: win rate beside the rate it
  needed, net, drawdown and number of trades. Then let them choose.
- Never call one proven, winning or an edge, and never say a past record will continue.

**Reply**

```
{ "ok": true, "message": "…", "state": { … },
  "started": { "strategy", "name", "runsAs", "coins", "margin", "leverage", "positionUsd", "exits", "fork", "changed" } }
```

Print `message` as it is, then `started.exits`. `positionUsd` is the size of each trade. `fork: true` = the user changed the size
or the coins, so it runs as their own version, with its own record.

```
Your version of Quiet reclaim is on, as a dry run: ETH, BTC, $150 a trade. No real orders.
Stop at 1.2× the 4h ATR (that is 1R). It closes at 1.5R. Closed after 168h at the latest.
```

**Refused.** Nothing was started. Every refusal has a plain `hint`: print it.

| `error` | Do |
|---|---|
| `unknown_strategy` 404, `which_strategy` 400, `strategy_required` 400 | offer names from `options` and ask. Never pick for the user |
| `strategy_stopped` 409 | that strategy no longer runs: offer another from `options` |
| `paper_and_dry_only` 409 | live isn't enabled for it: offer Paper or Dry run |
| `agent_is_live` 409 | their agent is trading real money. Never stop it yourself to make room: ask |
| `trade_open` 409 | the agent holds a trade: try again once it closes |
| `coin_not_offered` 400 | offer the coins in `coins` |
| `cant_run` 400, `unknown_field` 400, `bad_coins` 400 | fix the value it names, with the user |
| `kill_pending` 409 | a KILL is still closing a trade: wait a minute |
| `agent_unread` 503 | try once more in a minute |
| `session_required` 401 | sign a new session, retry once |
| `walletSig_required` 401 | the body had no `session`: add it. Never sign the old message instead |

No answer at all → read `GET /agent/<walletAddress>` before you send it again: it may have started.

---

## Check on it

```
GET /agent/<walletAddress>        // public, no signature
```

- `config.mode`: `PAPER` or `dry_run`. Print "Paper" or "Dry run", never the raw word. `config.read` = the strategy's id
  (missing on the two Basis fade setups and on an agent with the user's own settings).
- `state.active`: on or off. `state.stopping` = switching off.
- `state.current_position`: its open simulated trade (`symbol`, `direction`, `entry_price`, `pnl_percent`), or `null`.
  Always call it simulated.
- `state.skip_log[]`: up to 50 lines, newest first: `{ at, kind, coin, side, text, detail, pnl }`. `text` is a finished sentence.
  `kind: "skip"` = a trade it passed on, and why. On a dry run, `open`, `add`, `trim` and `close` = what it would have done.
  Empty = nothing logged yet, not a fault.

**Paper results:** `GET /agent/<walletAddress>/paper-costs` → `trades`, `netUsd` (after `feesUsd` and `fundingUsd`). Quote `netUsd`
with its trade count and say it is simulated. `trades` lower than `lifetimeTrades` = only the latest ones were counted: say so.

**Dry run results:** there is no record, so give no win rate or total. Show the log.

```
DRY RUN · Quiet reclaim · on · no real orders
14:05 UTC  Skipped ETH: <reason>
11:20 UTC  Would have opened BTC long
```

A dry run can't see the wallet's balance or its other positions: each trade is checked as if the account held only that trade's
margin. Say this if the user asks whether live would do the same.

---

## Switch, or stop

- **Between Paper and Dry run:** `POST /agent/<walletAddress>/bankr/mode` with `{ mode: "dry_run", session }` or
  `{ mode: "PAPER", session }`. Only the mode changes: strategy, size and coins stay. It works for the user's own settings too, not
  only a named strategy. If `state.current_position` isn't `null`, wait until that trade closes. Never send another mode here for
  a named strategy: live is refused.
- **Another size or other coins:** call `/start` again with everything the user wants, not only the change: what you leave out goes
  back to the strategy's own. If `coin_not_offered` names a delisted coin the user never picked, leave it out and send again.
- **Stop:** `DELETE /agent/<walletAddress>` with `{ session }`. Print `message`. A Paper or Dry run agent opens nothing new, lets
  an open simulated trade reach its own exit, then switches off.
- **Stop now:** `POST /agent/<walletAddress>/kill` with `{ session }`: closes the open simulated trade and switches off.
