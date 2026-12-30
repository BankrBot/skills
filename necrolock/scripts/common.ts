// Shared setup for the Necrolock scripts.
// Env: ACCOUNT (the user's Bankr wallet address: no key needed, the scripts print transactions for Bankr to submit),
// CHAIN (base, default, bnb, robinhood, arbitrum or arc), BASE_RPC_URL / BSC_RPC_URL (optional).
// No private key, ever: every script only prints transactions for the user's Bankr wallet to submit.
// Run with Node 22+: `node --experimental-strip-types scripts/<name>.ts` or `bun scripts/<name>.ts`.
// Every failure prints `NECROLOCK ERROR <CODE>` with what happened, the fix and a line for the user; see references/errors.md.
import { createLaunchClient } from "@bankr/launch-sdk";
import { createPublicClient, defineChain, formatEther, getAddress, http, isAddress, type Address, type Hex } from "viem";
import { arbitrum, base, bsc, robinhood } from "viem/chains";

// ---------------------------------------------------------------------------------------------------------------
// Errors: stable codes with a plain-words explanation and the fix, so an agent can tell the user what went wrong.

type Spec = { message: string; fix: string; retry?: boolean };
export const ERRORS = {
  NO_WALLET: { message: "No wallet given.", fix: "Set ACCOUNT=0x<the user's Bankr wallet address>. Never ask the user for a private key." },
  BAD_ACCOUNT: { message: "ACCOUNT is not a wallet address.", fix: "Use the user's Bankr wallet address (0x + 40 hex characters) for the chosen network." },
  BAD_CHAIN: { message: "CHAIN must be base, bnb, robinhood, arbitrum or arc.", fix: "Use CHAIN=base (default), CHAIN=bnb, CHAIN=robinhood, CHAIN=arbitrum or CHAIN=arc." },
  MISSING_PARAM: { message: "A required input is missing.", fix: "See the usage line at the top of the script, or SKILL.md." },
  BAD_TOKEN: { message: "That is not a token address.", fix: "Pass the coin's contract address (0x…). Find it with scripts/find.ts <TICKER>." },
  BAD_NAME: { message: "NAME is empty, over 100 characters, or has line breaks/control characters.", fix: "Ask the user for a name of at most 100 characters on one line." },
  BAD_TICKER: {
    message: "SYMBOL is empty, over 20 characters, or has spaces/invisible characters.",
    fix: "1–20 visible characters, no spaces. Letters, Chinese characters and emoji are fine.",
  },
  BAD_IMAGE: { message: "IMAGE can't be used.", fix: "Ask for a direct public https:// image link (png/jpg/gif/webp, under 5 MB) or ipfs://. Chat attachments, web pages and data: URLs don't work." },
  BAD_AMOUNT: { message: "The amount is not a positive number.", fix: "Use a plain decimal such as 0.005 (no commas, no currency sign)." },
  BAD_SLIPPAGE: { message: "--slippage must be 10–5000 basis points.", fix: "Use --slippage=300 for 3%." },
  PAIR_NOT_ALLOWED: {
    message: "That pair is not allowed on this network.",
    fix: "Base: ETH (omit QUOTE), USDC, AAPLc, BNKR or a curated tokenized stock. BNB Chain: BNB (omit QUOTE), USDT or USDC. Robinhood Chain: ETH (omit QUOTE) or USDG. Arbitrum: ETH (omit QUOTE) or USDC. Arc: USDC only (omit QUOTE).",
  },
  DEV_BUY_TOO_LARGE: { message: "The first buy is too big: a launch may buy at most 2% of supply.", fix: "Ask for a smaller DEV_BUY_ETH (about $200 at most at the ~$10k start)." },
  DEVBUY_NATIVE_ONLY: { message: "A first buy only works on the native pair (ETH or BNB).", fix: "Drop DEV_BUY_ETH, or launch on ETH (Base, Robinhood Chain, Arbitrum) / BNB (BNB Chain). Arc has no first buy here." },
  NOT_A_COIN: { message: "That address is not a Bankr launch on this network.", fix: "Check the address. A BNB Chain coin needs CHAIN=bnb, a Robinhood Chain coin CHAIN=robinhood, an Arbitrum coin CHAIN=arbitrum, an Arc coin CHAIN=arc; a Base coin needs CHAIN unset." },
  NO_QUOTE: { message: "The pool can't fill that amount right now.", fix: "Try a smaller amount. On a sell, buyers may not have put enough pair currency in yet." },
  PAIR_ILLIQUID: { message: "That curated pair is too thin to launch on right now.", fix: "Use ETH or USDC (BNB or USDT on BNB Chain), or another curated pair with deep liquidity." },
  PRICE_UNAVAILABLE: { message: "Couldn't price the pair token right now.", fix: "Wait a minute and try again, or use the native pair, USDC (or USDT on BNB Chain).", retry: true },
  METADATA_FAILED: { message: "Couldn't pin the logo and details to IPFS.", fix: "Check the image link opens publicly (no login, under 5 MB) and retry, or set METADATA_URI.", retry: true },
  FACTORY_CLOSED: { message: "Bankr's factory isn't accepting launchpad launches right now.", fix: "Nothing can launch at the moment. Tell the user and try later.", retry: true },
  RPC_UNAVAILABLE: {
    message: "The network's RPC didn't answer.",
    fix: "Retry in a minute. If it keeps failing, set BASE_RPC_URL / BSC_RPC_URL to another public RPC.",
    retry: true,
  },
  NECROLOCK_API_UNAVAILABLE: { message: "necrolock.fun didn't answer.", fix: "Retry in a minute. Nothing was sent.", retry: true },
  TIMEOUT: {
    message: "The script ran too long and was stopped.",
    fix: "Usually a hanging RPC. Retry once; if it hangs again set BASE_RPC_URL / BSC_RPC_URL, or use the HTTP builder (SKILL.md).",
    retry: true,
  },
  INSUFFICIENT_FUNDS: { message: "The wallet doesn't hold enough for value + gas.", fix: "Ask the user to top up the wallet on this network, then run again." },
  // Bankr launch SDK codes, passed through.
  START_TICK_CHANGED: { message: "The pair's price moved while planning.", fix: "Run the launch again for a fresh plan.", retry: true },
  TERMS_CHANGED: { message: "The launchpad's terms changed while planning.", fix: "Run the launch again.", retry: true },
  LAUNCHPAD_TERMS_CHANGED: { message: "The launchpad's terms changed while planning.", fix: "Run the launch again.", retry: true },
  AUTHORIZATION_INVALID: { message: "The launch plan expired.", fix: "Run the launch again and submit within 30 minutes.", retry: true },
  VANITY_UNAVAILABLE: { message: "Couldn't mine an address ending in dead in time.", fix: "Run the launch again.", retry: true },
  PREDICTION_MISMATCH: { message: "The planned address no longer matches.", fix: "Run the launch again.", retry: true },
  POOL_ALREADY_INITIALIZED: { message: "That exact coin was already launched.", fix: "Find it with scripts/find.ts, or change the name/ticker." },
  QUOTE_NOT_ALLOWED: { message: "The launchpad refused that pair.", fix: "See PAIR_NOT_ALLOWED." },
  DEV_BUY_UNAVAILABLE: { message: "A first buy isn't available for this launch.", fix: "Drop DEV_BUY_ETH." },
  INVALID_PARAMS: { message: "Bankr's SDK rejected an input.", fix: "Check name, ticker, pair and amounts; the detail says which." },
  PAUSED: { message: "Bankr's factory is paused.", fix: "Try later.", retry: true },
  LAUNCHPAD_PAUSED: { message: "The Necrolock launchpad is paused.", fix: "Try later.", retry: true },
  LAUNCHPAD_GATED: { message: "Bankr only accepts gated launches right now.", fix: "Try later.", retry: true },
  LAUNCHER_IS_FORWARDER: { message: "ACCOUNT is a forwarder contract, not a wallet.", fix: "Use the user's Bankr wallet address." },
  NOT_A_LAUNCH: { message: "That token isn't a Bankr launch.", fix: "Check the address and CHAIN." },
  NOT_A_BENEFICIARY: { message: "This wallet has nothing to release for that coin.", fix: "Only the creator's wallet releases the creator vest." },
  CLAIM_NOT_ALLOWED: { message: "This wallet can't claim those fees.", fix: "Use the wallet that launched the coin." },
  SIMULATION_REVERTED: { message: "The transaction would fail on chain.", fix: "Usually not enough balance for value + gas. Top up, then run again." },
  TRANSACTION_REVERTED: { message: "The transaction reverted on chain.", fix: "Check the explorer link; usually balance or an expired plan. Run again for a fresh one." },
  INDEX_UNAVAILABLE: { message: "Bankr's index is temporarily unavailable.", fix: "Retry in a minute.", retry: true },
  API_ERROR: { message: "Bankr's API returned an error.", fix: "Retry in a minute.", retry: true },
  RATE_LIMITED: { message: "Bankr's API rate-limited this call.", fix: "Wait a few minutes before running again. Don't loop.", retry: true },
  INTERNAL: { message: "Unexpected error.", fix: "Run once more. If it repeats, tell the user and share the error text.", retry: true },
} satisfies Record<string, Spec>;
export type ErrorCode = keyof typeof ERRORS;

