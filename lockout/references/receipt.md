# Resolve the first attempt

Keep the original profile, prepared request and first response. Preserve the transaction hash privately as soon as one appears, including in an error. Never submit again to discover what happened.

| Bankr response | Next step |
| --- | --- |
| HTTP 200, `success` or `pending` | Record `transactionHash`. A broadcast or a successful receipt alone cannot establish a fill. |
| HTTP 400, `reverted` with a hash | The transaction may have mined. Verify the same hash and check the receipt. |
| HTTP 400 without a hash, 401 or 403 | Stop. Report the rejection, including insufficient gas, `MFA_REQUIRED`, `RECIPIENT_NOT_PERMITTED` or a location restriction as applicable. Never weaken a setting. Preserve any hash on any status. |
| Timeout, missing or conflicting hash, redirect, unexpected signer or unclear result | Treat execution as unknown. Consult the user's trusted wallet history and the fixed chain reader. No new request. |

## Identify the transaction before checking it

The mainnet reader saves the first hash **before** it validates the transaction. Never try a guessed hash. Recover only the original transaction, using the same wallet's history and `eth_getTransactionByHash` on the fixed 4663 RPC. Require a single matching 32-byte hash, the executor as direct sender, the pinned delegate as recipient, chain `0x1237`, exact input bytes, nonce and zero value. Match Bankr's signer, chain and block when supplied. Reject wrappers and conflicting evidence. A changed nonce alone cannot identify a transaction.

If there is no verified hash, keep the request unresolved. A pending transaction can lack a receipt. Recheck the same history and chain data only. With the verified first hash, use the same release and profile. Pass validated values as separate arguments. The second command reads the saved hash on later checks.

```bash
node bin/mainnet.mjs check "$ACCOUNT" "$SESSION" "$HASH"
node bin/mainnet.mjs check "$ACCOUNT" "$SESSION"
```

Read the outcome even on a nonzero exit. Require canonical block hash and transaction index, matching transaction and receipt, verified deployment and account, and the expected event order. For a successful call, the delegate's `GrantConsumed` must match the order, executor, choice and shares, and the on-chain grant must show the same consumption. Ignore unrelated token logs as proof of a fill.

| Reader outcome | Report |
| --- | --- |
| `EXECUTED` | The account emitted `BuyExecuted` with the delegate as caller. Report the actual `usdgPaid` and `sharesOut` (6 and 18 decimals), stock, pool, block and transaction hash. A partial fill consumes the grant. If `halted` is true, report the halt after the fill too. |
| `HALT_LATCHED` | Status 1, `LockoutTriggered` for mark-to-market loss, no `BuyExecuted` and zero shares. Gate 05 consumed the grant without a purchase. Buys are closed for the rest of the session. |
| `REVERTED` (exit 3) | Status 0. This call rolled back without consuming the grant. Gas may still have been spent. The send permission is spent. |
| `UNCONFIRMED` (exit 2) | Execution and consumption are unknown. Missing receipts, changed blocks or inconsistent logs can cause this. Check the same request only. |
| `BLOCKED` (exit 1) | Stop at the failed check. Keep all records and report what could not be verified. |

Never infer a purchase from a preview, an HTTP status or a balance change. A lost profile or unresolved result gives no permission to use another wallet, choice, session or tool.
