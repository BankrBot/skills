---
name: yuzu98
description: Operate a YUZU-98 ERC-6551 vault on Ink Sepolia through its Slot 3 time-limited AI session key. Check vault status, session-key expiry and the 3% daily loss-cap headroom, quote and run in-vault swaps across the 9 vetted markets, rebalance to target weights, claim epoch rewards, run the built-in Slot-4 strategy, manage the Slot-2 cash leg and claim NFT rewards. Session-key only, with no withdraw, transfer or ownership calls. Use when the user mentions YUZU-98, a Yuzu vault or unit, Slot 3, Slot 4, the AI Co-Pilot, or yuzu98.ink.
metadata:
  clawdbot:
    emoji: "🍊"
    homepage: "https://yuzu98.ink"
    requires:
      bins: ["node"]
      packages: ["viem@2.21.0"]
---

# yuzu98

Operate a YUZU-98 vault on **Ink Sepolia (chain 763373, testnet only)** with the vault's bound **Slot 3 AI session key**.

**Live today: Ink Sepolia testnet (`chainId: 763373`), deployment of Dec 27, 2026.** Every contract address in this skill is a Sepolia address. Ink Mainnet is upcoming and is not supported yet.

- App: https://yuzu98.ink/app?mode=sepolia
- Source: https://github.com/Yuzu-Heavy-Industries/yuzu98-skill

Two scripts:

- `node scripts/yuzu.mjs <command>`: status, swaps, rebalance, epoch claim. See `references/contracts-sepolia.md` and `references/workflows.md`.
- `node scripts/autonomy.mjs <command>`: read-only envelope, Slot-4 strategy, Slot-2 cash leg, NFT reward claims. See `references/vault-autonomy.md`.

**Deployment status:** `autonomy.mjs` targets the `feat/vault-autonomy-and-crt` contracts. The Sepolia contracts were redeployed from that branch on 2026-12-27 (commit 0539138). Every Slot-3 call is still simulated at pre-flight and is not sent if it reverts.

## What the key can and cannot do

This skill signs only with the bound, unexpired Slot 3 session key. It can:

- read balances, NAV, telemetry, quotes, epochs and venue state
- `executeTier1Swap` and `YuzuDistributor.claim`
- `executeSlot4Strategy` for the built-in RS-MOMENTUM ROM (zero bond, 0% run fee)
- `supplyToCashLeg` and `withdrawFromCashLeg`
- `claimExternalNftReward` for allowlisted relays, with `msg.value` 0

There is no withdraw, transfer, approve, ownership, guardian or key-binding call.

Owner actions are returned as **unsigned Tier 3 payloads** that this skill never signs: `SET_SLOT4_ROM`, `OWNER_CASH_LEG_EXIT`, `QUOTRONS_HARDWIRE`, `WIRED_ACTIVATE`.

## Hard rules for the agent

1. **Read-only and propose-only by default.** `autonomy.mjs` sends nothing unless `YUZU_SLOT3_KEY` or `YUZU_SESSION_KEY` is set. Never ask for, accept, paste, log or store the Hot Owner key, a seed phrase or a Cold Guardian key. Never put any key on a command line or in a file. If the user offers one, refuse.
2. **Check before you act.** Run `status` or `get_actionable_envelope` first. If the session key is unbound, expired or mismatched, stop and tell the owner to bind or renew it. Do not retry.
3. **Simulate first.** Run the `simulate_*` command (or `--dry-run`) and show the result. Only run `execute_*` after the user says yes to that exact plan.
4. **No signal, no trade.** `NO_SIGNAL` is a normal result. Do not force a transaction.
5. **Never seat or swap ROMs with Slot 3.** Use `propose_set_rom`. Never propose `address(0)`.
6. **Do not retry an owner exit.** On `OWNER_CASH_LEG_EXIT` (gutted unit or paused venue), hand the unsigned payload to the owner.
7. **Claim relays only.** Never work around `BLOCKED_SELECTOR`. WIRED `redeem()`, `burn()`, `setSkipNFT()` and every transfer or approval selector stay blocked.
8. **Respect the fences.** The 3% rolling loss budget, the 20% per-swap limit (F3), oracle freshness (F4), NAV slippage (F5), seed floor (F6) and UNBOLTED state (F7). The RAM Slot-2 cap is enforced by the script, so never bypass the script.
9. **Vetted markets only** for swaps: WETH, USDG, kBTC, wSPYx, wNVDAx, wAAPLx, wTSLAx, wSPCXx, wPLTRx.
10. **Testnet.** Mock feeds and a mock router. Say so when reporting results.
11. **Report exactly.** Give tx links, amounts, error codes and messages verbatim. A pending transaction is not a failed one; check the explorer before retrying.
12. Fund the session key with only a tiny amount of Ink Sepolia ETH for gas.

## Keys and environment

| Variable | Used by |
|---|---|
| `YUZU_SLOT3_KEY` | writes in both scripts (the bound Slot 3 session key, preferred) |
| `YUZU_SESSION_KEY` | fallback for the same key |
| `YUZU_VAULT_ID` | both (`yuzu.mjs` also accepts `YUZU_VAULT_ADDRESS`) |
| `YUZU_CASH_VENUE` | lending venue for the cash leg |
| `YUZU_RPC_URL` | optional, default `https://rpc-gel-sepolia.inkonchain.com` |

`autonomy.mjs` caps `maxPriorityFeePerGas` at 0.001 gwei and defaults `maxFeePerGas` to 0.002 gwei, raised only when the live base fee requires it.

## Commands

```
node scripts/yuzu.mjs status
node scripts/yuzu.mjs swap      --in USDG --out wNVDAx --amount 25 --dry-run
node scripts/yuzu.mjs rebalance --targets WETH:50,wNVDAx:30,USDG:20 --dry-run
node scripts/yuzu.mjs claim     --dry-run

node scripts/autonomy.mjs get_actionable_envelope   --unit 0 [--venue 0x..]
node scripts/autonomy.mjs simulate_slot4_strategy   --unit 0
node scripts/autonomy.mjs execute_slot4_strategy    --unit 0
node scripts/autonomy.mjs simulate_cash_leg         --unit 0 --venue 0x.. --op SUPPLY --asset 0x.. --amount <base units>
node scripts/autonomy.mjs execute_cash_leg          --unit 0 --venue 0x.. --op WITHDRAW --asset 0x.. --amount <shares>
node scripts/autonomy.mjs simulate_nft_reward_claim --unit 0 --relay SepoliaRewardDripper
node scripts/autonomy.mjs execute_nft_reward_claim  --unit 0 --relay SepoliaRewardDripper
node scripts/autonomy.mjs propose_set_rom           --unit 0
node scripts/autonomy.mjs propose_conversion        --unit 0 --kind hardwire --id 1
```

`autonomy.mjs` prints JSON. Exit codes: 0 ok, 1 usage, 4 refused or blocked, 8 runtime or RPC error. Tests: `node --test scripts/autonomy.test.mjs`.
