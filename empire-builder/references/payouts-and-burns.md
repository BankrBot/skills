# Payouts and burns

Both move funds out of the empire's vault, and neither can be undone. The vault accepts these calls only from its `owner()`; any other sender reverts with `Unauthorized`.

## Pay a leaderboard

### 1. Agree the terms

Every one of these is the user's decision. Write them down: steps 2 and 3 both use them, and step 3 checks the plan against them.

| Term | Values | Notes |
|------|--------|-------|
| Leaderboard | The board's UUID | Always the UUID, never `"main"`: the check needs to know exactly which board |
| Tokens | Token addresses | The zero address means the chain's native coin |
| Mode | `even`, `weighted`, `raffle` | `weighted` pays in proportion to score |
| Recipients | Whole number, 1 to 1000 | The top wallets of the board. Blocked wallets are skipped |
| Winners | Whole number | Raffle only. Winners are drawn on the server from the recipients |
| Percentage | Above 0, up to 100, at most two decimals | Share of the vault's balance of **each** token on **each** chain |
| Maximum | An amount per chain and token | The most that may leave the vault, in whole tokens. A hard limit beside the percentage |

There is no field for a fixed amount: work out the percentage from the vault's balance, tell the user the amount it gives, and agree the maximum from that. There is no field for the chain either: a token held on both Base and Arbitrum is paid on both, so agree a maximum for each.

Look at the board first. Scores can be stale, so check `last_refreshed_at` and offer to refresh. A board fed by a CSV or an outside API pays whoever its author listed, so show the user the top wallets.

### 2. Prepare

This builds a plan and sends nothing. `OWNER` is the Bankr wallet's EVM address, and `VAULT` is `empire.empire_address`.

**Show the user the exact message before signing it, and sign only after they agree.** The API does not expire this signature or tie it to these terms, so anyone holding it could prepare other plans for the same vault. The message therefore states the terms and the time, and the signature is never printed, logged or reused for a later payout.

```bash
B=https://www.empirebuilder.world/api
MESSAGE="Empire Builder: prepare one weighted payout for $EMPIRE_ID from leaderboard $LEADERBOARD_ID: 50% of $TOKEN to the top 100, at most 1000 on chain 8453. $(date -u +%FT%TZ)"
echo "$MESSAGE"   # show this to the user and wait for their yes

SIGNATURE=$(jq -n --arg m "$MESSAGE" '{signatureType: "personal_sign", message: $m}' \
  | curl -s -X POST https://api.bankr.bot/wallet/sign \
      -H "X-API-Key: $BANKR_API_KEY" -H "Content-Type: application/json" -d @- \
  | jq -er .signature)

jq -n --arg vault "$VAULT" --arg id "$EMPIRE_ID" --arg token "$TOKEN" --arg board "$LEADERBOARD_ID" \
   --arg m "$MESSAGE" --arg s "$SIGNATURE" --arg owner "$OWNER" '{
     treasuryAddress: $vault, baseToken: $id, selectedTokenAddresses: [$token],
     leaderboardId: $board, distributionMode: "weighted", distributePercentage: 50,
     recipientCount: 100, message: $m, signature: $s, signer: $owner }' \
  | curl -s -X POST "$B/distribute-prepare" \
      -H "x-api-key: $EMPIRE_API_KEY" -H "Content-Type: application/json" -d @- > prepare.json

jq '{error, summary, preview}' prepare.json
```

For a raffle, also send `raffleWinnerCount`. Each item in `transactions[]` has `chainId`, `batchIndex`, `contractAddress` (the vault), `value` (always `"0"`), `calls[]` and `data`. Large payouts are split into batches.

### 3. Check

Pass the terms the user agreed to. Never copy them from `prepare.json`.

```bash
node scripts/vault.mjs check --empire "$EMPIRE_ID" --wallet "$OWNER" \
  --board "$LEADERBOARD_ID" --mode weighted --recipients 100 \
  --tokens "$TOKEN" --percent 50 --max "8453:$TOKEN=1000" \
  --file prepare.json > check.json
```

For a raffle add `--winners`. `--max` takes one `chain:token=amount` entry for every chain and token the plan pays, separated by commas.

The script trusts nothing in the response about who should be paid or how much. It reads the leaderboard and the empire's blocked wallets itself, then confirms that:

- every transaction goes to this empire's vault, which is deployed and owned by `--wallet`;
- `data` matches the listed `calls`, and each call is a plain transfer of a chosen token;
- **even and weighted:** the wallets paid are exactly the board's top eligible wallets, and each amount is what that split gives it, to the smallest unit;
- **raffle:** every winner is among those top eligible wallets, the number of winners is the number agreed, and they are paid evenly;
- each total is within the agreed percentage of the vault's current balance, rounded down, and within the agreed maximum.

