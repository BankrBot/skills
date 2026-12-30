# Necrolock errors: the full list

Every failure, from the HTTP builder and from the scripts, names a stable **code**, what happened, the **fix**, and a sentence for the user. Nothing is ever sent when an error comes back. The live list with exact wording: `GET https://necrolock.fun/api/agent/errors`.

HTTP builder:

```json
{ "ok": false, "error": "BAD_TICKER: The ticker is empty, longer than 20 characters, or contains spaces…", "code": "BAD_TICKER",
  "fix": "Ask for a ticker of 1–20 visible characters with no spaces…", "retry": false, "tellUser": "Necrolock couldn't do that: …" }
```

Scripts (stderr, exit code 1):

```
NECROLOCK ERROR BAD_TICKER
What happened: SYMBOL is empty, over 20 characters, or has spaces/invisible characters. Got "has space".
Fix: 1–20 visible characters, no spaces. Letters, Chinese characters and emoji are fine.
Tell the user: Necrolock couldn't finish: … Nothing was sent.
{"ok":false,"code":"BAD_TICKER",…}
```

What to do: show `tellUser`, then follow `fix`. If `retry` is true, try **once** more after `retryAfterSeconds` (30 s; 10 minutes for `RATE_LIMITED`). Never loop.

| Code | Meaning | What to do |
| --- | --- | --- |
| `MISSING_PARAM` | A required input is missing | Ask the user for it |
| `BAD_ACCOUNT` / `NO_WALLET` | No valid wallet address or name | Use the user's Bankr wallet address; never ask for a key |
| `ACCOUNT_NOT_FOUND` | The `@handle`, ENS or `fc:` name in `account` has no wallet | Check the spelling with the user, or use their 0x address |
| `RESOLVE_UNAVAILABLE` | Bankr's name resolver didn't answer | Retry once, or use the 0x address |
| `SWAP_UNAVAILABLE` | Buy/sell on Arc isn't available yet | Tell the user; launches, fees and vesting still work on Arc |
| `BAD_TOKEN` | Not a token address | Look it up with `coins` / `find.ts` |
| `BAD_TX` | `register` got something that isn't a transaction hash | Send the launch's tx hash (0x + 64 hex) and `chain=` |
| `BAD_CHAIN` | Network isn't base, bnb, robinhood, arbitrum, arc or elysium | Use one of those in `chain=` (or leave it out) |
| `BAD_NAME` / `BAD_TICKER` | Name > 100 chars or with line breaks; ticker empty, > 20 chars or with spaces | Ask for a fixed name/ticker (CJK and emoji are fine) |
| `BAD_IMAGE` | Logo link isn't https:// or ipfs://, doesn't open, is a web page, isn't PNG/JPG/GIF/WebP, or is over 5 MB | Ask for a direct public image link; attachments don't work |
| `LOGO_GEN_OFF` / `LOGO_GEN_LIMIT` | AI logos (`logo=ai`) unavailable, or today's limit reached (3 per wallet) | Ask for a logo link, or launch without a logo if the user agrees |
| `LOGO_GEN_GASLESS` | `logo=ai` with `gasless=1`: the creator pays the AI logo's ~$0.10 fee, so it needs a normal launch | Drop `gasless=1` (user sends both transactions), or use `image=`/`tweet=`, or launch gasless without a logo if they agree |
| `METADATA_LOCKED` | The coin was launched without a metadata admin (every Necrolock coin before Dec 17, 2026), so its logo and details are fixed for good | Tell the user it can't be changed |
| `NOT_METADATA_ADMIN` | `account` isn't the coin's metadata admin (normally the wallet that launched it) | Use the creator's wallet, or tell the user only the creator can change it |
| `LOGO_GEN_FAILED` | Making the AI logo failed | Retry once; then ask for a logo link |
| `TWEET_NOT_FOUND` | `tweet=` isn't a link to a public X post (deleted, protected, or not an x.com/…/status/… link) | Send the right post link, or the photo as `image=`; never silently launch without the logo |
| `BAD_AMOUNT` / `BAD_SIDE` / `BAD_SLIPPAGE` | Amount not a plain positive number (or % over 100), side not buy/sell | Fix the value (use `0.005`, not `0,005` or `$5`) |
| `PAIR_NOT_ALLOWED` / `QUOTE_NOT_ALLOWED` | Pair not allowed on that network | Offer the allowed pairs (ETH on Base, BNB on BNB Chain…) |
| `DEVBUY_NATIVE_ONLY` / `DEV_BUY_UNAVAILABLE` | First buy on a non-native pair, or not available for this launch | Drop the first buy or use the native pair (Arc and Elysium have none: buy after launch) |
| `DEV_BUY_TOO_LARGE` | The first buy would take more than 2% of supply | Ask for a smaller first buy (about $200 at most at the ~$10k start) |
| `INVALID_PARAMS` | Bankr's SDK rejected a parameter | Check name, ticker, pair and amounts; the message says which |
| `LAUNCHER_IS_FORWARDER` | The account is a forwarder contract | Send the user's Bankr wallet address |
| `UNKNOWN_ACTION` | Not one of the builder's actions | Use ping, errors, coins, launch, register, swap, claim, holders or vesting |
| `RETIRED_TOKEN` | The old $Necro (`0x4CC7…9Ba3`) | Point to $NECRO |
| `NOT_A_COIN` / `NOT_A_LAUNCH` | Address isn't a Bankr launch (on that network) | Check the address and network |
| `NOT_A_BENEFICIARY` / `NO_VESTING` | Nothing this wallet can release on that coin, or the coin has no vesting | Tell the user; only the creator's wallet releases the creator vest |
| `CLAIM_NOT_ALLOWED` | This wallet can't claim those fees | Claim from the wallet that launched the coin |
| `NO_QUOTE` | The pool can't fill that amount | Try smaller; on a sell, there may be no buyers' liquidity yet |
| `PAIR_ILLIQUID` / `PRICE_UNAVAILABLE` | Curated pair too thin, or no price | Offer ETH/USDC (BNB/USDT on BNB Chain) |
| `METADATA_FAILED` | Logo/details couldn't be pinned | Check the image opens publicly (< 5 MB), retry once |
| `START_TICK_CHANGED`, `TERMS_CHANGED`, `LAUNCHPAD_TERMS_CHANGED`, `AUTHORIZATION_INVALID`, `PREDICTION_MISMATCH`, `VANITY_UNAVAILABLE` | The launch plan went stale | Build the launch again |
| `bankrv4unpinned_launch` (from the signer, nothing deployed) | The launch wasn't the builder's transaction: its options carry no terms/token pins | Call `api/agent/launch` again and submit its transaction unchanged |
| `POOL_ALREADY_INITIALIZED` | That exact coin exists | Find it, or change name/ticker |
| `SIMULATION_REVERTED` / `INSUFFICIENT_FUNDS` | Would fail on chain, usually balance | Ask the user to top up ETH/BNB for value + gas |
| `PAUSED`, `LAUNCHPAD_PAUSED`, `LAUNCHPAD_GATED`, `FACTORY_CLOSED` | Launches closed for now | Tell the user; try later |
| `TWEET_UNAVAILABLE` | X didn't answer when Necrolock read the post's photo | Call the same URL again in a minute; keep `tweet=` |
| `RPC_UNAVAILABLE`, `INDEX_UNAVAILABLE`, `BANKR_API_UNAVAILABLE`, `API_ERROR`, `NECROLOCK_API_UNAVAILABLE` | A network or API didn't answer | Retry once in a minute |
| `RATE_LIMITED` | Too many calls | Wait 10 minutes; don't loop |
| `TIMEOUT` (scripts) | Script ran over 240 s (hung RPC) | Retry once; set `BASE_RPC_URL` / `BSC_RPC_URL` |
| `INTERNAL` | Unexpected | Retry once, then tell the user with the error text |

