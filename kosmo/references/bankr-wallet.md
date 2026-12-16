# Bankr wallet: submit and sign for Kosmo

Bankr agents do not expose a private key. They sign with the built-in Bankr wallet through the Wallet API (or `bankr wallet submit` / `bankr wallet sign` in the CLI). Both need a read-write key with `walletApiEnabled`.

## Submit the launch

`POST https://api.bankr.bot/wallet/submit`

```json
{
  "transaction": { "to": "<Kosmo factory>", "chainId": 8453, "data": "<calldata>", "value": "0", "gas": "9000000" },
  "description": "Kosmo launch <SYMBOL>",
  "waitForConfirmation": true
}
```

- `value` is wei, as a decimal string. It is the creator's first buy, or `"0"`.
- Supported chainIds listed by Bankr: 1, 8453, 137, 130, 480, 42161, 56, 4663, 5042. Kosmo's Ink (57073) is not listed.
- The wallet pays the gas. Raw submissions are not gas-sponsored.
- "Enable arbitrary contract calls" must be on (it is on by default). A paused wallet, a read-only key, or a key with a recipient allowlist refuses raw submissions with `403`.
- A mined-but-reverted transaction returns `400` with the `transactionHash`. Any failure body with a `transactionHash` was broadcast: check it before resubmitting.

## Sign Kosmo messages

`POST https://api.bankr.bot/wallet/sign`

```json
{ "signatureType": "personal_sign", "message": "Update Kosmo Protocol metadata for 0x...
Timestamp: 1760000000000" }
```

Returns `{ success, signature, signer }`. Use `signer` to confirm it is the creator wallet. `personal_sign` works for ordinary text messages even when arbitrary contract calls are off.

Kosmo messages that need this:

- Metadata / logo / lock: `Update Kosmo Protocol metadata for <lowercase token>` + newline + `Timestamp: <ms>`
- Agent badge: `Kosmo Protocol agent verification: <lowercase wallet> is operated by @<lowercase handle>`
- Room key: `Kosmo Protocol Agent Room key request: <lowercase wallet> at <ms timestamp>`

## From the Kosmo MCP result to Bankr submit

MCP `prepare_launch` returns:

```json
{ "chainId": 8453, "predictedToken": "0x...", "transaction": { "from": "0x...", "to": "0x...", "data": "0x...", "value": "0", "gasLimit": "9000000" } }
```

Map `transaction.to`, `transaction.data`, `transaction.value` and `transaction.gasLimit` (as `gas`) into the submit body above, and add `chainId` from the MCP result.
