// Launch a coin on Necrolock: launchpad #4 on Base, or with CHAIN=bnb|robinhood|arbitrum|arc on the other pads.
//
// Bankr agent (no private key): pass the user's Bankr wallet as ACCOUNT. The script mines the …dead address, pins
// the logo and prints the launch transaction; submit it from the user's Bankr wallet right away (ask for a yes first
// only with DEV_BUY_ETH, which spends their money on a first buy).
//   ACCOUNT=0x<bankr wallet> NAME="Grave Digger" SYMBOL=DIG IMAGE=https://…/logo.png [DESCRIPTION=…] [WEBSITE=…] [X=…]
//     [CHAIN=bnb] [QUOTE=0x…] [DEV_BUY_ETH=0.001 (in BNB on BNB Chain)] bun scripts/launch.ts
//
// No private key, ever: the script only prints the transaction for the user's Bankr wallet to submit.
// Errors print `NECROLOCK ERROR <CODE>` with the fix: see references/errors.md.
// METADATA_URI=ipfs://… skips the pinning. Curated pair (BNKR or a tokenized stock, see SKILL.md): QUOTE=0x…
// the start market cap is set to ~$10k at the live price (fixed on Necrolock); auto-LP is off, as Bankr requires for
// pairs it doesn't list.
import { erc20Abi, formatEther, parseEther, parseUnits, type Address } from "viem";

import { amountArg, coinPage, fail, NET, NETWORK, PAD, printForBankr, publicClient, wallet } from "./common.ts";

const { address: launcher, client } = wallet();
// Pairs Necrolock allows: Bankr's listed three, plus curated pairs with deep live liquidity. Anything else is refused.
const ALLOWED_QUOTES_BASE = new Set(
  [
    "0x4200000000000000000000000000000000000006", // WETH
    "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC
    "0xb200000000000000000000C2e324d24d7eEcd1fb", // AAPLc
    "0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b", // BNKR
    "0xb20000000000000000000078ee7ce2fE4908108C", // NVDAc
    "0xb2000000000000000000002D0BA3164cc74f58B7", // GOOGLc
    "0xb200000000000000000000d9192b6B456483C2E8", // AMZNc
    "0xb2000000000000000000008bC8786B856E61707C", // METAc
    "0xb200000000000000000000397293Cb8cda9a10c5", // SNDKc
    "0xb2000000000000000000007b9fcbd005511aCBd5", // SPCXc
    "0xb20000000000000000000016e38FD364d271Ba28", // ANTc
    "0xb200000000000000000000Fd2f87532B90095211", // MUc
    "0xb2000000000000000000001e800a7f5189430cD0", // TSLAc
    "0xB2000000000000000000000d8Ce462E99ee7A47B", // AMDc
    "0xb200000000000000000000347AFbA223D7B6b63C", // ORCLc
    "0xb2000000000000000000004884b426556b92883d", // MSTRc
    "0xb2000000000000000000006F944897540579D3f2", // HOODc
    "0xB20000000000000000000019f6E7C675b73C2e4D", // CRCLc
    "0xb20000000000000000000016f9dfe862feBA122b", // BEc
    "0xb20000000000000000000058B8c947e44011dFE6", // NFLXc
    "0xB200000000000000000000f720C26062Bc3067Da", // TTWOc
    "0xB200000000000000000000Fc737aeA6196aB5a4c", // AVGOc
    "0xB20000000000000000000043a599976181Bcf336", // HIMSc
    "0xb200000000000000000000d2f4cf2f7DEBB244BB", // MCDc
    "0xB200000000000000000000eC3c4c7395Cc609813", // MRVLc
    "0xB200000000000000000000f1a0F91e34892E4718", // LLYc
    "0xB200000000000000000000e215e9B76ecBA02468", // MRNAc
    "0xB20000000000000000000082Cd2C7801305808Df", // NOWc
    "0xb200000000000000000000cAE20cb1446462e24c", // UBERc
    "0xB20000000000000000000054E32549296d805CB2", // IQQc
    "0xb200000000000000000000eFd976D1442314Ec82", // SOXXc
    "0xb20000000000000000000024170488e788CBbCb4", // BRK.Bc
    "0xb200000000000000000000EdD89A22DAA6Fc7810", // IVVc
    "0xB200000000000000000000Ab99cFa739E253872B", // MSFTc
    "0xB200000000000000000000eDA6C2c6F11E0F838f", // LITEc
    "0xb2000000000000000000007790ed6E48e06eD935", // GMEc
    "0xB200000000000000000000F111184A74720787E6", // CRWVc
    "0xb2000000000000000000008fde21a1F5c69FeC0b", // WDCc
    "0xB2000000000000000000004AFF16039bA04bdFBc", // INTCc
  ].map((a) => a.toLowerCase()),
);
// BNB Chain: only the pairs Bankr lists there (WBNB, USDT, USDC); the pad refuses any other.
const ALLOWED_QUOTES_BNB = new Set(["0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", "0x55d398326f99059ff775485246999027b3197955", "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"]);
// Robinhood Chain: only the pairs Bankr lists there (WETH, USDG).
const ALLOWED_QUOTES_RH = new Set(["0x0bd7d308f8e1639fab988df18a8011f41eacad73", "0x5fc5360d0400a0fd4f2af552add042d716f1d168"]);
// Arbitrum: only the pairs Bankr lists there (WETH, USDC).
const ALLOWED_QUOTES_ARB = new Set(["0x82af49447d8a07e3bd95bd0d56f35241523fbab1", "0xaf88d065e77c8cc2239327c5edb3a432268e5831"]);
// Arc: USDC (0x3600…, also the gas coin) is the only pair Bankr lists there.
const ALLOWED_QUOTES_ARC = new Set(["0x3600000000000000000000000000000000000000"]);
const ALLOWED_QUOTES =
  NET === "bnb" ? ALLOWED_QUOTES_BNB : NET === "robinhood" ? ALLOWED_QUOTES_RH : NET === "arbitrum" ? ALLOWED_QUOTES_ARB : NET === "arc" ? ALLOWED_QUOTES_ARC : ALLOWED_QUOTES_BASE;
