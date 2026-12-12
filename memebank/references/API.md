# Memebank API — reference

Base URL: `https://memebank.bot`. All endpoints are public; the caller
needs no wallet, API key, or gas. Launches are built by the Memebank
backend with `@bankr/launch-sdk` on Bankr launchpad 12 (Base) or
launchpad 5 (Robinhood Chain) and signed by the pads' signer wallet.
Most endpoints take a `chain` parameter, `base` (the default) or
`robinhood`.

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
| `chain` | no | `base` (default) or `robinhood`. Send `robinhood` when the user named Robinhood Chain; omit or send `base` otherwise. An unknown value fails with a 400 |
| `quote` | no | The pairing. Defaults to `WETH` when unspecified — omit `quote` rather than guess a pairing. A stock symbol from GET /api/stocks (for the launch's chain) only when the user named that stock |
| `x` | no | X handle, with or without `@` |
| `website` | no | Project website |
| `via` | no | The channel the request came through: `x`, `bankr`, or `web` (a short token; stored on the record and returned by GET /api/launches). When the request originates from an X post or reply thread, send `via: "x"` in the launch call itself, together with `sourceUrl` |
| `sourceUrl` | no | http(s) link, 512 characters or fewer. At launch time this is the ORIGIN post — the post the deploy request came in on (send it with `via: "x"` whenever the request originates from an X post or reply thread, so the coin's card shows its "Deployed on X" badge immediately). POST /api/launches/source later updates it to the confirmation post. An invalid value is ignored — it never fails the launch |

Success (200):

```json
{
  "ok": true,
  "chain": "base",
  "chainId": 8453,
  "token": "0x…",
  "txHash": "0x…",
  "poolId": "0x…",
  "explorer": "https://basescan.org/tx/0x…",
  "tokenExplorer": "https://basescan.org/token/0x…",
  "quoteSymbol": "WETH",
  "metadataUri": "https://memebank.bot/media/<id>/metadata.json"
}
```

On Robinhood Chain the same shape returns `chain: "robinhood"`,
`chainId: 4663`, and Blockscout explorer links
(`https://robinhoodchain.blockscout.com/…`).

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
`launchpadId 12` on Base, `launchpadId 5` on Robinhood Chain,
`holderShareBps 10000`, `autoLpBps 0`, `buybackBps 0`,
`vesting {bps: 0}`, no creator fee recipient. The pad's own payee (1%
of the post-Bankr remainder of each fee) is configured on each
launchpad itself.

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
| `chain` | no | `base` or `robinhood`; pins the record to that chain when sent |

Success (200) returns the updated launch record as stored, including
its new `via` and `sourceUrl`. When the `sourceUrl` points at x.com or
twitter.com, the coin's card on https://memebank.bot shows a "Deployed
on X" badge linking to the post.

Errors: `404 {"error": "No launch record for that token."}` when the
token matches no stored record; `400` when `sourceUrl` is not a valid
http(s) link within the length limit, or when `token` is not an
address.

## GET /api/ticker/:ticker

Takes `?chain=base` (default) or `?chain=robinhood`:

```json
{ "ticker": "SCAT", "chain": "base", "available": true }
```

or, while on cooldown:

```json
{
  "ticker": "SCAT",
  "chain": "base",
  "available": false,
  "freesAt": "2026-12-04T04:21:04.741Z",
  "lastLaunchAt": "2026-12-03T04:21:04.741Z",
  "token": "0xeD31E9a6336fA9B52f31eD886fDED35f2090CE55"
}
```

The cooldown is 24 hours from a successful launch, per chain and
pad-wide on that chain, case-insensitive. A ticker locked on one chain
stays available on the other. Failed launches do not consume a ticker.

## GET /api/stocks

The tokenized stocks a launch can pair against, per chain. Takes
`?chain=base` (default) or `?chain=robinhood`; the response carries
the `chain` it answered for:

```json
{ "chain": "base", "stocks": [ { "symbol": "ANTc", "name": "…", "address": "0x…" } ] }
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

Current list (Robinhood Chain, all 18 decimals, 49 stocks, plus USDG): USDG `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, AAPL
`0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9`, AMC
`0x05a3d1Cd21d0C88145E82600E62e7E496e0F222B`, AMD
`0x86923f96303D656E4aa86D9d42D1e57ad2023fdC`, AMZN
`0x12f190a9F9d7D37a250758b26824B97CE941bF54`, ANT
`0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373`, AVGO
`0x156E175DD063a8cE274C50654eF40e0032b3fbcF`, BABA
`0xad25Ac6C84D497db898fa1E8387bf6Af3532a1c4`, BB
`0x48E39E56aCdbA37b09020C0b734A613C9a2f100A`, BE
`0x822CC93fFD030293E9842c30BBD678F530701867`, BMNR
`0x9a7842EDed60b0FE1e03eEc342C82A397c821eD0`, COIN
`0x6330D8C3178a418788dF01a47479c0ce7CCF450b`, COST
`0x4EA005168D7F09a7A0Ba9D1DEf21a479950E44C2`, CRCL
`0xdF0992E440dD0be65BD8439b609d6D4366bf1CB5`, CRWV
`0x5f10A1C971B69e47e059e1dC91901B59b3fB49C3`, DELL
`0x941AE714EC6D8130c7B75d67160Ca08f1e7d11Dd`, DJT
`0x1D11f0496982706C5e14A514D4E79F2e6BdE4516`, GLD
`0xC9a981FEE1F9DEc688bb123ccDeCc63D0deBFC4e`, GLXY
`0x2D427692E928fa156ec22acfaBaFA0447C5805B7`, GME
`0x1b0E319c6A659F002271B69dB8A7df2F911c153E`, GOOGL
`0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3`, HIMS
`0xCceE82fE024c36fA15E1005edE3E9e4787e23D09`, IBM
`0x980dcf6766FA79f5Cf0c4AAdb3ab477ff15a9619`, INTC
`0xc72b96e0E48ecd4DC75E1e45396e26300BC39681`, LLY
`0x8005d266423c7ea827372c9c864491e5786600ea`, LULU
`0x4e62068525Ab11FE768e29dfD00ef909B9803016`, META
`0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35`, MRNA
`0x43B07D15cE533bEc5476d70C22a78a1B2B662155`, MSFT
`0xe93237C50D904957Cf27E7B1133b510C669c2e74`, MSTR
`0xec262a75e413fAfD0dF80480274532C79D42da09`, MU
`0xfF080c8ce2E5feadaCa0Da81314Ae59D232d4afD`, NBIS
`0x9D9c6684F596F66a64C030B93A886D51Fd4D7931`, NFLX
`0xE0444EF8BF4eD74f74FD73686e2ddF4C1c5591E8`, NVDA
`0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC`, ORCL
`0xb0992820E760d836549ba69BC7598b4af75dEE03`, PLTR
`0x894E1EC2D74FFE5AEF8Dc8A9e84686acCB964F2A`, QQQ
`0xD5f3879160bc7c32ebb4dC785F8a4F505888de68`, RBLX
`0xF0C4BF4C582cb3836e98394b1d4e7B7281101bE8`, RDDT
`0x05b37Fb53A299a1b874A619e1c4C404D52C36F4C`, RIVN
`0xB1BF26c1D20ff267A4f93550d1E0d06ac40a114B`, SGOV
`0x92FD66527192E3e61d4DDd13322Aa222DE86F9B5`, SKHY
`0x84CAb63bc87912E71ad199ff14A0bA45de68FeF8`, SLV
`0x411eFb0E7f985935DAec3D4C3ebaEa0d0AD7D89f`, SNDK
`0xB90A19fF0Af67f7779afF50A882A9CfF42446400`, SPCX
`0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa`, SPY
`0x117cc2133c37B721F49dE2A7a74833232B3B4C0C`, TSLA
`0x322F0929c4625eD5bAd873c95208D54E1c003b2d`, TSM
`0x58FfE4a942d3885bAa22D7520691F611EF09e7AA`, TTWO
`0x5e81213613b6B86EaB4c6c50d718d34359459786`, USO
`0xa30FA36Db767ad9eD3f7a60fC79526fB4d56D344`. WETH on Robinhood Chain is `0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73`. These are Robinhood Tokens, a different family from the Base B20 stocks: the same company trades under a different symbol and address on each chain (ANT here, ANTc on Base).

## GET /api/launches

Every launch on both pads, newest first, merged from Bankr's per-chain
indexes and Memebank's own records: `{ "launches": [ { chain, token,
txHash, name, symbol, description, image, metadataUri, quoteSymbol,
quoteAddress, launchedAt, via, sourceUrl } ] }`. `chain` is `base` or
`robinhood` and records are keyed by chain plus token. `via` and
`sourceUrl` are the deploy source (see POST /api/launches/source) and
are `null` when the launch carries neither. This feeds the Launches
tab at https://memebank.bot.

## GET /api/claimable

What a holder wallet can claim for a coin right now, on the coin's
chain:

```
GET https://memebank.bot/api/claimable?chain=<base|robinhood>&token=<token>&wallet=<wallet>
```

```json
{
  "chain": "base",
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
  -d '{ "chain": "base", "token": "0x…", "wallet": "0x…" }'
```

`chain` selects the coin's chain (`base` default, `robinhood` for
Robinhood Chain coins). When nothing is claimable it returns the zero
state: `{ "claimable": false, "chain": "base", "token": "0x…",
"wallet": "0x…" }`. When fees are claimable it returns:

```json
{
  "claimable": true,
  "chain": "base",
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

`chainId` is 8453 on Base and 4663 on Robinhood Chain. The server
never signs a claim: the holder's own wallet signs and sends `tx` on
that chain, paying its own gas. A claim collects only that wallet's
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
