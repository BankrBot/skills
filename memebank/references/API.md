# Memebank API — reference

Base URL: `https://memebank.bot`. All endpoints are public; the caller
needs no wallet, API key, or gas. Launches are built by the Memebank
backend with `@bankr/launch-sdk` on Bankr launchpad 12 (Base) and signed
by the pad's signer wallet.

## POST /api/launch

Deploys one meme coin and returns it once the transaction is mined.

Request body (JSON):

| Field | Required | Rules |
|---|---|---|
| `name` | yes | 1–64 characters |
| `ticker` | yes | 1–12 characters, letters and numbers only; uppercased server-side |
| `imageDataUrl` | yes | `data:image/png;base64,...` — png, jpeg, gif, or webp; 100 bytes to 4 MB decoded |
| `description` | no | 140 characters or fewer |
| `quote` | no | `WETH` (default) or a stock symbol from GET /api/stocks |
| `x` | no | X handle, with or without `@` |
| `website` | no | Project website |

Success (200):

```json
{
  "ok": true,
  "token": "0x…",
  "txHash": "0x…",
  "poolId": "0x…",
  "explorer": "https://basescan.org/tx/0x…",
  "tokenExplorer": "https://basescan.org/token/0x…",
  "quoteSymbol": "WETH",
  "metadataUri": "https://memebank.bot/media/<id>/metadata.json"
}
```

Errors are JSON with an `error` message:

| Status | Body | Meaning |
|---|---|---|
| 400 | `{"error": "…"}` | Validation failed; the message names the field |
| 409 | `{"error": "$SCAT is on cooldown until …", "freesAt": "<ISO time>", "lastLaunchAt": "<ISO time>", "token": "0x…"}` | Ticker launched within the last 24 hours |
| 413 | `{"error": "Body too large."}` | Request over 10 MB |
| 503 | `{"error": "Launch signer is not configured on this server."}` | Pad signer unavailable |

Fixed launch parameters (set by the backend, not the caller):
`launchpadId 12`, `holderShareBps 10000`, `autoLpBps 0`,
`buybackBps 0`, `vesting {bps: 0}`, no creator fee recipient. The pad's
own payee (1% of the post-Bankr remainder of each fee) is configured on
the launchpad itself.

## GET /api/ticker/:ticker

```json
{ "available": true }
```

or, while on cooldown:

```json
{
  "available": false,
  "freesAt": "2026-12-04T04:21:04.741Z",
  "lastLaunchAt": "2026-12-03T04:21:04.741Z",
  "token": "0xeD31E9a6336fA9B52f31eD886fDED35f2090CE55"
}
```

The cooldown is 24 hours from a successful launch, pad-wide,
case-insensitive. Failed launches do not consume a ticker.

## GET /api/stocks

The tokenized stocks a launch can pair against:

```json
{ "stocks": [ { "symbol": "ANTc", "name": "…", "address": "0x…" } ] }
```

Current list (Base, all 8 decimals): ANTc
`0xb20000000000000000000016e38FD364d271Ba28`, NVDAc
`0xb20000000000000000000078ee7ce2fE4908108C`, AAPLc
`0xb200000000000000000000C2e324d24d7eEcd1fb`, GOOGLc
`0xb2000000000000000000002d0ba3164cc74f58b7`, METAc
`0xb2000000000000000000008bc8786b856e61707c`, AMZNc
`0xb200000000000000000000d9192b6b456483c2e8`, SPCXc
`0xb2000000000000000000007b9fcbd005511acbd5`, MUc
`0xb200000000000000000000fd2f87532b90095211`. WETH is
`0x4200000000000000000000000000000000000006`.

## GET /api/launches

Every launch on pad 12, newest first, merged from Bankr's index and
Memebank's own records: `{ "launches": [ { token, txHash, name, symbol,
description, image, metadataUri, quoteSymbol, quoteAddress, launchedAt } ] }`.
This feeds the Launches tab at https://memebank.bot.

## Worked example

```bash
curl -s https://memebank.bot/api/ticker/SCAT
# {"available":true}

curl -s -X POST https://memebank.bot/api/launch \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "Sad Cat",
    "ticker": "SCAT",
    "description": "he is sad",
    "imageDataUrl": "data:image/png;base64,<base64 of the real image>",
    "quote": "WETH"
  }'
# {"ok":true,"token":"0x…","txHash":"0x…","tokenExplorer":"https://basescan.org/token/0x…", …}
```

The placeholder image above is illustrative; a real launch needs a real
image that decodes to at least 100 bytes.