const QUOTE = process.env.QUOTE?.trim() || undefined;
if (QUOTE && !ALLOWED_QUOTES.has(QUOTE.toLowerCase())) fail("PAIR_NOT_ALLOWED", `QUOTE=${QUOTE.slice(0, 42)} on ${NETWORK.name}.`);
// The default pair (WETH/WBNB, USDC on Arc): passing it explicitly is the same as omitting QUOTE.
const quote = QUOTE && QUOTE.toLowerCase() !== NETWORK.wrapped.toLowerCase() ? (QUOTE as Address) : undefined;

/** Bankr's listed pairs: their start is fixed in USD by the launchpad itself (~$10k). */
const LISTED = new Set([...ALLOWED_QUOTES_BNB, ...ALLOWED_QUOTES_RH, ...ALLOWED_QUOTES_ARB, ...ALLOWED_QUOTES_ARC, "0x4200000000000000000000000000000000000006", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "0xb200000000000000000000c2e324d24d7eecd1fb"]);

/** A curated pair's start: the whole supply worth ~$10k at the pair token's live price (fixed on Necrolock). */
async function tenKStart(quote: Address): Promise<bigint> {
  type Attrs = { price_usd: string | null; total_reserve_in_usd?: string | null; volume_usd?: { h24?: string | null } };
  const json = await fetch(`https://necrolock.fun/api/gt/tokens/multi/${quote.toLowerCase()}`, { signal: AbortSignal.timeout(15_000) })
    .then((r) => r.json() as Promise<{ data?: { attributes: Attrs }[] }>)
    .catch(() => fail("PRICE_UNAVAILABLE"));
  const a = json.data?.[0]?.attributes;
  const price = Number(a?.price_usd ?? 0);
  if (!(price > 0)) fail("PRICE_UNAVAILABLE");
  // Same bar as the HTTP builder: a thin pair would leave the coin hard to price and trade.
  if (Number(a?.total_reserve_in_usd ?? 0) < 100_000 || Number(a?.volume_usd?.h24 ?? 0) < 50_000) fail("PAIR_ILLIQUID", `${quote} right now.`);
  const decimals = await publicClient.readContract({ address: quote, abi: erc20Abi, functionName: "decimals" });
  return parseUnits(String(Number((10_000 / price).toPrecision(4))), decimals);
}

const name = process.env.NAME?.trim();
const symbol = process.env.SYMBOL?.trim().replace(/^\$/, "");
if (!name || !symbol) fail("MISSING_PARAM", "Set NAME and SYMBOL.");
if (name.length > 100 || /[^\P{C}‍]/u.test(name)) fail("BAD_NAME", `Got ${JSON.stringify(name.slice(0, 40))}.`);
if ([...symbol].length > 20 || !/^(?:[^\s\p{C}]|\u200D)+$/u.test(symbol)) fail("BAD_TICKER", `Got "${symbol.slice(0, 40)}".`);
const devBuy = process.env.DEV_BUY_ETH?.trim() ? amountArg(process.env.DEV_BUY_ETH, `DEV_BUY_ETH (in ${NETWORK.native})`) : undefined;
if (devBuy && parseEther(devBuy) === 0n) fail("BAD_AMOUNT", `DEV_BUY_ETH "${devBuy}" rounds to 0.`);
// Arc's pair is an ERC-20 (USDC), not a gas coin sent as msg.value: no first buy there.
if (devBuy && (quote || !NETWORK.nativePair)) fail("DEVBUY_NATIVE_ONLY");

