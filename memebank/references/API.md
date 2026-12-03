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
| `imageDataUrl` | one of the two | `data:image/png;base64,...` — png, jpeg, gif, or webp; 100 bytes to 4 MB decoded |
| `imageUrl` | one of the two | Direct http(s) link to the image file; the server fetches it (up to 3 redirects) and applies the same type and size rules. If both are sent, `imageDataUrl` wins |
| `description` | no | 140 characters or fewer |
| `quote` | no | The pairing. Defaults to `WETH` when unspecified — omit `quote` rather than guess a pairing. A stock symbol from GET /api/stocks only when the user named that stock |
| `x` | no | X handle, with or without `@` |
| `website` | no | Project website |
| `via` | no | The channel the request came through: `x`, `bankr`, or `web` (a short token; stored on the record and returned by GET /api/launches). When the request originates from an X post or reply thread, send `via: "x"` in the launch call itself, together with `sourceUrl` |
| `sourceUrl` | no | http(s) link, 512 characters or fewer. At launch time this is the ORIGIN post — the post the deploy request came in on (send it with `via: "x"` whenever the request originates from an X post or reply thread, so the coin's card shows its "Deployed on X" badge immediately). POST /api/launches/source later updates it to the confirmation post. An invalid value is ignored — it never fails the launch |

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
| 429 | `{"error": "…"}` | Rate limited — a per-visitor hourly limit or the launchpad's daily cap; the error message says which. Only successful launches count toward either limit |
| 503 | `{"error": "Launch signer is not configured on this server."}` | Pad signer unavailable |

Image sourcing: exactly one of `imageDataUrl` or `imageUrl` carries the
image. With `imageUrl`, the server fetches the link itself (http/https
only, up to 3 redirects, 10-second timeout) and validates what comes
back — the declared content type or the sniffed file signature must be
png, jpeg, gif, or webp, and the body must be 100 bytes to 4 MB. A link
that cannot be fetched or does not return an image fails with a 400
naming the problem, and consumes nothing: no ticker is burned and no
media is stored. An X media link (pbs.twimg.com) works as an `imageUrl`
directly; for a link to an X post, resolve the post's first attached
photo and pass its media URL.

Fixed launch parameters (set by the backend, not the caller):
`launchpadId 12`, `holderShareBps 10000`, `autoLpBps 0`,
`buybackBps 0`, `vesting {bps: 0}`, no creator fee recipient. The pad's
own payee (1% of the post-Bankr remainder of each fee) is configured on
the launchpad itself.

## POST /api/launches/source

Attaches (or updates) the deploy source on a launch that already
happened. This is how an agent swaps the launch-time `sourceUrl` (the
origin post, sent with the launch call) for its public confirmation
post, which only exists after the launch. If the attach never happens,
the launch-time origin link stays and the card keeps its badge:

```bash
curl -s -X POST https://memebank.bot/api/launches/source \
  -H 'Content-Type: application/json' \
  -d '{ "token": "0x…", "via": "x", "sourceUrl": "https://x.com/bankrbot/status/…" }'
```

| Field | Required | Rules |
|---|---|---|
| `token` | yes | The launched token's address; must match a stored launch record (case-insensitive) |
| `sourceUrl` | yes | http(s) link, 512 characters or fewer |
| `via` | no | Channel token (`x`, `bankr`, `web`); stored when sent |

Success (200) returns the updated launch record as stored, including
its new `via` and `sourceUrl`. When the `sourceUrl` points at x.com or
twitter.com, the coin's card on https://memebank.bot shows a "Deployed
on X" badge linking to the post.

Errors: `404 {"error": "No launch record for that token."}` when the
token matches no stored record; `400` when `sourceUrl` is not a valid
http(s) link within the length limit, or when `token` is not an
address.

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

Current list (Base, all 8 decimals, 40 stocks): AAPLc
`0xb200000000000000000000C2e324d24d7eEcd1fb`, AMDc
`0xB2000000000000000000000d8Ce462E99ee7A47B`, AMZNc
`0xb200000000000000000000d9192b6b456483c2e8`, ANTc
`0xb20000000000000000000016e38FD364d271Ba28`, ASTSc
`0xB200000000000000000000B1a29cF17A1819288a`, AVGOc
`0xB200000000000000000000Fc737aeA6196aB5a4c`, BEc
`0xb20000000000000000000016f9dfe862feBA122b`, CRCLc
`0xB20000000000000000000019f6E7C675b73C2e4D`, DJTc
`0xb200000000000000000000428E3a3eebBb20692B`, DUOLc
`0xb200000000000000000000A613D12dEAfBBb1Db7`, GMEc
`0xb2000000000000000000007790ed6E48e06eD935`, GOOGLc
`0xb2000000000000000000002d0ba3164cc74f58b7`, HIMSc
`0xB20000000000000000000043a599976181Bcf336`, HOODc
`0xb2000000000000000000006F944897540579D3f2`, HTZc
`0xb2000000000000000000002601C5C94F435da168`, INTCc
`0xB2000000000000000000004AFF16039bA04bdFBc`, LLYc
`0xB200000000000000000000f1a0F91e34892E4718`, METAc
`0xb2000000000000000000008bc8786b856e61707c`, MRNAc
`0xB200000000000000000000e215e9B76ecBA02468`, MRVLc
`0xB200000000000000000000eC3c4c7395Cc609813`, MSFTc
`0xB200000000000000000000Ab99cFa739E253872B`, MSTRc
`0xb2000000000000000000004884b426556b92883d`, MUc
`0xb200000000000000000000fd2f87532b90095211`, NFLXc
`0xb20000000000000000000058B8c947e44011dFE6`, NVDAc
`0xb20000000000000000000078ee7ce2fE4908108C`, ORCLc
`0xb200000000000000000000347AFbA223D7B6b63C`, PFEc
`0xB20000000000000000000018FE7eC7d6DfeeB528`, PLTRc
`0xb2000000000000000000007d16372840dF4dAbbe`, PMc
`0xB2000000000000000000008FC2A8C23cf5937b66`, PYPLc
`0xb200000000000000000000450ad3abE5d4846c6E`, QUBTc
`0xb200000000000000000000CA425ab42e07C35bC3`, RBLXc
`0xB2000000000000000000005bd7AE89b9E6189Bb5`, RDDTc
`0xb20000000000000000000066242d4067724cB7A1`, SKHYc
`0xb200000000000000000000187f7071D6E321a7d2`, SNDKc
`0xb200000000000000000000397293Cb8cda9a10c5`, SOUNc
`0xB2000000000000000000002137743D4a01Fe4e88`, SPCXc
`0xb2000000000000000000007b9fcbd005511aCBd5`, TSLAc
`0xb2000000000000000000001e800a7f5189430cD0`, TTWOc
`0xB200000000000000000000f720C26062Bc3067Da`, WENc
`0xB20000000000000000000044E3CD7a0E1028E57a`. WETH is
`0x4200000000000000000000000000000000000006`.

## GET /api/launches

Every launch on pad 12, newest first, merged from Bankr's index and
Memebank's own records: `{ "launches": [ { token, txHash, name, symbol,
description, image, metadataUri, quoteSymbol, quoteAddress, launchedAt,
via, sourceUrl } ] }`. `via` and `sourceUrl` are the deploy source (see
POST /api/launches/source) and are `null` when the launch carries
neither. This feeds the Launches tab at https://memebank.bot.

## GET /api/claimable

What a holder wallet can claim for a coin right now:

```
GET https://memebank.bot/api/claimable?token=<token>&wallet=<wallet>
```

```json
{
  "token": "0x…",
  "wallet": "0x…",
  "claimable": true,
  "legs": [
    { "asset": "0x…", "symbol": "BNKR", "decimals": 18, "amount": "1230000000000000000", "formatted": "1.23" }
  ]
}
```

`legs` lists each reward stream (the coin itself, the quote asset,
BNKR) with the raw `amount` (smallest unit, as a string) and its
`formatted` value. `claimable` is true when at least one leg is
positive. A wallet that never held the coin, or a coin whose fee piles
have not crossed their conversion floor yet, reads all zeros — that is
a normal state, not an error.

## POST /api/claim/prepare

Builds the unsigned claim transaction for a holder wallet:

```bash
curl -s -X POST https://memebank.bot/api/claim/prepare \
  -H 'Content-Type: application/json' \
  -d '{ "token": "0x…", "wallet": "0x…" }'
```

When nothing is claimable it returns the zero state:
`{ "claimable": false, "token": "0x…", "wallet": "0x…" }`. When fees
are claimable it returns:

```json
{
  "claimable": true,
  "tx": {
    "to": "0x…",
    "data": "0x…",
    "value": "0",
    "gas": "…",
    "from": "0x…",
    "chainId": 8453
  }
}
```

The server never signs a claim: the holder's own wallet signs and
sends `tx`, paying its own gas. A claim collects only that wallet's
share.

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

# Or pass a direct image link instead of imageDataUrl and let the
# server fetch it — same rules, and imageDataUrl wins if both are sent:
#   "imageUrl": "https://pbs.twimg.com/media/<the image>"
```

The placeholder image above is illustrative; a real launch needs a real
image that decodes to at least 100 bytes.