// No constructor parameter properties: Node's --experimental-strip-types can't run them.
export class SkillError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, detail?: string) {
    super(detail ?? ERRORS[code].message);
    this.code = code;
  }
}

/** Stop with a catalogue error. */
export function fail(code: ErrorCode, detail?: string): never {
  throw new SkillError(code, detail);
}

/** Anything thrown (ours, Bankr's SDK, viem, fetch) → a catalogue code plus a one-line detail. */
export function classify(e: unknown): { code: ErrorCode; detail: string } {
  if (e instanceof SkillError) return { code: e.code, detail: e.message };
  const err = e as { code?: unknown; name?: string; message?: string; shortMessage?: string };
  const text = String(err?.shortMessage ?? err?.message ?? e).split("\n")[0].slice(0, 300);
  if (typeof err?.code === "string" && err.code in ERRORS) return { code: err.code as ErrorCode, detail: text };
  const t = text.toLowerCase();
  if (/dev buy exceeds/.test(t)) return { code: "DEV_BUY_TOO_LARGE", detail: text };
  if (/insufficient funds|exceeds the balance/.test(t)) return { code: "INSUFFICIENT_FUNDS", detail: text };
  if (err?.name === "TimeoutError" || /timed? ?out|timeout|fetch failed|econn|enotfound|socket|http request failed/.test(t)) return { code: "RPC_UNAVAILABLE", detail: text };
  if (/invalid decimal|cannot convert|not a valid number/.test(t)) return { code: "BAD_AMOUNT", detail: text };
  return { code: "INTERNAL", detail: text };
}

