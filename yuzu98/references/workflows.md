# yuzu98 workflows

Set once per shell:

```
export YUZU_VAULT_ID=1
export YUZU_SESSION_KEY=0x...   # the bound Slot 3 session key only, funded with tiny test ETH. Never a cold key.
```

The `--dry-run` forms need no key at all if you pass `--simulate-as <address>`, or use the bound key.

## 1. Vault status, session expiry, loss-cap headroom

```
node scripts/yuzu.mjs status
node scripts/yuzu.mjs status --json
```

Read `slot3.state`:

- `ok`: the key can trade; `secondsLeft` is the time to expiry.
- `unbound`: no key bound. Stop. The owner binds one in Boost & AI > Slot 3.
- `expired`: stop. The owner sets a new expiry.
- `mismatch`: `YUZU_SESSION_KEY` is not the bound key. Stop.

`lossCap.headroomBps` is how much of the 3% (300 bps) rolling budget is free. Trades are refused below 30 bps headroom (`--min-headroom-bps` to change). `holdings[].tradable` is the balance minus the locked seed floor; that is the most you can sell.

## 2. Quote and execute an in-vault swap

```
node scripts/yuzu.mjs quote --in USDG --out wNVDAx --amount 25
node scripts/yuzu.mjs swap  --in USDG --out wNVDAx --amount 25 --dry-run
node scripts/yuzu.mjs swap  --in USDG --out wNVDAx --amount 25
```

`--amount max` means the largest size that fits both `tradable` and 19.5% of Liquid NAV.

The swap command checks, in order: market vetted, vault live (not frozen, gutted or bolted), session key bound and unexpired and matching, amount within `tradable`, active route, under the F3 cap, loss-cap headroom. It then simulates the exact call on the node and refuses if slippage is over `--max-slippage-bps` (default 100) or the NAV drop including fees is over `--max-loss-bps` (default 50), or over the remaining headroom. Only then does it send. Every broadcast prints the Blockscout link and the amount received.

Exit 3 means the loss cap. Wait for it to drain; do not split the trade to get around it.

## 3. Rebalance to target weights

```
node scripts/yuzu.mjs rebalance --targets WETH:50,wNVDAx:30,USDG:20 --dry-run
node scripts/yuzu.mjs rebalance --targets WETH:50,wNVDAx:30,USDG:20
```

Weights must sum to 100. Anything held but not listed is treated as 0% and sold down (it warns). The plan sells the most overweight asset that has tradable balance and buys the most underweight one, up to `--max-steps` (default 6) swaps, each capped at 19.5% of NAV, skipping drift smaller than `--min-usd` (default 1). If there is no direct route it goes through USDG or WETH as two swaps.

`--dry-run` puts all steps in one simulated block so each sees the previous step's state, and prints the combined NAV change. When executing, each step re-reads the vault and re-simulates before sending, and the run stops at the first failure, reporting which steps already went through.

## 4. Autocompound and epoch claims

```
node scripts/yuzu.mjs claim --dry-run
node scripts/yuzu.mjs claim
node scripts/yuzu.mjs claim --epoch 2
```

`YuzuDistributor.claim` is permissionless and pays WETH and $YUZU straight into the vault. If the owner has set a reward payout asset, the vault swaps the WETH into it inside the claim, so that is the autocompound. Only closed epochs with weight for this unit can be claimed; while the current epoch is open the command reports nothing to claim. A session key cannot turn autocompound on or off.

## 5. NFT Bay claims (Quotrons / WIRED relay, 0% fee)

The deployed vault accepts the owner or the live session key for `claimExternalNftReward`, through allowlisted relays only. Use `autonomy.mjs`, simulate first, and execute only after the user approves:

```
node scripts/autonomy.mjs simulate_nft_reward_claim --unit 0 --relay SepoliaRewardDripper
node scripts/autonomy.mjs execute_nft_reward_claim  --unit 0 --relay SepoliaRewardDripper
```

`yuzu.mjs claim --nft-bay` does not send this call: it exits 9 and points to `autonomy.mjs`.

## Failure playbook

| Exit | Meaning | What to do |
|---|---|---|
| 2 | key unbound, expired or wrong | stop, tell the owner |
| 3 | loss cap | wait, report headroom |
| 4 | a fence or slippage limit | smaller amount, or different pair |
| 5 | session key out of gas | tell the user to send it test ETH |
| 6 | simulation reverted | report the message; common cause is a stale mock feed |
| 7 | vault frozen, gutted or bolted | stop, tell the owner |
| 8 | RPC trouble | retry once, or set `YUZU_RPC_URL` to the fallback |
| 9 | `yuzu.mjs` does not do this | NFT Bay claims: use `autonomy.mjs`. Anything else: do not look for another way |