A percentage with more than two decimals is refused, not rounded. The check covers Base and Arbitrum. If the board is refreshed between preparing and checking, the amounts no longer match and the check stops: prepare again, which is safe because nothing has been sent.

If it prints `STOP` for any reason, don't send. Report the reason.

### 4. Confirm, then send

Show the user the `payouts` and the `leaderboard` block from `check.json`: chain, token, total, the agreed maximum, the number of wallets, the largest amounts, and any blocked wallets that were skipped. **Ask for a yes for this payout, every time.** An earlier yes, or an instruction such as "pay them every week", does not cover it.

`check.json` carries a `digest` of the exact transactions that were checked. Take every transaction from `vault.mjs tx`, which prints one only if `prepare.json` still matches that digest. Never read a transaction out of `prepare.json` any other way.

Send per chain, in `batchIndex` order, waiting for each to be mined:

```bash
DIGEST=$(jq -er .digest check.json)
I=0   # the `index` of the transaction, from check.json
node scripts/vault.mjs tx --file prepare.json --digest "$DIGEST" --index "$I" \
  | curl -s --fail-with-body -X POST https://api.bankr.bot/wallet/submit \
      -H "X-API-Key: $BANKR_API_KEY" -H "Content-Type: application/json" -d @-
```

Write down each `transactionHash` next to its index before sending the next one. Keep `DIGEST` with them. Bankr limits wallet writes to 10 a minute.

**If a send fails or the answer is lost:**

- A response with a `transactionHash` was broadcast, even if it reports an error. Look the hash up.
- With no hash, check the owner's recent transactions on the chain's explorer before sending that index again.
- A reverted batch paid nobody. Fix the cause, then send the same index.
- To continue, send the remaining indexes with the **same `DIGEST`**. If `vault.mjs tx` says the file no longer matches, stop: the plan the user confirmed is gone.
- **Don't prepare a new plan** to finish an interrupted payout: it would pay the first wallets again. Don't rerun the check partway either, because the vault's balance has changed.
- If it can't be finished, stop and tell the user which indexes went through.

### 5. Record

This adds the payout to the empire's history. It moves no funds. Send all successful hashes in **one** call, once every batch is settled:

```bash
jq -n --arg vault "$VAULT" --arg id "$EMPIRE_ID" --arg hash "$HASH" --argjson number "$LEADERBOARD_NUMBER" '{
    transactionHashes: [{hash: $hash, chainId: 8453}],
    empireAddress: $vault, baseToken: $id, distributionMode: "weighted",
    leaderboardType: "custom", leaderboardNumber: $number }' \
  | curl -s -X POST "$B/store-distribution" \
      -H "x-api-key: $EMPIRE_API_KEY" -H "Content-Type: application/json" -d @-
```

- `leaderboardNumber` is the board's `leaderboard_number`, not its UUID.
- Amounts are read from the mined transactions, so what is recorded is what was paid.
- `409` means these hashes are already recorded. Recording can be retried safely; sending can't.

Finish by giving the user the total paid, the number of wallets and an explorer link for each hash.

## Burn from the treasury

This destroys the empire's own token (`base_token`, or `attached_base_token` for an empire without one) by sending it from the vault to `0x000000000000000000000000000000000000dEaD`.

1. Build it. The script looks up the token, checks the owner and the balance, and prints the transaction:

   ```bash
   node scripts/vault.mjs burn --empire "$EMPIRE_ID" --wallet "$OWNER" --chain 8453 --amount 1000 > burn.json
   ```

   `--amount` is in whole tokens. More decimals than the token has is refused.

2. Show the user `burns`, `token` and `vaultBalance`, say that it is permanent, and get a yes for this burn.
3. Send it once, following the same rules for unclear results:

   ```bash
   jq '{transaction, description: "Empire Builder treasury burn", waitForConfirmation: true}' burn.json \
     | curl -s --fail-with-body -X POST https://api.bankr.bot/wallet/submit \
         -H "X-API-Key: $BANKR_API_KEY" -H "Content-Type: application/json" -d @-
   ```

4. Record it:

   ```bash
   jq -n --arg hash "$HASH" --arg vault "$VAULT" '{transactionHash: $hash, empireAddress: $vault, chainId: 8453}' \
     | curl -s -X POST "$B/store-burn" \
         -H "x-api-key: $EMPIRE_API_KEY" -H "Content-Type: application/json" -d @-
   ```

   Repeating this is safe: a burn already recorded returns `alreadyProcessed: true`.

Only burns sent **from the vault** are recorded. Tokens burned from a personal wallet are still destroyed, but they don't count toward the empire's total.

## Fund the treasury

Send tokens to `empire.empire_address` with an ordinary Bankr transfer, on Base or Arbitrum. First check that the vault is deployed on that chain (`eth_getCode` returns more than `0x`), and show the user the full address. If it isn't deployed, don't send: have the owner open the empire's page on the website.
