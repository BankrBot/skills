# Payouts and burns

Both move funds out of the empire's vault, and neither can be undone. The vault accepts these calls only from its `owner()`; any other sender reverts with `Unauthorized`.

## Pay a leaderboard

### 1. Agree the terms

| Field | Values | Notes |
|-------|--------|-------|
| `leaderboardId` | A board's UUID | Prefer the UUID. `"main"` lets the server pick the empire's default board |
| `selectedTokenAddresses` | Token addresses | The zero address means the chain's native coin |
| `distributionMode` | `even`, `weighted`, `raffle` | `weighted` pays in proportion to score |
| `distributePercentage` | Above 0, up to 100 | Share of the vault's balance of **each** token on **each** chain. Defaults to 100, so always send it |
| `recipientCount` | Whole number | Top wallets on the board. Capped at 250 for `"main"` and 1000 for a UUID |
| `raffleWinnerCount` | Whole number | Raffle only. Winners are drawn on the server from the top `recipientCount` |

There is no field for a fixed amount. Work out the percentage from the vault's balance, and tell the user the amount it gives. There is no field for the chain either: a token held on both Base and Arbitrum is paid on both. Say so before preparing.

Look at the board first. Scores can be stale, so check `last_refreshed_at` and offer to refresh. A board fed by a CSV or an outside API pays whoever its author listed, so show the user the top wallets.

### 2. Prepare

This builds a plan and sends nothing. `OWNER` is the Bankr wallet's EVM address, and `VAULT` is `empire.empire_address`.

```bash
B=https://www.empirebuilder.world/api
MESSAGE="Empire Builder: prepare payout for $EMPIRE_ID, 50% of $TOKEN, at $(date -u +%FT%TZ)"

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

Each item in `transactions[]` has `chainId`, `batchIndex`, `contractAddress` (the vault), `value` (always `"0"`), `calls[]` and `data`. Large payouts are split into batches.

### 3. Check

Pass the terms the user agreed to, not values copied from the response:

```bash
node scripts/vault.mjs check --empire "$EMPIRE_ID" --wallet "$OWNER" \
  --tokens "$TOKEN" --percent 50 --max-recipients 100 --file prepare.json
```

For a raffle, pass the number of winners as `--max-recipients`. The script confirms that:

- every transaction goes to this empire's vault, which is deployed and owned by `--wallet`;
- `data` matches the listed `calls`, and each call is a plain transfer of a chosen token;
- every wallet paid is in the response's recipient list, once per token, and there are no more than agreed;
- each total is within the agreed percentage of the vault's current balance.

It can't judge whether the board itself is fair; that is the user's call. It covers Base and Arbitrum. If it prints `STOP` for any reason, don't send: report the reason.

### 4. Confirm, then send

Show the user the `payouts` from the script: chain, token, total, number of wallets and the largest amounts. Send only after a clear yes.

Send per chain, in `batchIndex` order, waiting for each to be mined:

```bash
I=0   # position in transactions[]
jq --argjson i "$I" '.transactions[$i] | {
    transaction: {to: .contractAddress, chainId, value: "0", data},
    description: "Empire Builder payout, batch \(.batchIndex)",
    waitForConfirmation: true }' prepare.json \
  | curl -s -X POST https://api.bankr.bot/wallet/submit \
      -H "X-API-Key: $BANKR_API_KEY" -H "Content-Type: application/json" -d @-
```

Write down each `transactionHash` next to its position before sending the next one. Bankr limits wallet writes to 10 a minute.

**If a send fails or the answer is lost:**

- A response with a `transactionHash` was broadcast, even if it reports an error. Look the hash up.
- With no hash, check the owner's recent transactions on the chain's explorer before sending that batch again.
- A reverted batch paid nobody. Fix the cause, then send the same batch.
- Continue with the batches left in `prepare.json`. **Don't prepare a new plan**: it would pay the first wallets again. Don't rerun the check partway either, because the vault's balance has changed.
- If it can't be finished, stop and tell the user which batches went through.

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

- `leaderboardNumber` is the board's `leaderboard_number`, not its UUID. If you prepared with `"main"`, send `leaderboardType: "main"` and `leaderboardNumber: 0`.
- Amounts are read from the mined transactions, so what is recorded is what was paid.
- `409` means these hashes are already recorded. Recording can be retried safely; sending can't.

Finish by giving the user the total paid, the number of wallets and an explorer link for each hash.

## Burn from the treasury

This destroys the empire's own token (`base_token`, or `attached_base_token` for an empire without one) by sending it from the vault to `0x000000000000000000000000000000000000dEaD`.

1. Build it. The script looks up the token, checks the owner and the balance, and prints the transaction:

   ```bash
   node scripts/vault.mjs burn --empire "$EMPIRE_ID" --wallet "$OWNER" --chain 8453 --amount 1000 > burn.json
   ```

   `--amount` is in whole tokens.

2. Show the user `burns`, `token` and `vaultBalance`, say that it is permanent, and get a clear yes.
3. Send it once, following the same rules for unclear results:

   ```bash
   jq '{transaction, description: "Empire Builder treasury burn", waitForConfirmation: true}' burn.json \
     | curl -s -X POST https://api.bankr.bot/wallet/submit \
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
