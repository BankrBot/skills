# Necrolock for local agents and developers: install, scripts, SDK

A Bankr agent doesn't need any of this: the HTTP builder in SKILL.md does the same in one call.

## Install this skill

Hosted on Necrolock's own domain:

- Ask your agent: `install the necrolock skill from https://necrolock.fun/skills/necrolock`
- Or download https://necrolock.fun/skills/necrolock.zip and unzip it into your agent's skills folder (for Claude Code: `.claude/skills/necrolock/`).
- Entry file: https://necrolock.fun/skills/necrolock/SKILL.md (references and scripts sit next to it).
- Installing from the URL gives you SKILL.md and its references, which is all a Bankr agent needs. The scripts are optional; they come with the zip.

## Scripts

Optional, for agents that run code locally (Claude Code and similar). **Don't install packages or download the scripts just to launch**: setting up a sandbox takes far longer than the builder. Use them only if you already have the `scripts/` folder **and** `@bankr/launch-sdk` and `viem` installed.

Node 22+ (`node --experimental-strip-types scripts/<name>.ts`) or Bun, with `npm install @bankr/launch-sdk viem`. Every script works from the user's wallet **address** (`ACCOUNT=0x…`), needs no key, and prints `Submit this transaction on <network>: {…}` lines for Bankr to submit (after a yes, except a launch without a first buy). `CHAIN=bnb` switches to BNB Chain. Optional RPCs: `BASE_RPC_URL`, `BSC_RPC_URL`.

```bash
ACCOUNT=<user's Bankr wallet> NAME="<name>" SYMBOL="<ticker>" IMAGE="<logo https:// link>" bun scripts/launch.ts
# BNB Chain: add CHAIN=bnb
# optional: DESCRIPTION="…" WEBSITE="https://…" X="https://x.com/…" TELEGRAM="https://t.me/…" METADATA_URI=ipfs://… DEV_BUY_ETH=0.001 (in BNB on BNB Chain) QUOTE=<pair address>
```

| Script | What it does |
| --- | --- |
| [`scripts/doctor.ts`](../scripts/doctor.ts) | Health check: network, RPC, necrolock.fun API, Bankr's factory, wallet gas. Run first when something hangs |
| [`scripts/launch.ts`](../scripts/launch.ts) | Pin the logo, mine the `…dead` address, print the launch transaction |
| [`scripts/swap.ts`](../scripts/swap.ts) | `buy\|sell <token> <amount> [--slippage=300]` (a sell may be `50%` of the balance): quote, then print approvals (if needed) and the swap |
| [`scripts/claim.ts`](../scripts/claim.ts) | Show owed creator and launchpad fees, print the claim transactions |
| [`scripts/holders.ts`](../scripts/holders.ts) | Show holder rewards on coins the wallet holds, print the claim |
| [`scripts/vesting.ts`](../scripts/vesting.ts) | `<token>`: show a coin's vesting, print the release |
| [`scripts/find.ts`](../scripts/find.ts) | Read-only: find coins by name, ticker or address, with pair and market cap |
| [`scripts/status.ts`](../scripts/status.ts) | Read-only: pad rules, pairs and newest coins |
| [`scripts/metadata.ts`](../scripts/metadata.ts) | Pin name, ticker, logo, description and links; prints the `METADATA_URI` |

Failures print `NECROLOCK ERROR <CODE>` (see [errors.md](errors.md)) and exit with code 1. A script that runs past 240 s stops itself with `TIMEOUT` (`SCRIPT_TIMEOUT_SECONDS` changes it).

## The SDK

```ts
import { createPublicClient, http } from "viem";
import { base, bsc } from "viem/chains";
import { createLaunchClient } from "@bankr/launch-sdk";

const publicClient = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC_URL ?? "https://mainnet.base.org") });
const client = createLaunchClient({ chain: "base", publicClient, builderCodes: ["necrolock"] }); // BNB Chain: chain "bnb", bsc, pad 1n
const PAD = 4n;
```

Launch: pin metadata (`POST https://necrolock.fun/api/metadata` with `{name, symbol, image, description, external_url, tweet_url, telegram}` → `{uri}`; an https:// `image` is copied to IPFS first; 20 requests per 10 minutes per IP), check `client.status()` (`paused` and `gated` both false), then:

```ts
const plan = await client.plan({ name, symbol, launcher: userWallet, launchpadId: PAD, metadataUri });
// plan.predictedToken ends in "dead": show it (ask for a yes only with a devBuy)
const tx = client.buildLaunchTx(plan); // {to, data, value}: submit from the user's wallet
```

`client.plan()` pins `expectedTermsHash` and `expectedToken` in `LaunchParams.options`; the launchpad's signer refuses launches without them (`bankrv4unpinned_launch`).

Find coins: `client.index.launches({ launchpad: PAD, visibility: "all", attribution: "all", limit: 50 })` (both flags are needed, or Bankr hides SDK and BNB Chain launches). Market data: GeckoTerminal (`networks/base` or `networks/bsc`).

Swaps go through Uniswap's Universal Router into the coin's Bankr v4 pool: rebuild the pool key from `launchInfo` (dynamic fee `0x800000`, tick spacing that hashes to `poolId`), quote with the v4 Quoter, and set `amountOutMinimum` from the quote minus slippage. See [`scripts/swap.ts`](../scripts/swap.ts) and [trading.md](trading.md).

Bankr Launch SDK docs: https://docs.bankr.bot/token-launching/launch-sdk/overview
