# Strategy Records Reference

Nexus runs every one of its trading strategies on paper, in public, and shows the whole record. This is the same
data as `https://trade.nexustradinglabs.com/proof`. No key, no signature.

```
GET https://og.nexustradinglabs.com/signals/story
```

## Rules

- **Show the whole record.** All five for each strategy: win rate beside the rate it needed, expectancy in R, net,
  drawdown, trades. Never a win rate or a net on its own.
- **Losing strategies are part of the answer.** Asked for "the best" or "what's winning", show the top ones, then the
  worst ones, how many are up and down, and `luck.line`. Never show winners only.
- **It is paper.** $100 risked on each trade, after taker fees and funding. Slippage is not in these numbers.
- **Say how many are live.** `live: true` = open for real money. If none are, say "none is live with real money".
- Never call one proven, profitable, an edge, or a reason to trade, and never say a past record will continue.
- Never add strategies up into a portfolio return: several often hold the same trade.

## Fields

`board.rows[]` = one per strategy. `board.yardsticks[]` = comparison runs, such as `coin_flip` (random entries): show
them apart, never as strategies.

| To show | Read |
|---|---|
| Name | `name` (`axis` is the id) |
| State | `status` ("running" / "stopped"), `live` |
| Win rate | `rate`: "44% won · needed 40%". The needed rate is its break-even. Keep them together |
| Expectancy in R | `sort.all / closed / 100` (1R = the $100 risked) |
| Net | `all.usd` (also `d7.usd`, `d30.usd`) |
| Drawdown | `drawdown.usd`: the deepest fall of its running total from its own high |
| Trades | `closed`, with `since` and `days` |
| Each side | `sides[]`: finished lines for longs and shorts |
| Left out | `leftOut`: print it when it isn't null |

- `rate` without a percentage ("too few to say", "none closed yet") → print those words, and no expectancy. The net
  still shows, with its trade count.
- `unread: true` → "record unread right now". Never "no trades".
- `luck.line` → print it word for word: it says how often luck alone does as well as the best one.
- The top-level `unread` and `gaps` say what is missing. Print them when they aren't empty.

```javascript
const s = await (await fetch("https://og.nexustradinglabs.com/signals/story")).json()
const record = (r) => {
  if (r.unread) return `${r.name}: record unread right now`
  if (!r.closed) return `${r.name}: ${r.rate}`
  const R = r.sort.all / r.closed / 100
  const exp = /^\d+% won/.test(r.rate) ? `${R < 0 ? "−" : "+"}${Math.abs(R).toFixed(2)}R a trade` : null
  return [r.name, r.rate, exp, `net ${r.all.usd}`, `drawdown ${r.drawdown?.usd ?? "—"}`, `${r.closed} ${r.closed === 1 ? "trade" : "trades"}`, r.leftOut]
    .filter(Boolean).join(" · ")
}
const all = s.board.rows, counted = all.filter(r => !r.unread && r.closed > 0)
const byNet = [...counted].sort((a, b) => b.sort.all - a.sort.all)
const up = counted.filter(r => r.sort.all > 0).length, down = counted.filter(r => r.sort.all < 0).length
const live = all.filter(r => r.live).length
```

```
NEXUS STRATEGIES · on paper, $100 risked a trade, after fees and funding (slippage not included)
35 strategies · 15 up · 17 down · 3 with no closed trade · none is live with real money

TOP
• OI builds into a flat tape, range break followed · 61% won · needed 42% · +0.50R a trade · net +$1,149 · drawdown −$436 · 23 trades
BOTTOM
• Funding and basis disagree: follow the basis · 29% won · needed 41% · −0.30R a trade · net −$1,227 · drawdown −$1,377 · 41 trades

Luck check: 32 break-even strategies would still have a best one near +$1,150. Ours shows +$1,149. Luck does that well 52% of the time.
Every record: https://trade.nexustradinglabs.com/proof
```

The sample shows one row each way: list as many as the user wants, the same number from the top and the bottom.

## One strategy, trade by trade

```
GET https://og.nexustradinglabs.com/signals/paper-run/<axis>
```

`<axis>` comes from `board.rows[].axis`. Returns `count`, `wins`, `exits` (`target`, `stop`, `time`, `other`), `open`
(its open paper trade, or `null`) and `trades[]` (`coin`, `side`, `openedAt`, `closedAt`, `entry`, `exit`, `outcome`, `r`).

- `r` here is the price move only, before fees and funding. Never add these up: use the record above for the result.
- `windowed: true` = `trades` holds only the latest ones; `count` is the whole record.
- An open paper trade is a fact about the strategy, never a trade to copy.
- Page to link: `https://trade.nexustradinglabs.com/proof/paper/<axis>`
