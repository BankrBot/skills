# Account and market reads

Use only HTTPS at `lockout.exchange`. Send no credentials. Check HTTP 200 and structured results. Reject redirects, duplicate parameters, missing fields, RPC errors and inconsistent identities. Use fixed routes and validated inputs. Keep each block number with its own observation. If a response lacks a timestamp, give the UTC observation time separately.

## Choose a v2 account

All reads here use Robinhood Chain `4663` and factory `0x0d0Ec8F1FcE3b6c24dF96EaE6e321d170be90Ca2`. The `v1` in the HTTP path is the API version.

| User request | Public GET on `https://lockout.exchange` |
| --- | --- |
| Listed stocks, no account | `/api/v1/markets?factory=0x0d0Ec8F1FcE3b6c24dF96EaE6e321d170be90Ca2` |
| Account rules and holdings | `/api/v1/accounts/{account}?version=v2` |
| Pools and feeds for this account | `/api/v1/markets?account={account}&version=v2` |

Substitute only the requested nonzero 20-byte account address, with `0x` and 40 hex digits. Reject invalid mixed-case checksums. Never substitute a wallet, a default account or another version. Require `chainId=4663`, `version="v2"`, the exact factory and, for account reads, the same `account`. Match addresses by bytes. Factory results have `feedScope="FACTORY"` and cannot show session permissions.

Report `sessionId`, `sealed`, `halted`, `sessionBroken`, `sessionTradeCount` against `rules.maxTradesPerSession` (zero cap means no count limit), tracked USDG, positions, loss and cost headroom, `buyRestrictions` and the bell (`unlockAt`). Times are Unix seconds. Compare the chain `timestamp` with the bell and `cooldownUntil`. A seal can remain after the bell. No new buy can pass at or after the bell. Headroom alone never guarantees a fill.

Match the intended token to `assets[].stock` and the pool to that row's `pools[].poolRef` (32 bytes). Ask if the symbol is ambiguous. Distinguish the session feed from the factory feed. A listing says nothing about investment quality.

## Quote or simulate

A [custom MCP connection](https://docs.bankr.bot/agent/advanced/) is separate from the skill. Use `https://lockout.exchange/mcp`, HTTP, authentication **None**. Without it, including on X, Farcaster and in group chats, stay with REST when available. Do not invent a quote.

Check `tools/list` for these six read-only tools. Scope this workflow to the last five. The first reads unrelated accounts.

| Tool | Arguments |
| --- | --- |
| `arena_status` | No account selector. Skip it. |
| `account_status` | `account` and `version: "v2"` |
| `markets` | Same pair for account markets, or `factory` alone for the v2 list |
| `quote` | The pair plus `stock` address, `side` (`buy` or `sell`) and `amount` |
| `preview_buy` | The pair plus `stock` and `usdgIn`. Preserve any specified `poolRef` and `minSharesOut`. |
| `preview_sell` | The pair plus `stock` and `sharesIn`. Preserve any specified `poolRef` and `minUsdgOut`. |

Use positive amount strings. A decimal point selects display units. An integer string selects raw units. `"1.0"` USDG is `"1000000"` raw. `"1"` means one millionth of a USDG. `"0.001"` share is `"1000000000000000"` raw. Buy inputs and sell minimums use 6 decimals, sell inputs and buy minimums 18. Ask about ambiguous units. Reject signs, exponents, rounding and excess precision.

Quote the same side and amount first. Read `structuredContent` only after ruling out `isError` and protocol errors. Check the identity, stock and block. Keep the requested amount with the quote and inspect each pool's verdict. For previews, check `requestedInput`, `poolRef` and `minOut`. Identify any automatically selected pool or floor. Never apply these defaults to a grant.

Require `simulated=true` and `txHash=null` on each quote row and on the preview. These test the account's agent path. They prove neither executor authority nor a trade.

| Preview | What to tell the user |
| --- | --- |
| `EXECUTED` | Give simulated paid and received amounts and any halt after the fill. |
| `REJECTED_REVERT` | Give `gateIndex`, `errorName` and the affected stock when available. At gate 05, `MarkUnavailable` means a missing price for a registered feed. `UnpricedHolding` means a holding has no session feed while a live feed is required. |
| `REJECTED_HALT_LATCHED` | Gate 05 would halt buys on the loss limit without buying shares. The preview changes nothing. After an actual latch, gate 03 rejects further buys until the bell. |

Agent trades require a seal, a live feed and a positive price band. Agent sells can still fail those checks during a halt. A sell preview cannot authorize a sale through One buy.
