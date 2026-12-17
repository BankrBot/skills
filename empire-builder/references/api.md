# API reference

Base URL: `https://www.empirebuilder.world/api`. Bodies are JSON. Errors are `{ "error": "…" }`, sometimes with a `message`. Payout and burn routes are in [payouts-and-burns.md](payouts-and-burns.md).

## Reads (no key)

| Route | Returns |
|-------|---------|
| `GET /top-empires?page=&limit=` | Empires ranked by the site |
| `GET /empires/search?q=&page=&limit=` | Matches on name, symbol, owner's Farcaster name or exact token address. `farcaster_name=` matches a full handle |
| `GET /empires/[empire_id]` | `{ empire }` |
| `GET /empires/owner/[wallet]` | Empires a wallet owns |
| `GET /empires/ranking?base_token=[empire_id]` | Score and how it was reached |
| `GET /leaderboards?tokenAddress=[empire_id]` | The empire's boards |
| `GET /leaderboards/[uuid]` | One board with all its entries |
| `GET /boosters/[empire_id]` | `{ boosters }` |
| `GET /staking-boosters/[empire_id]` | `{ stakingBoosters }` |
| `GET /empires/activate-staking?tokenAddress=[empire_id]` | `{ staking_activated, stakingToken, chainId }` |
| `GET /empire-rewards/[empire_id]` | The latest payouts, burns and airdrops |
| `GET /empire-rewards/[empire_id]/[type]` | Full history. `type` is `distribute`, `burned` or `airdrop` |
| `GET /rewards/recipients/[txHash]` | Wallets paid in one payout |

## Signed writes

Every route below needs the `x-api-key` header **and** a `personal_sign` signature from the empire's owner or a co-guardian (`owner` or `co_emperors` in the empire record). The name of the signer field differs by route:

| Routes | Signer field |
|--------|--------------|
| Leaderboards: create and delete | `signerAddress` |
| Boosters, staking boosters, staking activation | `signer` |
| Opening an empire | `owner` |

Where no exact text is given, write a message that says what you are doing, for example:

```text
Empire Builder: create leaderboard "Top holders" for 0xabc… at 2026-12-18T09:00:00Z
```

