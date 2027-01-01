# What the script needs and writes

## Needs

- Node 20 or newer. The script is a single file with its dependency built in.
- Outbound HTTPS to `api.bankr.bot`, `evensteven.bet` and a Base RPC (`https://mainnet.base.org` unless `BASE_RPC_URL` is set).
- A filesystem that persists between `bet --prepare` and `bet --confirm`. If the pending bet is gone, prepare again.
- `requires.bins` names Node but installs nothing; the script needs no packages.

## The Bankr key

The script reads `BANKR_API_KEY` first, then the config file. With neither, it sends no key header, for hosts that attach the credential on the network. The key is never written to disk.

## What is saved on disk

One file per prepared bet, `~/.bankr/even-steven/intents/<id>.json` (`ES_STATE_DIR` moves it), readable only by your user (mode 0600), and an empty `<id>.lock` that is removed right away. Nothing else is written.

| When | What the file holds |
|---|---|
| After `bet --prepare` | id, state, created and expiry times, wallet address, market, game, side, stake, fee and total |
| After `bet --confirm` signs, while the outcome is open | the above, plus the signing and expiry times, how many bets the wallet already had, the attempt count, last submit time and last error, and the signed request sent to the relay: market, wallet, side, stake, validity window, nonce, salt and **the signature** |
| After the bet is placed, refused or abandoned | the details and state, and for a placed bet the relay's reply (bet id, locked line, fee, transaction hash, block). **No signature, salt or nonce** |

### How long

- **Signature, salt and nonce:** removed as soon as the bet is placed, refused or abandoned. If the outcome is still open, they are kept only while the same request can be resent, which ends 40 seconds before the signature expires (10 minutes after signing). The first command run after that removes them. The script only runs when you call it, so if you never call it again the file stays, holding a signature that has expired.
- **Everything else:** kept until you delete the folder. It is safe to delete once no bet is waiting to be confirmed or resent.

While it is valid, the signature can only move the stake plus fee from your wallet into that one market, for the side you confirmed.