function report(e: unknown): never {
  const { code, detail } = classify(e);
  const spec: Spec = ERRORS[code];
  const what = detail && detail !== spec.message ? `${spec.message} ${detail}` : spec.message;
  console.error(`\nNECROLOCK ERROR ${code}`);
  console.error(`What happened: ${what}`);
  console.error(`Fix: ${spec.fix}`);
  console.error(`Tell the user: Necrolock couldn't finish: ${spec.message} Nothing was sent.${spec.retry ? " It's worth trying again shortly." : ""}`);
  console.error(JSON.stringify({ ok: false, code, error: what, fix: spec.fix, retry: Boolean(spec.retry) }));
  // Exit on the next tick, once output is flushed: exiting inside the handler can trip a libuv assertion on Windows.
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 50);
  return undefined as never;
}
let reported = false;
const onFatal = (e: unknown) => {
  if (reported) return;
  reported = true;
  report(e);
};
process.on("uncaughtException", onFatal);
process.on("unhandledRejection", onFatal);

// A script that hangs (stuck RPC) leaves the agent spinning: stop it with a clear TIMEOUT instead.
const LIMIT_S = Number(process.env.SCRIPT_TIMEOUT_SECONDS) || 240;
setTimeout(() => onFatal(new SkillError("TIMEOUT", `Still running after ${LIMIT_S} s.`)), LIMIT_S * 1000).unref();