Sign with Bankr as shown in [payouts-and-burns.md](payouts-and-burns.md#2-prepare).

## Leaderboards

### Create: `POST /leaderboards/[type]`

Fields for every type: `tokenAddress` (the Empire ID), `signature`, `message`, `signerAddress`. All but the first two types also need `name` (up to 40 characters) and `description` (up to 180). Optional: `applyBoosters`, `apply_reputation_boosters` and `apply_staking_boosters`, all on unless `false`.

| `[type]` | Ranks | Other fields |
|----------|-------|--------------|
| `tokenHoldersLeaderboards` | Holders of a token | `erc20Address`, `erc20ChainId` |
| `stakersLeaderboards` | Stakers of a token | `erc20Address`, `erc20ChainId` |
| `nftLeaderboards` | NFT holders | `nftAddress`, `chainId`; `tokenId` for one ERC-1155 id |
| `csvLeaderboards` | A list you supply | `csvEntries`: `[{ "address": "0x…", "score": 10 }]`, up to 1000. Scores are rounded to 2 decimals, and zeros are dropped |
| `apiLeaderboards` | A public JSON URL | `apiEndpoint`, returning `[{ "address": "0x…", "score": 1500 }]` |
| `farTokenLeaderboards` | Holders with a Farcaster account | None. The empire needs a token |
| `farcasterChannelLeaderboards` | Activity in a channel | `channelId`; `filterType` `all` or `images`; `minNeynarScore` 0 to 1; `timeframeDays` 7, 14, 30, 90, 180 or 365 |
| `farcasterInteractionLeaderboards` | People who engage with an account | `farcasterInput` (username or FID); `timeframeDays` 30, 60, 90, 180 or 365 |
| `farcasterCastLeaderboards` | Engagement with one cast | `castHash`; `castScoreIncludes`: `{ likes, recasts, comments, quotes }` |

```bash
jq -n --arg id "$EMPIRE_ID" --arg m "$MESSAGE" --arg s "$SIGNATURE" --arg signer "$WALLET" '{
    tokenAddress: $id, name: "Contest winners", description: "December contest",
    csvEntries: [{address: "0x1111111111111111111111111111111111111111", score: 10}],
    message: $m, signature: $s, signerAddress: $signer }' \
  | curl -s -X POST "https://www.empirebuilder.world/api/leaderboards/csvLeaderboards" \
      -H "x-api-key: $EMPIRE_API_KEY" -H "Content-Type: application/json" -d @-
```

A board decides who gets paid later. Only use a list or an API the user trusts: whoever controls an API can change its scores before the next refresh. `400` with "limit reached" means the empire has used its board slots.

If a create request times out, list the boards before trying again, so you don't make two.

### Refresh: `PATCH /leaderboards/refresh/[type]`

Uses the same `[type]` as the create route. API key only, no signature. Body: `{ "leaderboardId": "<uuid>", "tokenAddress": "<empire_id>" }`. The cooldown is 30 seconds per board.

### Delete: `DELETE /leaderboards/delete?leaderboardId=<uuid>`

Permanent. Confirm the board's name with the user first. It also needs the header `x-wallet-address`, equal to `signerAddress`. Body: `{ "signature", "message", "signerAddress" }`.

## Boosters

A booster multiplies the leaderboard score of wallets that hold something. An empire has a limited number of slots, and staking boosters share them.

### Add: `POST /boosters/[empire_id]`

```json
{
  "booster": {
    "type": "ERC20",
    "contractAddress": "0x…",
    "chainId": 8453,
    "multiplier": 1.5,
    "requirement": { "minAmount": "1000" }
  },
  "signer": "0x…",
  "signature": "0x…",
  "message": "Add booster for empire id <empire_id>, at <time>"
}
```

- `type` is `ERC20` or `NFT`. An ERC-1155 collection also needs `tokenId`.
- `multiplier` is a number from 1.1 to 5, with at most one decimal.
- `minAmount` is a string of **whole tokens** with no decimals. The server always scales it by 18 decimals, so the threshold is wrong for a token with any other number, such as USDC. Check the token's `decimals()` and don't add an ERC-20 booster unless it is 18.
- Optional, next to `booster`: `tokenInfo` (`{ "name", "symbol", "logoURI" }`), shown on the empire's page.
- `chainId` can be Base, Ethereum, Arbitrum, Polygon, Optimism, Monad, BNB Chain or Robinhood Chain. Default: Base.

### Remove: `DELETE /boosters/[empire_id]`

Body: `{ "boosterId", "signer", "signature", "message" }`. Take `boosterId` from the `GET`.

## Staking

Turning staking on lets holders lock the empire's token on the website, and creates a stakers leaderboard. It sends no transaction, but **it can't be turned off again**, so confirm first.

### Turn on: `POST /empires/activate-staking`

Sign exactly this text, with the Empire ID in lower case and the current time in milliseconds:

```text
Activate staking for empire <empire_id> at <timestamp>
```

Body: `{ "tokenAddress": "<empire_id>", "signer", "signature", "timestamp": 1797580800000 }`. `timestamp` is a number, the same as in the text. It is valid for 5 minutes and can't be in the future. If staking is already on, the answer has `alreadyActive: true`.

### Add a staking booster: `POST /staking-boosters/[empire_id]`

```json
{
  "minStake": "1000000000000000000000",
  "minLockupSeconds": 7776000,
  "multiplier": 1.5,
  "signer": "0x…",
  "signature": "0x…",
  "message": "Add staking booster for empire id <empire_id>, at <time>"
}
```

- `minStake` is a string in the token's **base units**, unlike `minAmount` above. The example is 1,000 tokens with 18 decimals.
- `minLockupSeconds` is the length of lock a stake must have: 0 to 315360000. The example is 90 days.
- `multiplier` follows the same rule as other boosters.
- `403` can mean that staking isn't on yet.

### Remove: `DELETE /staking-boosters/[empire_id]`

Same body as removing a booster.

## Open an empire

The signing wallet becomes the owner of the treasury, so confirm it is the right one. Limit: 2 empires per wallet in 24 hours. `409` means one already exists: look it up instead.

### For a token that already exists: `POST /deploy-empire`

```json
{
  "baseToken": "0x…",
  "name": "My Empire",
  "owner": "0x…",
  "chainId": 8453,
  "tokenInfo": { "symbol": "MTK", "name": "My Token", "logoURI": "https://…" },
  "signature": "0x…",
  "message": "Empire Builder: open an empire for 0x…, at <time>"
}
```

- `owner` must be the token's creator, its contract's `owner()` or `admin()`, or one of its top 5 holders. Otherwise the answer is `403`.
- `chainId` is the token's chain: 8453 or 42161.
- `name` can be up to 100 characters.
- Don't send `tokenType`: the request is refused.

### Without a token: `POST /deploy-empire-tokenless`

The signed text must match exactly:

| `mode` | Other fields | Text to sign |
|--------|--------------|--------------|
| `custom` | `name` | `I am deploying a custom tokenless Empire named <name>` |
| `farcaster` | `name`, `fid`, `farcasterUsername` | `I am deploying a tokenless Farcaster Empire with Farcaster ID <fid> and name <name>` |
| `channel` | `channel` | `I am deploying a tokenless Farcaster Channel Empire for channel <channel>` |

Also send `mode`, `owner`, `signature` and `message`. Optional: `logoUri` and `bio` (up to 2000 characters). `name` has no spaces at either end. `channel` is the lower-case channel id without `/`. For `farcaster`, the wallet must be linked to that FID. For `channel`, it must belong to the channel's owner or a moderator.

### Afterwards

Read the empire back with `GET /empires/[empire_id]` and give the user its page: `https://www.empirebuilder.world/empire/<empire_id>`. The vault address may be reserved before the contract is deployed, so follow [Fund the treasury](payouts-and-burns.md#fund-the-treasury) before sending anything to it.