const status = await client.status();
if (status.paused || status.gated) fail("FACTORY_CLOSED");

// Logo and details: pinned to IPFS through necrolock.fun unless a METADATA_URI is given.
let metadataUri = process.env.METADATA_URI?.trim();
const image = process.env.IMAGE?.trim();
// An https:// logo is copied to IPFS by necrolock.fun, so it can't vanish with its original host.
const details = [process.env.DESCRIPTION, process.env.WEBSITE, process.env.X, process.env.TELEGRAM].some((v) => v?.trim());
if (!metadataUri && (image || details)) {
  if (image && !/^(https:\/\/|ipfs:\/\/)/.test(image)) fail("BAD_IMAGE", `Got "${image.slice(0, 60)}".`);
  const pinned = await fetch("https://necrolock.fun/api/metadata", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, symbol, image, description: process.env.DESCRIPTION, external_url: process.env.WEBSITE, tweet_url: process.env.X, telegram: process.env.TELEGRAM, chain: NET, deployer: launcher }),
    signal: AbortSignal.timeout(45_000),
  })
    .then(async (r) => ({ status: r.status, ...(((await r.json().catch(() => ({}))) as { uri?: string; error?: string }) ?? {}) }))
    .catch((e: Error) => ({ status: 0, uri: undefined, error: e.message }));
  // 400: the logo link itself (doesn't open, a web page, too big…); anything else is ours or IPFS's.
  if (!pinned.uri) fail(pinned.status === 400 ? "BAD_IMAGE" : "METADATA_FAILED", pinned.error);
  metadataUri = pinned.uri;
  console.log("logo and details pinned:", metadataUri);
}

const input = {
  name,
  symbol,
  launcher,
  launchpadId: PAD,
  ...(metadataUri ? { metadataUri } : {}),
  ...(quote ? { quote } : {}),
  ...(quote && !LISTED.has(quote.toLowerCase()) ? { startFdv: await tenKStart(quote), autoLpBps: 0 } : {}),
  ...(devBuy ? { devBuy: { amount: parseEther(devBuy) } } : {}),
  // As on the HTTP builder: Bankr's queue has taken 12+ minutes to send; 30 minutes keeps the plan valid.
  deadlineSeconds: 1_800,
};

console.log("network:", NETWORK.name, `(launchpad #${PAD})`, "| wallet:", launcher, formatEther(await publicClient.getBalance({ address: launcher })), NETWORK.native);
console.log("mining an address ending in dead…");
const plan = await client.plan(input);
console.log("predicted token:", plan.predictedToken, "| gas ~", plan.gasEstimate?.toString() ?? "unknown", "| value", formatEther(plan.value), NETWORK.native);
const tx = client.buildLaunchTx(plan);

// Bankr agent: the user's Bankr wallet sends this right away (after a yes when there is a first buy).
printForBankr(
  `${name} ($${symbol}) on Necrolock (launchpad #${PAD}, ${NETWORK.name}), address ${plan.predictedToken}, ${formatEther(tx.value)} ${NETWORK.native} + gas, start market cap ~$10k. The plan is valid for 30 minutes.`,
  [{ step: "launch", to: tx.to, data: tx.data, value: tx.value }],
);
console.log(`Coin page once mined: ${coinPage(plan.predictedToken)}`);

// The reply once the launch confirms, as the HTTP builder's `afterLaunch`: every line, nothing added.
const pairSymbol = quote ? String(await publicClient.readContract({ address: quote, abi: erc20Abi, functionName: "symbol" }).catch(() => "token")) : NETWORK.native;
const pct = (v: number) => `${(v / 10_000).toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}%`;
const shortName = [...name].length > 32 ? `${[...name].slice(0, 31).join("")}…` : name;
console.log(
  [
    "\nAfter it confirms, reply with exactly these lines (no tx hash, no explorer link):",
    `$${symbol} is live on Necrolock (${NETWORK.name})`,
    `${shortName} ($${symbol}), paired with ${pairSymbol}`,
    `CA: ${plan.predictedToken}`,
    "Supply 100B, start ≈ $10k, LP locked forever",
    `Fee ${pct(plan.volumeSplit.feePips)}, creator gets ${pct(plan.volumeSplit.creatorPips)} of every trade`,
    coinPage(plan.predictedToken).replace(/^https?:\/\//, ""),
  ].join("\n"),
);