// ---------------------------------------------------------------------------------------------------------------
// Networks.

// Arc (Circle's chain 5042): defined here so an older viem without `arc` still runs. Gas is paid in USDC.
const arc = defineChain({
  id: 5042,
  name: "Arc",
  nativeCurrency: { name: "USD Coin", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.arc.io"] } },
  blockExplorers: { default: { name: "ArcScan", url: "https://arc.etherscan.io" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});

/**
 * Necrolock's five launchpads: #4 on Base, #1 on BNB Chain, #4 on Robinhood Chain, #1 on Arbitrum, #1 on Arc (same rules).
 * nativePair: the default pair is the wrapped gas coin (WETH/WBNB), paid with msg.value. Arc's only pair is USDC, an
 * ERC-20 (0x3600…, 6 decimals) that is also the gas coin: it goes through Permit2 like any token.
 */
const NETWORKS = {
  base: {
    name: "Base",
    chain: base,
    pad: 4n,
    rpc: process.env.BASE_RPC_URL || "https://mainnet.base.org",
    native: "ETH",
    wrapped: "0x4200000000000000000000000000000000000006" as Address,
    router: "0x6fF5693b99212Da76ad316178A184AB56D299b43" as Address,
    quoter: "0x0d5e0f971ed27fbff6c2837bf31316121532048d" as Address,
    explorer: "https://basescan.org",
    nativePair: true,
  },
  bnb: {
    name: "BNB Chain",
    chain: bsc,
    pad: 1n,
    rpc: process.env.BSC_RPC_URL || "https://bsc-rpc.publicnode.com",
    native: "BNB",
    wrapped: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c" as Address,
    router: "0x1906c1d672b88cd1b9ac7593301ca990f94eae07" as Address,
    quoter: "0x9f75dd27d6664c475b90e105573e550ff69437b0" as Address,
    explorer: "https://bscscan.com",
    nativePair: true,
  },
  robinhood: {
    name: "Robinhood Chain",
    chain: robinhood,
    pad: 4n,
    rpc: process.env.ROBINHOOD_RPC_URL || "https://rpc.mainnet.chain.robinhood.com",
    native: "ETH",
    wrapped: "0x0bd7d308f8e1639fab988df18a8011f41eacad73" as Address,
    router: "0x8876789976decbfcbbbe364623c63652db8c0904" as Address,
    quoter: "0x8dc178efb8111bb0973dd9d722ebeff267c98f94" as Address,
    explorer: "https://robinhoodchain.blockscout.com",
    nativePair: true,
  },
  arbitrum: {
    name: "Arbitrum",
    chain: arbitrum,
    pad: 1n,
    rpc: process.env.ARBITRUM_RPC_URL || "https://arbitrum-one-rpc.publicnode.com",
    native: "ETH",
    wrapped: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1" as Address,
    router: "0xa51afafe0263b40edaef0df8781ea9aa03e381a3" as Address,
    quoter: "0x3972c00f7ed4885e145823eb7c655375d275a1c5" as Address,
    explorer: "https://arbiscan.io",
    nativePair: true,
  },
  arc: {
    name: "Arc",
    chain: arc,
    pad: 1n,
    rpc: process.env.ARC_RPC_URL || "https://rpc.mainnet.arc.io",
    native: "USDC",
    wrapped: "0x3600000000000000000000000000000000000000" as Address,
    router: "0x8876789976decbfcbbbe364623c63652db8c0904" as Address,
    quoter: "0x8dc178efb8111bb0973dd9d722ebeff267c98f94" as Address,
    explorer: "https://arc.etherscan.io",
    nativePair: false,
  },
} as const;

const chainArg = (process.env.CHAIN ?? "base").trim().toLowerCase().replace(/\s+/g, "");
const RH_ALIASES = ["robinhood", "robinhoodchain", "rh", "hood", "4663"];
const ARB_ALIASES = ["arbitrum", "arbitrumone", "arb", "arb1", "42161"];
const ARC_ALIASES = ["arc", "arcmainnet", "arcnetwork", "5042"];
if (!["base", "8453", ...["bnb", "bsc", "bnbchain", "bnbsmartchain", "binance", "56"], ...RH_ALIASES, ...ARB_ALIASES, ...ARC_ALIASES].includes(chainArg)) fail("BAD_CHAIN", `Got "${chainArg}".`);
export const NET: keyof typeof NETWORKS = ["bnb", "bsc", "bnbchain", "bnbsmartchain", "binance", "56"].includes(chainArg)
  ? "bnb"
  : RH_ALIASES.includes(chainArg)
    ? "robinhood"
    : ARB_ALIASES.includes(chainArg)
      ? "arbitrum"
      : ARC_ALIASES.includes(chainArg)
        ? "arc"
        : "base";
export const NETWORK = NETWORKS[NET];

export const PAD = NETWORK.pad;
/** Necrolock's ERC-8021 builder code on Bankr: appended to launch calldata so the launch is credited to Necrolock. */
export const BUILDER_CODES = ["necrolock"];
export const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));

export const publicClient = createPublicClient({ chain: NETWORK.chain, transport: http(NETWORK.rpc, { timeout: 20_000, retryCount: 2 }) });

/** A coin's page on necrolock.fun (coins off Base carry ?chain=). */
export const coinPage = (token: string) => `https://necrolock.fun/token/${token}${NET === "base" ? "" : `?chain=${NET}`}`;

export function readClient() {
  return createLaunchClient({ chain: NET, publicClient, builderCodes: BUILDER_CODES } as never) as ReturnType<typeof createLaunchClient>;
}

/** A token address argument, checksummed; fails with BAD_TOKEN otherwise. */
export function tokenArg(v: string | undefined, usage: string): Address {
  if (!v) fail("MISSING_PARAM", usage);
  if (!isAddress(v, { strict: false })) fail("BAD_TOKEN", `Got "${v.slice(0, 60)}".`);
  return getAddress(v);
}

/** A positive decimal amount ("0.005"); fails with BAD_AMOUNT otherwise. */
export function amountArg(v: string | undefined, what: string): string {
  if (!v || !/^\d+(\.\d+)?$/.test(v.trim()) || !(Number(v) > 0)) fail("BAD_AMOUNT", `${what}: got "${String(v ?? "").slice(0, 30)}".`);
  return v.trim();
}

/** The user's Bankr wallet (ACCOUNT): an address only. Transactions are printed for Bankr to submit; nothing signs here. */
export function wallet() {
  const acct = process.env.ACCOUNT?.trim();
  if (!acct) fail("NO_WALLET");
  if (!isAddress(acct, { strict: false })) fail("BAD_ACCOUNT", `Got "${acct.slice(0, 60)}".`);
  return { address: getAddress(acct), client: readClient() };
}

/**
 * Prints transactions for the user's Bankr wallet. `value` is in wei (an integer string), as Bankr's arbitrary
 * transactions expect: an ETH decimal there made Bankr drop launches with a first buy.
 */
export function printForBankr(summary: string, txs: { step: string; to: Address; data: Hex; value?: bigint; gas?: bigint }[]) {
  console.log(`\nShow the user: ${summary}`);
  console.log(`Submit from their Bankr wallet, in order, waiting for each to confirm (ask for a yes first, except for a launch without a first buy):\n`);
  for (const tx of txs) {
    const value = tx.value ?? 0n;
    const body = { to: tx.to, data: tx.data, value: value.toString(), chainId: NETWORK.chain.id, ...(tx.gas ? { gas: tx.gas.toString() } : {}) };
    const send = value > 0n ? ` and send ${formatEther(value)} ${NETWORK.native} with it` : "";
    const gasText = tx.gas ? ` with gas limit ${tx.gas} (use it as given)` : "";
    console.log(`[${tx.step}] Submit this transaction on ${NETWORK.name}${send}${gasText}: ${JSON.stringify(body)}\n`);
  }
}

export const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
