# Sign and Submit API Reference

`POST /wallet/sign` and `POST /wallet/submit` are synchronous Wallet API endpoints. The first signs without broadcasting; the second signs and broadcasts a transaction you built. Request and response schemas are in the OpenAPI spec (`https://docs.bankr.bot/openapi/api.yaml`) and at [docs.bankr.bot/wallet-api/sign](https://docs.bankr.bot/wallet-api/sign) and [docs.bankr.bot/wallet-api/submit](https://docs.bankr.bot/wallet-api/submit). This page covers the behavior an integration has to handle.

Both endpoints need `walletApiEnabled` on a read-write key, and answer `403 Wallet API access not enabled` or `403 Read-only API key` otherwise. They also enforce the key's IP allowlist and share the Wallet API write limit of 10 requests per minute per IP. The old `/agent/sign` and `/agent/submit` endpoints are gone. From the CLI, use `bankr wallet sign` and `bankr wallet submit`.

## POST /wallet/sign

| `signatureType` | Payload field | Use it for |
|-----------------|---------------|------------|
| `personal_sign` | `message`, a non-empty string | Sign-in and ownership proofs |
| `eth_signTypedData_v4` | `typedData`: `domain`, `types`, `primaryType`, `message` | EIP-2612 permits and off-chain orders |
| `eth_signTransaction` | `transaction`, with the same fields as submit | A signed transaction you broadcast yourself |

```bash
curl -X POST "https://api.bankr.bot/wallet/sign" \
  -H "X-API-Key: $BANKR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"signatureType": "personal_sign", "message": "Sign in to MyApp\nNonce: abc123"}'
```

A success returns `{ "success": true, "signature", "signer", "signatureType" }`. A key with a recipient allowlist gets `403 Restricted API key` for `eth_signTransaction`, `eth_signTypedData_v4` and a `personal_sign` message of exactly 32 bytes (or `0x` + 64 hex), which some order protocols accept as an order signature, because none of them shows who it pays; other messages, such as logins, still sign. A 32-byte message and an order that buys a stock-bearing index are refused from sanctioned regions (`403` `INDEX_REGION_BLOCKED`); a stock auction fill still needs the location check at bankr.bot (`INDEX_REGION_VERIFY` or `INDEX_REGION_BLOCKED`).

### Wallet security settings apply

Signing is checked against the wallet's security settings (see [safety.md](safety.md)) before anything is signed, and the agent's `sign_data` follows the same rules:

- A **paused** wallet refuses every signature with `403 Wallet paused`.
- While **"Enable arbitrary contract calls"** is off, `eth_signTypedData_v4`, `eth_signTransaction` and a 32-byte `personal_sign` message answer `403 Arbitrary contract calls disabled`, or `403 MFA required` (`code: "MFA_REQUIRED"`) on an account without MFA, where the switch can't be on. Other messages, such as sign-ins, still sign.
- While **permitted recipients** is on, typed data signs only as a standard token permit or transfer authorization (ERC-2612, DAI-style or ERC-4494 `Permit`, Permit2 approvals and transfers but not witness transfers, EIP-3009) whose spender or recipient is the wallet or on the list. `eth_signTransaction`, a 32-byte message, exchange and NFT orders whatever their `receiver`, and all other typed data are refused because they don't show who they pay; plain messages still sign. These answer `403` with `errorCode` `RECIPIENT_NOT_PERMITTED` or `RECIPIENT_COOLDOWN`. Turn the list off to sign them ([docs](https://docs.bankr.bot/wallet-api/sign)).

As on submit, the pause and arbitrary-calls refusals carry no `errorCode`. A signature has no USD value, so the daily and per-transaction limits don't apply to it.

## POST /wallet/submit

```bash
curl -X POST "https://api.bankr.bot/wallet/submit" \
  -H "X-API-Key: $BANKR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "transaction": {
      "to": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "chainId": 8453,
      "value": "0",
      "data": "0xa9059cbb..."
    },
    "description": "Transfer USDC",
    "waitForConfirmation": true
  }'
```

- `transaction` needs `to` and `chainId`: 1 (Ethereum), 8453 (Base), 137 (Polygon), 130 (Unichain), 480 (World Chain), 42161 (Arbitrum), 56 (BNB Chain), 4663 (Robinhood Chain), 5042 (Arc) or 57073 (Ink). Optional fields are `value` (wei, as a decimal or `0x` hex string), `data`, `gas`, `gasPrice` and `nonce`. `maxFeePerGas` and `maxPriorityFeePerGas` are accepted but currently ignored; fees come from the network.
- `description` is a human-readable label stored with the transaction's activity record.
- **The wallet pays the gas.** Raw submissions aren't gas-sponsored, and a wallet short of native gas gets a `400` with `success: false` whose `error` message names the gas shortfall (there is no stable code for it).

### Confirmation and failures

- `waitForConfirmation` defaults to `true`. The call then waits for the receipt and returns `status: "success"` with `blockNumber` and `gasUsed`, which can take minutes on a congested chain. With `false` it returns `status: "pending"` right after broadcast, and you track the hash yourself.
- A transaction that mines but reverts answers **`400`** with `success: false`, `status: "reverted"` and the `transactionHash`. Its gas is spent.
- **Any failure body that carries a `transactionHash` was broadcast.** This endpoint takes no idempotency key, so look the hash up before resubmitting; a blind retry can execute twice.

### Wallet security settings apply

Raw submissions are checked against the wallet's security settings (see [safety.md](safety.md)), and a blocked one is rejected **before** anything is broadcast:

- The native `value` is priced in USD and checked against the **per-transaction** and **daily** limits, and a submitted transaction counts toward the rolling daily total.
- While the wallet's **permitted-recipients** list is on, every raw submission is refused (`RECIPIENT_NOT_PERMITTED`), because calldata can't show who it pays. Send tokens through `/wallet/transfer`, which checks the recipient, or turn the list off. Calldata with no native value counts as **$0** toward the limits.
- **"Enable arbitrary contract calls" must be on.** While it's off, `/wallet/submit` is blocked outright, and an account without MFA can't turn it on.

**A `403` comes back in one of two shapes, so handle both.** Key checks and the pause and arbitrary-calls switches run at the route, before the safety guard, and answer with a plain `error` and **no `errorCode`**:

| `error` | Cause |
|---------|-------|
| `Read-only API key` | The key can't submit transactions |
| `Restricted API key` | The **key** has `allowedRecipients` set, which blocks every raw submission. Use `/agent/prompt`, which enforces the key's allowlist |
| `Wallet paused` | All wallet transactions are paused in Security settings |
| `MFA required` | The account has no MFA, so contract calls stay off (the body also carries `code: "MFA_REQUIRED"`) |
| `Arbitrary contract calls disabled` | The arbitrary-contract-calls switch is off |

Everything the safety guard rejects carries a machine-readable `errorCode` alongside the user-facing `error`:

| `errorCode` | Meaning |
|-------------|---------|
| `PER_TX_LIMIT_EXCEEDED` | The transaction's USD value is above the per-transaction limit |
| `DAILY_LIMIT_EXCEEDED` | It would push rolling-24h outflow past the daily limit |
| `RECIPIENT_NOT_PERMITTED` | The permitted-recipients list is on, which refuses every raw submission |
| `PRICING_UNAVAILABLE` | USD pricing failed while a limit was enabled, so it failed closed |

Branch on `errorCode` where there is one, and don't read its absence as "not a security rejection": a paused wallet is a `403` with no code. Never branch on the message text.