## When the agent is stuck (no error at all)

| Symptom | Why | Fix |
| --- | --- | --- |
| **Spinning on "call http endpoint"** and never answering | Your HTTP tool is waiting on a slow answer or its connection hung. Necrolock always answers within ~20 s, with the transaction or with `status: "working"`. | Give up on that call after **30 s**. Call `https://necrolock.fun/api/agent/ping`: if it answers, call the same URL again (the work carried on and the next call picks it up). If ping also hangs, your HTTP tool is the problem: give the user the prefilled launch page to sign in their own wallet, or run `scripts/launch.ts` if your sandbox already has the scripts and packages. Tell the user what is happening; don't leave them waiting. |
| Answer says `status: "working"` | Still mining the `…dead` address; nothing was sent | Call the exact same URL again after 15 s, up to 4 times |
| A script prints nothing for a long time | Mining (normal, up to ~90 s) or a hung RPC | Let it run; it stops itself at 240 s with `TIMEOUT`. Run `scripts/doctor.ts` to find the cause |
| The launch was sent, but the coin hasn't appeared after a few minutes | Bankr's own queue: from X it has taken 12+ minutes between the request and the send. Necrolock answers in seconds | Wait up to 15 minutes. **Don't launch again**: the same request gives the same address, so check that coin page or `api/agent/coins?q=<ticker>`. The plan stays valid for 30 minutes |
| The agent said it would send, but nothing happened on chain | The `prompt` wasn't submitted, or arbitrary contract calls are off | Submit each `prompt` exactly as given; ask the user to enable arbitrary contract calls |
| The launch transaction reverted | Not enough ETH/BNB for value + gas, or the plan is over 30 minutes old | Check the balance, build a fresh launch, send it right away |
| BNB Chain transaction refused | The user's Bankr wallet can't send on BNB Chain | Ask them to enable BNB Chain in Bankr, or launch on Base |

**`scripts/doctor.ts`** checks everything in a few seconds (network, RPC, necrolock.fun API, Bankr's factory, the wallet's gas balance) and prints a fix for each problem:

```bash
ACCOUNT=<user's Bankr wallet> [CHAIN=bnb] bun scripts/doctor.ts
```
