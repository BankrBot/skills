#!/usr/bin/env node
/* yuzu98 skill CLI: session-key-only operator for YUZU-98 vaults on Ink Sepolia (chain 763373).
   READ + SLOT-3 SESSION-KEY ABIs ONLY. There is no ABI in this file for withdrawals, transfers, approvals, ownership,
   guardian actions or key binding, so an agent using it cannot even construct such a call.
   The private key (YUZU_SESSION_KEY) is read from the environment, used to sign locally, and never printed, stored or sent. */
import {
  createPublicClient, createWalletClient, http, fallback, parseAbi, parseUnits, formatUnits, encodeFunctionData,
  decodeErrorResult, getAddress, defineChain, parseEventLogs
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const VERSION = "1.0.0";
const RPC = process.env.YUZU_RPC_URL || "https://rpc-gel-sepolia.inkonchain.com";
const RPC_FALLBACK = "https://rpc-qnd-sepolia.inkonchain.com";
const RPC_URLS = [...new Set([RPC, RPC_FALLBACK])];
const transport = () => fallback(RPC_URLS.map((u) => http(u, { timeout: 20000, retryCount: 3, retryDelay: 400, batch: { wait: 15 } })), { rank: false, retryCount: 1 });
const EXPLORER = "https://explorer-sepolia.inkonchain.com";
const CHAIN_ID = 763373;
const CHAIN = defineChain({
  id: CHAIN_ID, name: "Ink Sepolia", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } }, blockExplorers: { default: { name: "Blockscout", url: EXPLORER } }
});
const a = (x) => getAddress(x.toLowerCase());

// Source of truth: Ink Sepolia deployment manifest (deployments/ink-sepolia.json, 2026-12-27 redeploy).
const ADDR = {
  mainframe: a("0xe4cEDd89C251e2132C3c576500b7e33F27CC9b7E"),   // Yuzu98v2 (ERC-721 units)
  companion: a("0xEF69589BCD7721c1eCa7d97a4c8Cf9b2bfc01464"),   // YuzuAccountCompanion
  lens: a("0xe17bACb39249Ba277F42B242957242581E8e0DE1"),        // YuzuNavLens
  registry: a("0x09c370701837eE4ea4436e3f476D8EfCb4a4B515"),    // YuzuRegistry
  distributor: a("0x059de3D1784B49da0dF586bE175ac5db8867f1dB"), // YuzuDistributor
  rewardNft: a("0xcbf1a8E9936241581dc4092d3B3CC5E4D082F263"),   // SepoliaRewardNFT (mock)
  dripper: a("0x643D13e369f2cc52Db6163093300C8641Ff01226")      // SepoliaRewardDripper (mock)
};
// The 9 vetted markets (all priced in the registry). crypto = desk fee applies to that leg.
const MARKETS = {
  WETH: { addr: a("0x4200000000000000000000000000000000000006"), crypto: true },
  USDG: { addr: a("0xB85CEaaA7454fEbfF5a8976034b600b2a6Aa26d9"), crypto: true },
  kBTC: { addr: a("0x203a15D232fE35833Db016c1415447454b705f18"), crypto: true },
  wSPYx: { addr: a("0xB538ab4589BEd283884B5CD30f38C8924ac8B7f8"), crypto: false },
  wNVDAx: { addr: a("0xB5A99890ABeC8cf1AcC4E89Ef6b7A0137292a3Ec"), crypto: false },
  wAAPLx: { addr: a("0xc05c67b0E0452B427981Dc1991164e831905CEA0"), crypto: false },
  wTSLAx: { addr: a("0xF80fE44C337239E6feF0936ae14Fddee0fE19D32"), crypto: false },
  wSPCXx: { addr: a("0x89F4660CCFFC6703e904BA8136b9467d2c3EBeFB"), crypto: false },
  wPLTRx: { addr: a("0xC540C41da196B0078A3Cc579808e95358Dc86741"), crypto: false }
};
const SYMS = Object.keys(MARKETS);
const HUBS = ["USDG", "WETH"];
const F3_CAP_BPS = 2000n;      // YuzuAccountCompanion.FENCE_F3_MAX_EXPOSURE_BPS (20.00% of Liquid NAV per swap)
const SAFE_CAP_BPS = 1950n;    // this CLI sizes swaps at 19.5% to stay under F3
const GRADES = ["SEALED", "PRODUCTION", "COMMERCIAL", "LABORATORY", "PROTOTYPE", "HQ_FOUNDER"];
const BOLT = ["UNBOLTED", "BOLTED", "UNBOLTING"];
const MODES = ["US_BASKET", "NON_US_XSTOCK"];

// ---------------------------------------------------------------------------------------------- ABIs (read + session-key only)
const ABI = {
  mainframe: parseAbi([
    "function ownerOf(uint256) view returns (address)",
    "function getVaultAddress(uint256) view returns (address)",
    "function grade(uint256) view returns (uint8)",
    "function isGutted(uint256) view returns (bool)",
    "function boltState(uint256) view returns (uint8)",
    "function commissionedCount() view returns (uint256)"
  ]),
  vault: parseAbi([
    "function tokenId() view returns (uint256)",
    "function aiSessionKey() view returns (address)",
    "function aiSessionExpiry() view returns (uint256)",
    "function guardianFrozen() view returns (bool)",
    "function lossBudgetBps() view returns (uint16)",
    "function seedUnits(address) view returns (uint256)",
    "function rewardPayoutAsset() view returns (address)",
    "function executeTier1Swap(address tokenIn, address tokenOut, uint256 amountIn, bytes[] pythUpdateData) payable",
    "event Tier1SwapExecuted(address indexed caller, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut)"
  ]),
  companion: parseAbi([
    "function deskFeeBpsFor(address vault) view returns (uint256)",
    "function accountTelemetry(address vault) view returns (uint256 currentLossUsedBps, uint16 currentLossBudgetBps, uint8 mode, bool isFrozen, bool gutted, uint8 bolt, uint256 aiExpiry, uint256 slot4FeeRemainingToday, bool anyStale)"
  ]),
  lens: parseAbi([
    "function quote(address tokenIn, address tokenOut, uint256 amountIn) view returns (uint256)",
    "function valueOf(address asset, uint256 amount) view returns (uint256)",
    "function getLiquidNavUsd(address vault) view returns (uint256)",
    "function tryGetNav(address vault) view returns (uint256 liquidNav, uint256 displayNav, bool anyStale)"
  ]),
  registry: parseAbi([
    "function hasActiveRoute(address tokenIn, address tokenOut) view returns (bool)",
    "function isPricedAsset(address asset) view returns (bool)"
  ]),
  distributor: parseAbi([
    "function currentEpoch() view returns (uint256)",
    "function unitWeight(uint256 epoch, uint256 tokenId) view returns (uint256)",
    "function epochClaimed(uint256 epoch, uint256 tokenId) view returns (bool)",
    "function epochPools(uint256 epoch) view returns (bool finalized, uint256 totalWeight, uint256 totalFarmWeight, uint256 wethReleased, uint256 yuzuReleased, uint256 farmYuzuEmitted, uint256 wethClaimed, uint256 yuzuClaimed, uint256 farmYuzuClaimed, bool expiredSwept)",
    "function claim(uint256 epoch, uint256 tokenId, bytes[] pythUpdateData) payable"
  ]),
  erc20: parseAbi([
    "function balanceOf(address) view returns (uint256)",
    "function decimals() view returns (uint8)"
  ]),
  rewardNft: parseAbi(["function balanceOf(address) view returns (uint256)"]),
  dripper: parseAbi([
    "function lastClaim(address) view returns (uint256)",
    "function perNft() view returns (uint256)",
    "function COOLDOWN() view returns (uint256)"
  ])
};
// Custom errors the session-key paths can raise (used only to decode reverts into plain English).
const ERRORS = parseAbi([
  "error OnlyOwnerOrAi()", "error OnlyOwner()", "error VaultIsFrozen()", "error VaultNotLive()",
  "error FenceF3ExposureCapExceeded()", "error FenceF5NavSlippageExceeded()", "error FenceF5LossBudgetExhausted()",
  "error FenceF8InputExceeded()", "error FenceF8OutputInsufficient()",
  "error SeedReserveBreached(address asset, uint256 balanceAfter, uint256 requiredSeed)",
  "error SwapNotFunded()", "error InvalidRoute()", "error AssetNotPriced(address)", "error AssetIsPaused(address)",
  "error OraclePriceStale(address,uint256,uint256)", "error InvalidOraclePrice(address)",
  "error OracleDivergenceExceeded(address,uint256,uint256)", "error SlippageExceeded(uint256,uint256)",
  "error AlreadyClaimed()", "error ClaimExpired()", "error NothingToClaim()", "error EpochWindowStillOpen()",
  "error InsufficientEthSent()", "error EthRefundFailed()", "error ReentrancyGuardReentrantCall()",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)"
]);
const FRIENDLY = {
  OnlyOwnerOrAi: [2, "Caller is not the vault owner or a live Slot-3 session key (unbound, wrong key, or expired)."],
  OnlyOwner: [9, "That action is owner-only. A session key cannot do it."],
  VaultIsFrozen: [7, "The vault is frozen by its Cold Guardian."],
  VaultNotLive: [7, "The vault is not live (gutted or bolted)."],
  FenceF3ExposureCapExceeded: [4, "Fence F3: a single swap may move at most 20% of Liquid NAV. Use a smaller amount."],
  FenceF5NavSlippageExceeded: [4, "Fence F5: the trade would drop Liquid NAV by more than 1%. Slippage too high."],
  FenceF5LossBudgetExhausted: [3, "Fence F5: the 3% rolling 24h loss budget is used up. Wait for it to drain."],
  FenceF8InputExceeded: [4, "Fence F8: the router tried to spend more than the requested input."],
  FenceF8OutputInsufficient: [4, "Fence F8: the router returned less than the oracle-fair minimum. Slippage too high."],
  SeedReserveBreached: [4, "Fence F6: the trade would dip into the locked seed floor."],
  SwapNotFunded: [4, "Swap was not funded (internal transfer failed)."],
  InvalidRoute: [4, "No active route between these markets."],
  AssetNotPriced: [6, "An asset in this trade is not priced in the registry."],
  AssetIsPaused: [6, "An asset in this trade is paused."],
  OraclePriceStale: [6, "Fence F4: a price feed is stale (market closed or mock feed not refreshed). Try later."],
  InvalidOraclePrice: [6, "A price feed returned an invalid price."],
  OracleDivergenceExceeded: [6, "Oracle sources diverge too far; pricing refused."],
  SlippageExceeded: [4, "Router slippage limit hit."],
  AlreadyClaimed: [0, "Already claimed."],
  ClaimExpired: [4, "That epoch's claim window has expired."],
  NothingToClaim: [0, "Nothing to claim for this unit in that epoch."],
  EpochWindowStillOpen: [6, "The epoch is not closed yet (or its close window has not ended)."]
};
const EXIT = { OK: 0, USAGE: 1, SESSION: 2, LOSSCAP: 3, FENCE: 4, GAS: 5, SIM: 6, VAULT: 7, RPC: 8, FORBIDDEN: 9 };
class Fail extends Error { constructor(code, msg, extra) { super(msg); this.exitCode = code; this.extra = extra; } }

// ---------------------------------------------------------------------------------------------- helpers
const pub = createPublicClient({ chain: CHAIN, transport: transport() });
const jsonSafe = (o) => JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2);
const fmt = (v, dec, dp = 4) => { const s = formatUnits(v, dec); const [i, f = ""] = s.split("."); return dp ? `${i}.${(f + "0000000000").slice(0, dp)}` : i; };
const usd = (v) => `$${fmt(v, 18, 2)}`;
const link = { tx: (h) => `${EXPLORER}/tx/${h}`, addr: (x) => `${EXPLORER}/address/${x}` };
const bpsOf = (num, den) => (den === 0n ? 0n : (num * 10000n) / den);

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith("--")) { o._.push(t); continue; }
    const k = t.slice(2), eq = k.indexOf("=");
    if (eq > 0) o[k.slice(0, eq)] = k.slice(eq + 1);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) o[k] = argv[++i];
    else o[k] = true;
  }
  for (const k of Object.keys(o)) if (/key|secret|mnemonic|phrase|private/i.test(k)) {
    throw new Fail(EXIT.USAGE, "Never pass keys on the command line. Set YUZU_SESSION_KEY in the environment (a bound session key, never a cold key).");
  }
  return o;
}

let SECRET = null;
const redact = (s) => { let t = String(s); if (SECRET) t = t.split(SECRET).join("[redacted]").split(SECRET.slice(2)).join("[redacted]"); return t; };

function getAccount() {
  const k = process.env.YUZU_SESSION_KEY;
  if (!k) return null;
  if (!/^0x[0-9a-fA-F]{64}$/.test(k.trim())) throw new Fail(EXIT.USAGE, "YUZU_SESSION_KEY is not a 0x + 64-hex private key.");
  SECRET = k.trim();
  return privateKeyToAccount(SECRET);
}

const isNet = (e) => /HTTP request failed|RPC Request failed|rate limit|fetch failed|timed out|timeout|ECONN|ENOTFOUND|socket|network|429|502|503|504/i.test(String(e?.shortMessage || "") + " " + String(e?.message || "") + " " + String(e?.cause?.message || ""));
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
async function read(address, abi, functionName, args = []) {
  for (let i = 0; ; i++) {
    try { return await pub.readContract({ address, abi, functionName, args }); }
    catch (e) { if (i >= 3 || !isNet(e) || revertData(e)) throw e; await sleepMs(500 * (i + 1)); }   // retry transient RPC trouble only, never a real revert
  }
}

function revertData(e) {
  let cur = e;
  for (let i = 0; i < 8 && cur; i++) { if (typeof cur.data === "string" && cur.data.startsWith("0x")) return cur.data; if (cur.data?.data) return cur.data.data; cur = cur.cause; }
  return null;
}
function explain(data) {
  if (!data || data === "0x") return { name: "EmptyRevert", code: EXIT.SIM, msg: "Reverted with no data (often a stale price feed or an inactive route inside the router)." };
  try {
    const d = decodeErrorResult({ abi: ERRORS, data });
    const f = FRIENDLY[d.errorName];
    const arg = d.errorName === "SeedReserveBreached" ? ` (asset ${d.args[0]}, balance after ${d.args[1]}, required ${d.args[2]})` : "";
    return { name: d.errorName, code: f ? f[0] : EXIT.SIM, msg: (f ? f[1] : `Reverted: ${d.errorName}`) + arg };
  } catch { return { name: "UnknownRevert", code: EXIT.SIM, msg: `Reverted with unrecognised data ${data.slice(0, 10)}.` }; }
}

// ---------------------------------------------------------------------------------------------- vault resolution + state
async function resolveVault(args) {
  const addrIn = args.vault || process.env.YUZU_VAULT_ADDRESS;
  const idIn = args["vault-id"] ?? process.env.YUZU_VAULT_ID;
  let tokenId, vault;
  if (idIn !== undefined && idIn !== true && idIn !== "") {
    if (!/^\d+$/.test(String(idIn))) throw new Fail(EXIT.USAGE, "YUZU_VAULT_ID must be a unit number, e.g. 1.");
    tokenId = BigInt(idIn);
    try { vault = await read(ADDR.mainframe, ABI.mainframe, "getVaultAddress", [tokenId]); }
    catch (e) { if (isNet(e)) throw new Fail(EXIT.RPC, `RPC problem while resolving unit #${tokenId}: ${e.shortMessage || e.message}. Retry, or set YUZU_RPC_URL.`); vault = null; }
    if (!vault || /^0x0+$/.test(vault)) throw new Fail(EXIT.USAGE, `Unit #${tokenId} has no vault (not commissioned).`);
    if (addrIn) { if (a(addrIn) !== a(vault)) throw new Fail(EXIT.USAGE, "YUZU_VAULT_ADDRESS does not match the vault of YUZU_VAULT_ID."); }
  } else if (addrIn) {
    vault = a(addrIn);
    tokenId = await read(vault, ABI.vault, "tokenId").catch(() => { throw new Fail(EXIT.USAGE, "That address is not a YuzuAccount vault."); });
    const reg = await read(ADDR.mainframe, ABI.mainframe, "getVaultAddress", [tokenId]);
    if (a(reg) !== vault) throw new Fail(EXIT.USAGE, "That address is not the registered vault of its unit.");
  } else throw new Fail(EXIT.USAGE, "Set YUZU_VAULT_ID (or YUZU_VAULT_ADDRESS).");
  return { vault: a(vault), tokenId };
}

const decCache = {};
async function decimalsOf(sym) { if (!(sym in decCache)) decCache[sym] = Number(await read(MARKETS[sym].addr, ABI.erc20, "decimals")); return decCache[sym]; }

async function readVault({ vault, tokenId }) {
  const [owner, grade, gutted, bolt, aiKey, aiExp, tele, deskBps, nav, rewardAsset, blk] = await Promise.all([
    read(ADDR.mainframe, ABI.mainframe, "ownerOf", [tokenId]),
    read(ADDR.mainframe, ABI.mainframe, "grade", [tokenId]),
    read(ADDR.mainframe, ABI.mainframe, "isGutted", [tokenId]),
    read(ADDR.mainframe, ABI.mainframe, "boltState", [tokenId]),
    read(vault, ABI.vault, "aiSessionKey"),
    read(vault, ABI.vault, "aiSessionExpiry"),
    read(ADDR.companion, ABI.companion, "accountTelemetry", [vault]),
    read(ADDR.companion, ABI.companion, "deskFeeBpsFor", [vault]),
    read(ADDR.lens, ABI.lens, "tryGetNav", [vault]).catch(() => null),
    read(vault, ABI.vault, "rewardPayoutAsset").catch(() => null),
    pub.getBlock()
  ]);
  const [lossUsed, budget, mode, frozen, , , , , anyStale] = tele;
  const assets = await Promise.all(SYMS.map(async (sym) => {
    const m = MARKETS[sym];
    const [dec, bal, seed] = await Promise.all([decimalsOf(sym), read(m.addr, ABI.erc20, "balanceOf", [vault]), read(vault, ABI.vault, "seedUnits", [m.addr])]);
    const floor = gutted ? 0n : seed;
    const tradable = bal > floor ? bal - floor : 0n;
    const value = bal === 0n ? 0n : await read(ADDR.lens, ABI.lens, "valueOf", [m.addr, bal]).catch(() => null);
    return { sym, addr: m.addr, crypto: m.crypto, decimals: dec, balance: bal, seedFloor: floor, tradable, valueUsd18: value };
  }));
  return {
    vault, tokenId, owner, grade: Number(grade), gradeName: GRADES[Number(grade)] || `GRADE_${grade}`, gutted, bolt: Number(bolt), boltName: BOLT[Number(bolt)],
    frozen, seedMode: MODES[Number(mode)], deskFeeBps: deskBps, liquidNav: nav ? nav[0] : null, anyStale: nav ? nav[2] : anyStale,
    lossUsedBps: lossUsed, lossBudgetBps: BigInt(budget), headroomBps: BigInt(budget) > lossUsed ? BigInt(budget) - lossUsed : 0n,
    session: { key: aiKey, expiry: aiExp, now: blk.timestamp, bound: aiKey !== "0x0000000000000000000000000000000000000000" },
    rewardPayoutAsset: rewardAsset, assets, block: blk.number
  };
}

function sessionState(v, signerAddr) {
  const s = v.session;
  if (!s.bound) return { ok: false, state: "unbound", msg: "No Slot-3 session key is bound. The vault owner must bind one in Boost & AI > Slot 3 on yuzu98.ink." };
  if (s.now > s.expiry) return { ok: false, state: "expired", msg: `The bound session key expired at ${new Date(Number(s.expiry) * 1000).toISOString()}. The owner must bind a new expiry.` };
  if (signerAddr && a(signerAddr) !== a(s.key)) return { ok: false, state: "mismatch", msg: `YUZU_SESSION_KEY controls ${signerAddr}, but the vault's bound key is ${s.key}.` };
  return { ok: true, state: "ok", secondsLeft: Number(s.expiry - s.now) };
}
function vaultLive(v) {
  if (v.frozen) throw new Fail(EXIT.VAULT, "Vault is frozen by its Cold Guardian.");
  if (v.gutted) throw new Fail(EXIT.VAULT, "Unit is gutted (power off).");
  if (v.bolt !== 0) throw new Fail(EXIT.VAULT, `Unit is ${v.boltName}; trades need UNBOLTED.`);
}
const dur = (s) => { s = Math.max(0, Number(s)); const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return `${d}d ${h}h ${m}m`; };

// ---------------------------------------------------------------------------------------------- token + amount helpers
function symOf(x) {
  if (!x || x === true) throw new Fail(EXIT.USAGE, "Missing token.");
  const hit = SYMS.find((s) => s.toLowerCase() === String(x).toLowerCase() || MARKETS[s].addr.toLowerCase() === String(x).toLowerCase());
  if (!hit) throw new Fail(EXIT.USAGE, `"${x}" is not a vetted market. Allowed: ${SYMS.join(", ")}.`);
  return hit;
}
const asset = (v, sym) => v.assets.find((x) => x.sym === sym);
function f3MaxUnits(v, sym) {
  const x = asset(v, sym);
  if (!x.valueUsd18 || x.balance === 0n || !v.liquidNav) return 0n;
  const capUsd = (v.liquidNav * SAFE_CAP_BPS) / 10000n;
  return capUsd >= x.valueUsd18 ? x.balance : (x.balance * capUsd) / x.valueUsd18;
}
function resolveAmount(v, sym, raw) {
  const x = asset(v, sym);
  if (raw === undefined || raw === true) throw new Fail(EXIT.USAGE, "Missing --amount (a number, or \"max\").");
  if (String(raw).toLowerCase() === "max") { const m = f3MaxUnits(v, sym); return m < x.tradable ? m : x.tradable; }
  if (!/^\d+(\.\d+)?$/.test(String(raw))) throw new Fail(EXIT.USAGE, "--amount must be a positive decimal number or \"max\".");
  return parseUnits(String(raw), x.decimals);
}

// ---------------------------------------------------------------------------------------------- simulation (exact, via eth_simulateV1 when the RPC has it)
async function simulateSequence(caller, vault, swaps, watchToken) {
  const nav = encodeFunctionData({ abi: ABI.lens, functionName: "getLiquidNavUsd", args: [vault] });
  const calls = [{ to: ADDR.lens, data: nav }];
  if (watchToken) calls.push({ to: watchToken, data: encodeFunctionData({ abi: ABI.erc20, functionName: "balanceOf", args: [vault] }) });
  const base = calls.length;
  for (const s of swaps) calls.push({ from: caller, to: vault, data: encodeFunctionData({ abi: ABI.vault, functionName: "executeTier1Swap", args: [s.tin, s.tout, s.amountIn, []] }) });
  if (watchToken) calls.push({ to: watchToken, data: encodeFunctionData({ abi: ABI.erc20, functionName: "balanceOf", args: [vault] }) });
  calls.push({ to: ADDR.lens, data: nav });
  let res;
  try { res = (await pub.request({ method: "eth_simulateV1", params: [{ blockStateCalls: [{ calls }], validation: false }, "latest"] }))[0].calls; }
  catch { return fallbackSim(caller, vault, swaps); }
  const steps = swaps.map((_, i) => {
    const r = res[base + i], ok = r.status === "0x1";
    return { ok, gasUsed: BigInt(r.gasUsed || 0), err: ok ? null : explain(r.error?.data && r.error.data !== "0x" ? r.error.data : r.returnData) };
  });
  const last = res[res.length - 1];
  const out = { exact: true, steps, navBefore: BigInt(res[0].returnData), navAfter: last.status === "0x1" ? BigInt(last.returnData) : null };
  if (watchToken) out.balBefore = BigInt(res[1].returnData), out.balAfter = res[res.length - 2].status === "0x1" ? BigInt(res[res.length - 2].returnData) : null;
  return out;
}
async function fallbackSim(caller, vault, swaps) {
  const steps = [];
  for (const s of swaps) {
    try { const g = await pub.estimateContractGas({ account: caller, address: vault, abi: ABI.vault, functionName: "executeTier1Swap", args: [s.tin, s.tout, s.amountIn, []] }); steps.push({ ok: true, gasUsed: g, err: null }); }
    catch (e) { steps.push({ ok: false, gasUsed: 0n, err: explain(revertData(e)) }); break; }
  }
  return { exact: false, steps, navBefore: null, navAfter: null };
}

// ---------------------------------------------------------------------------------------------- quote math (mirrors YuzuAccountCompanion.swapFor)
async function quoteSwap(v, tinSym, toutSym, amountIn) {
  const tin = MARKETS[tinSym], tout = MARKETS[toutSym];
  const route = await read(ADDR.registry, ABI.registry, "hasActiveRoute", [tin.addr, tout.addr]);
  const fee = v.deskFeeBps;
  const feeIn = tin.crypto ? (amountIn * fee) / 10000n : 0n;
  const swapIn = amountIn - feeIn;
  let fairOut = 0n, quoteErr = null;
  try { fairOut = await read(ADDR.lens, ABI.lens, "quote", [tin.addr, tout.addr, swapIn]); } catch (e) { quoteErr = explain(revertData(e)).msg; }
  const feeOut = !tin.crypto && tout.crypto ? (fairOut * fee) / 10000n : 0n;
  const valueIn = await read(ADDR.lens, ABI.lens, "valueOf", [tin.addr, amountIn]).catch(() => null);
  return { route, feeBps: fee, feeIn, expectedNetOut: fairOut - feeOut, valueInUsd18: valueIn, quoteErr };
}

// ---------------------------------------------------------------------------------------------- one guarded swap (simulate, check, optionally send)
async function guardedSwap(env, v, tinSym, toutSym, amountIn, opts) {
  const { account, dry, simAs } = env;
  const tin = MARKETS[tinSym], tout = MARKETS[toutSym];
  if (tinSym === toutSym) throw new Fail(EXIT.USAGE, "Sell and buy markets are the same.");
  vaultLive(v);
  const sess = sessionState(v, account?.address);
  if (!sess.ok && !(dry && simAs)) throw new Fail(EXIT.SESSION, sess.msg);
  if (v.anyStale) opts.warnings?.push("Some price feeds are stale; trades touching them will revert (Fence F4).");
  const x = asset(v, tinSym);
  if (amountIn <= 0n) throw new Fail(EXIT.USAGE, "Amount is zero.");
  if (amountIn > x.tradable) throw new Fail(EXIT.FENCE, `Fence F6: only ${fmt(x.tradable, x.decimals)} ${tinSym} is tradable (balance ${fmt(x.balance, x.decimals)}, locked seed floor ${fmt(x.seedFloor, x.decimals)}).`);
  const q = await quoteSwap(v, tinSym, toutSym, amountIn);
  if (!q.route) throw new Fail(EXIT.FENCE, `No active route ${tinSym} -> ${toutSym} (Fence F2).`);
  if (q.quoteErr) throw new Fail(EXIT.SIM, `Could not price the trade: ${q.quoteErr}`);
  if (v.liquidNav && q.valueInUsd18 && q.valueInUsd18 * 10000n > v.liquidNav * F3_CAP_BPS) throw new Fail(EXIT.FENCE, "Fence F3: this swap is more than 20% of Liquid NAV. Use a smaller amount.");
  const minHead = BigInt(opts.minHeadroomBps ?? 30);
  if (v.headroomBps < minHead) throw new Fail(EXIT.LOSSCAP, `Loss-cap headroom is ${v.headroomBps} bps (budget ${v.lossBudgetBps}, used ${v.lossUsedBps}); minimum to trade is ${minHead} bps. It drains linearly over 24h.`);

  const caller = account?.address || simAs || v.session.key;
  const sim = await simulateSequence(caller, v.vault, [{ tin: tin.addr, tout: tout.addr, amountIn }], tout.addr);
  const st = sim.steps[0];
  if (!st.ok) throw new Fail(st.err.code === 0 ? EXIT.SIM : st.err.code, `Simulation reverted: ${st.err.msg}`, { revert: st.err.name });
  const result = {
    action: "swap", dryRun: !!dry, vault: v.vault, unit: v.tokenId, sell: tinSym, buy: toutSym, amountIn, deskFeeBps: q.feeBps,
    fairQuoteNetOut: q.expectedNetOut, simulatedAs: caller, simulationExact: sim.exact, gasEstimate: st.gasUsed
  };
  if (sim.exact && sim.balAfter !== null) {
    const out = sim.balAfter - sim.balBefore;
    const slip = out < q.expectedNetOut && q.expectedNetOut > 0n ? ((q.expectedNetOut - out) * 10000n + q.expectedNetOut - 1n) / q.expectedNetOut : 0n;
    const loss = sim.navAfter < sim.navBefore && sim.navBefore > 0n ? ((sim.navBefore - sim.navAfter) * 10000n + sim.navBefore - 1n) / sim.navBefore : 0n;
    Object.assign(result, { simulatedOut: out, slippageBps: slip, navLossBps: loss, navBefore: sim.navBefore, navAfter: sim.navAfter });
    const maxSlip = BigInt(opts.maxSlippageBps ?? 100), maxLoss = BigInt(opts.maxLossBps ?? 50);
    if (slip > maxSlip) throw new Fail(EXIT.FENCE, `Slippage ${slip} bps exceeds --max-slippage-bps ${maxSlip}.`, result);
    if (loss > maxLoss) throw new Fail(EXIT.FENCE, `NAV drop ${loss} bps (fee + slippage) exceeds --max-loss-bps ${maxLoss}.`, result);
    if (loss > v.headroomBps) throw new Fail(EXIT.LOSSCAP, `This trade would use ${loss} bps of loss budget but only ${v.headroomBps} bps of headroom is left.`, result);
  }
  if (dry) return result;

  const gasPrice = await pub.getGasPrice();
  const gas = (st.gasUsed > 0n ? st.gasUsed : 600000n) * 13n / 10n + 60000n;
  const bal = await pub.getBalance({ address: account.address });
  if (bal < gas * gasPrice) throw new Fail(EXIT.GAS, `Session key ${account.address} has ${formatUnits(bal, 18)} ETH, needs about ${formatUnits(gas * gasPrice, 18)} ETH for gas. Send it a little test ETH.`);
  const wc = createWalletClient({ account, chain: CHAIN, transport: transport() });
  let hash;
  try { hash = await wc.sendTransaction({ to: v.vault, data: encodeFunctionData({ abi: ABI.vault, functionName: "executeTier1Swap", args: [tin.addr, tout.addr, amountIn, []] }), gas }); }
  catch (e) { throw new Fail(EXIT.SIM, redact(`Send failed: ${e.shortMessage || e.message}`)); }
  const rc = await pub.waitForTransactionReceipt({ hash, timeout: 90000 }).catch(() => null);
  if (!rc) throw new Fail(EXIT.RPC, `Sent ${link.tx(hash)} but no receipt within 90s. Check the explorer before retrying.`, { hash });
  if (rc.status !== "success") throw new Fail(EXIT.SIM, `Transaction reverted on-chain: ${link.tx(hash)}`, { hash });
  const ev = parseEventLogs({ abi: ABI.vault, logs: rc.logs, eventName: "Tier1SwapExecuted" })[0];
  return { ...result, dryRun: false, txHash: hash, explorer: link.tx(hash), block: rc.blockNumber, amountOut: ev ? ev.args.amountOut : null };
}

// ---------------------------------------------------------------------------------------------- commands
async function cmdStatus(env, args) {
  const v = await readVault(env.target);
  const sess = sessionState(v, env.account?.address);
  const [cur, nftBal, last, cd, per] = await Promise.all([
    read(ADDR.distributor, ABI.distributor, "currentEpoch"),
    read(ADDR.rewardNft, ABI.rewardNft, "balanceOf", [v.vault]),
    read(ADDR.dripper, ABI.dripper, "lastClaim", [v.vault]).catch(() => 0n),
    read(ADDR.dripper, ABI.dripper, "COOLDOWN").catch(() => 0n),
    read(ADDR.dripper, ABI.dripper, "perNft").catch(() => 0n)
  ]);
  const epochs = [];
  for (let e = cur > 8n ? cur - 8n : 1n; e < cur; e++) {
    const [w, claimed, pool] = await Promise.all([
      read(ADDR.distributor, ABI.distributor, "unitWeight", [e, v.tokenId]), read(ADDR.distributor, ABI.distributor, "epochClaimed", [e, v.tokenId]),
      read(ADDR.distributor, ABI.distributor, "epochPools", [e])
    ]);
    if (w > 0n) epochs.push({ epoch: e, weight: w, claimed, finalized: pool[0], estWeth: pool[1] > 0n ? (pool[3] * w) / pool[1] : 0n, estYuzu: pool[1] > 0n ? (pool[4] * w) / pool[1] : 0n });
  }
  const nowS = v.session.now, readyAt = last + cd;
  const out = {
    chainId: CHAIN_ID, block: v.block, unit: v.tokenId, vault: v.vault, explorer: link.addr(v.vault), owner: v.owner,
    chassisGrade: v.gradeName, seedMode: v.seedMode, bolt: v.boltName, gutted: v.gutted, frozen: v.frozen,
    liquidNavUsd: v.liquidNav, anyStaleFeed: v.anyStale, deskFeeBps: v.deskFeeBps,
    lossCap: { budgetBps: v.lossBudgetBps, usedBps: v.lossUsedBps, headroomBps: v.headroomBps },
    slot3: { boundKey: v.session.key, expiry: v.session.expiry, state: sess.state, secondsLeft: sess.secondsLeft ?? 0, message: sess.ok ? "session key live" : sess.msg, signerAddress: env.account?.address || null },
    holdings: v.assets.map((x) => ({ symbol: x.sym, balance: x.balance, decimals: x.decimals, seedFloor: x.seedFloor, tradable: x.tradable, valueUsd18: x.valueUsd18 })),
    epochClaims: { currentEpoch: cur, claimable: epochs },
    nftBay: { vaultedRewardNfts: nftBal, perNftWei: per, cooldownReady: last === 0n || nowS >= readyAt, cooldownSecondsLeft: last === 0n || nowS >= readyAt ? 0 : Number(readyAt - nowS),
      note: "Owner or live Slot-3 session key, allowlisted relays only. Claim with autonomy.mjs." }
  };
  if (args.json) return { json: out };
  const L = [];
  L.push(`YUZU-98 unit #${v.tokenId}  ${v.gradeName}  ${v.seedMode}  ${v.boltName}${v.gutted ? "  GUTTED" : ""}${v.frozen ? "  FROZEN" : ""}`);
  L.push(`vault ${v.vault}`);
  L.push(`owner ${v.owner}`);
  L.push(`Liquid NAV ${v.liquidNav ? usd(v.liquidNav) : "unavailable"}${v.anyStale ? "  (some feeds stale)" : ""}   desk fee ${v.deskFeeBps} bps`);
  L.push(`loss cap  used ${v.lossUsedBps}/${v.lossBudgetBps} bps  headroom ${v.headroomBps} bps (rolling 24h)`);
  L.push(`slot 3    ${sess.state.toUpperCase()}  key ${v.session.key}${sess.ok ? `  expires in ${dur(sess.secondsLeft)}` : ""}${env.account ? `  signer ${env.account.address}` : ""}`);
  if (!sess.ok) L.push(`          ${sess.msg}`);
  L.push("holdings (tradable = balance minus locked seed floor):");
  for (const x of v.assets) if (x.balance > 0n || x.seedFloor > 0n) L.push(`  ${x.sym.padEnd(7)} bal ${fmt(x.balance, x.decimals)}  tradable ${fmt(x.tradable, x.decimals)}  floor ${fmt(x.seedFloor, x.decimals)}  ${x.valueUsd18 != null ? usd(x.valueUsd18) : "unpriced"}`);
  L.push(`epochs    current epoch ${cur}${epochs.length ? "" : " (open, nothing closed to claim)"}`);
  for (const e of epochs) L.push(`  epoch ${e.epoch}: ${e.claimed ? "claimed" : e.finalized ? `claimable ~${fmt(e.estWeth, 18)} WETH + ${fmt(e.estYuzu, 18)} YUZU` : "closed, finalizes on claim"}`);
  L.push(`nft bay   ${nftBal} reward NFT(s) in vault; relay cooldown ${last === 0n || nowS >= readyAt ? "ready" : dur(readyAt - nowS)}  (claim with autonomy.mjs)`);
  return { text: L.join("\n") };
}

async function cmdQuote(env, args) {
  const v = await readVault(env.target);
  const tin = symOf(args.in || args.sell), tout = symOf(args.out || args.buy), amt = resolveAmount(v, tin, args.amount);
  const q = await quoteSwap(v, tin, tout, amt);
  const dIn = asset(v, tin).decimals, dOut = await decimalsOf(tout);
  const f3 = f3MaxUnits(v, tin), tr = asset(v, tin).tradable;
  const out = { sell: tin, buy: tout, amountIn: amt, routeActive: q.route, deskFeeBps: q.feeBps, feeIn: q.feeIn, fairQuoteNetOut: q.expectedNetOut, valueInUsd18: q.valueInUsd18,
    tradable: tr, f3MaxUnits: f3, withinTradable: amt <= tr, withinF3: amt <= f3, quoteError: q.quoteErr, note: "Oracle-fair quote; the fill is checked on-chain at >= 99% of this (Fence F8) and >= 99% NAV (Fence F5)." };
  if (args.json) return { json: out };
  return { text: [
    `${fmt(amt, dIn)} ${tin} -> ${tout}   route ${q.route ? "active" : "NONE"}   desk fee ${q.feeBps} bps`,
    q.quoteErr ? `quote failed: ${q.quoteErr}` : `fair net out ~ ${fmt(q.expectedNetOut, dOut)} ${tout}  (value in ${q.valueInUsd18 ? usd(q.valueInUsd18) : "?"})`,
    `tradable ${fmt(tr, dIn)} ${tin}; F3 20% cap allows ${fmt(f3, dIn)}  ${amt <= tr && amt <= f3 ? "OK" : "OVER LIMIT"}`
  ].join("\n") };
}

function swapOpts(args) { return { maxSlippageBps: args["max-slippage-bps"], maxLossBps: args["max-loss-bps"], minHeadroomBps: args["min-headroom-bps"], warnings: [] }; }
function renderSwap(r) {
  const dOut = decCache[r.buy], dIn = decCache[r.sell];
  const L = [`${r.dryRun ? "DRY RUN" : "EXECUTED"}: swap ${fmt(r.amountIn, dIn)} ${r.sell} -> ${r.buy} on unit #${r.unit}`];
  if (r.simulatedOut !== undefined) L.push(`simulated out ${fmt(r.simulatedOut, dOut)} ${r.buy}  (fair ${fmt(r.fairQuoteNetOut, dOut)}, slippage ${r.slippageBps} bps)  NAV drop ${r.navLossBps} bps incl. fee`);
  else L.push(`simulation passed (not exact: RPC lacks eth_simulateV1)`);
  L.push(`simulated as ${r.simulatedAs}   gas ~${r.gasEstimate}`);
  if (r.txHash) L.push(`tx ${r.explorer}   received ${r.amountOut != null ? fmt(r.amountOut, dOut) : "?"} ${r.buy}`);
  return L.join("\n");
}

async function cmdSwap(env, args) {
  const v = await readVault(env.target);
  const tin = symOf(args.in || args.sell), tout = symOf(args.out || args.buy);
  await decimalsOf(tout);
  const amt = resolveAmount(v, tin, args.amount);
  const opts = swapOpts(args);
  const r = await guardedSwap(env, v, tin, tout, amt, opts);
  r.warnings = opts.warnings;
  return args.json ? { json: r } : { text: renderSwap(r) + (opts.warnings.length ? "\n" + opts.warnings.map((w) => "warning: " + w).join("\n") : "") };
}

function parseWeights(s) {
  if (!s || s === true) throw new Fail(EXIT.USAGE, "Missing --targets, e.g. WETH:50,wNVDAx:30,USDG:20");
  const w = {}; let sum = 0;
  for (const part of String(s).split(",")) {
    const [k, val] = part.split(":"); const sym = symOf(k?.trim()); const n = Number(val);
    if (!isFinite(n) || n < 0) throw new Fail(EXIT.USAGE, `Bad weight "${part}".`);
    if (sym in w) throw new Fail(EXIT.USAGE, `${sym} listed twice.`);
    w[sym] = n; sum += n;
  }
  if (Math.abs(sum - 100) > 0.01) throw new Fail(EXIT.USAGE, `Weights sum to ${sum}, must be 100.`);
  return w;
}

async function planRebalance(v, weights, o) {
  const num = (x) => Number(formatUnits(x, 18));
  const cur = {}, trad = {}, bal = {}; let total = 0;
  for (const x of v.assets) {
    if (x.valueUsd18 == null) { if (x.balance > 0n) o.warnings.push(`${x.sym} balance is unpriced and ignored.`); cur[x.sym] = 0; trad[x.sym] = 0; continue; }
    cur[x.sym] = num(x.valueUsd18); total += cur[x.sym]; bal[x.sym] = x.balance;
    trad[x.sym] = x.balance === 0n ? 0 : cur[x.sym] * Number(x.tradable) / Number(x.balance);
  }
  if (total <= 0) throw new Fail(EXIT.USAGE, "Vault holds no priced vetted assets.");
  const nav = num(v.liquidNav || 0n), cap = nav * 0.195, minUsd = Number(o.minUsd ?? 1), maxSteps = Number(o.maxSteps ?? 6);
  const target = {}; for (const s of SYMS) target[s] = (weights[s] || 0) / 100 * total;
  const unlisted = SYMS.filter((s) => !(s in weights) && cur[s] > minUsd);
  if (unlisted.length) o.warnings.push(`Not in --targets (treated as 0%, will be sold down): ${unlisted.join(", ")}.`);
  const steps = [], fee = Number(v.deskFeeBps) / 10000;
  for (let n = 0; n < maxSteps; n++) {
    const sellers = SYMS.filter((s) => cur[s] - target[s] > minUsd && trad[s] > minUsd).sort((p, q) => (cur[q] - target[q]) - (cur[p] - target[p]));
    const buyers = SYMS.filter((s) => target[s] - cur[s] > minUsd).sort((p, q) => (target[q] - cur[q]) - (target[p] - cur[p]));
    if (!sellers.length || !buyers.length) break;
    let pick = null;
    for (const s of sellers) { for (const b of buyers) {
      const direct = await read(ADDR.registry, ABI.registry, "hasActiveRoute", [MARKETS[s].addr, MARKETS[b].addr]);
      if (direct) { pick = { s, b, hub: null }; break; }
      for (const h of HUBS) if (h !== s && h !== b && await read(ADDR.registry, ABI.registry, "hasActiveRoute", [MARKETS[s].addr, MARKETS[h].addr]) && await read(ADDR.registry, ABI.registry, "hasActiveRoute", [MARKETS[h].addr, MARKETS[b].addr])) { pick = { s, b, hub: h }; break; }
      if (pick) break;
    } if (pick) break; }
    if (!pick) { o.warnings.push("No route found for the remaining drift; stopping."); break; }
    const usdAmt = Math.min(cur[pick.s] - target[pick.s], target[pick.b] - cur[pick.b], trad[pick.s], cap);
    if (usdAmt < minUsd) break;
    const x = asset(v, pick.s);
    // size against the REMAINING balance/value of the seller (earlier steps already spent some of it)
    let units = (bal[pick.s] * BigInt(Math.floor(usdAmt * 1e6))) / BigInt(Math.max(1, Math.floor(cur[pick.s] * 1e6)));
    if (units > bal[pick.s]) units = bal[pick.s];
    if (units <= 0n) break;
    bal[pick.s] -= units;
    steps.push({ sell: pick.s, buy: pick.b, hub: pick.hub, units, usd: usdAmt });
    cur[pick.s] -= usdAmt; trad[pick.s] -= usdAmt; cur[pick.b] += usdAmt * (1 - fee * (pick.hub ? 2 : 1));
  }
  return { steps, cur0: v.assets.map((x) => ({ sym: x.sym, usd: x.valueUsd18 ? num(x.valueUsd18) : 0 })), total, targets: target };
}

async function cmdRebalance(env, args) {
  const v = await readVault(env.target);
  vaultLive(v);
  const weights = parseWeights(args.targets);
  const o = { warnings: [], minUsd: args["min-usd"], maxSteps: args["max-steps"] };
  await Promise.all(SYMS.map(decimalsOf));
  const plan = await planRebalance(v, weights, o);
  const sess = sessionState(v, env.account?.address);
  if (!sess.ok && !(env.dry && env.simAs)) throw new Fail(EXIT.SESSION, sess.msg);
  const swapsFlat = [];
  for (const s of plan.steps) {
    swapsFlat.push({ sell: s.sell, buy: s.hub || s.buy, units: s.units });
    if (s.hub) swapsFlat.push({ sell: s.hub, buy: s.buy, units: null, fromPrevious: true });
  }
  const opts = swapOpts(args); opts.warnings = o.warnings;
  const report = { action: "rebalance", dryRun: !!env.dry, vault: v.vault, unit: v.tokenId, targets: weights, headroomBps: v.headroomBps, steps: [] };
  if (!swapsFlat.length) { report.note = "Already within tolerance; nothing to do."; return args.json ? { json: report } : { text: "Portfolio already matches the targets (within --min-usd). Nothing to do." }; }

  if (env.dry) {
    // sequential exact simulation: all steps in ONE block so each sees the previous step's state
    const caller = env.account?.address || env.simAs || v.session.key;
    const swaps = []; let est = null;
    for (const s of swapsFlat) {
      let amt = s.units;
      if (s.fromPrevious) { const q = await quoteSwap(v, swaps[swaps.length - 1].sellSym, swaps[swaps.length - 1].buySym, swaps[swaps.length - 1].amountIn); amt = (q.expectedNetOut * 99n) / 100n; }
      swaps.push({ tin: MARKETS[s.sell].addr, tout: MARKETS[s.buy].addr, amountIn: amt, sellSym: s.sell, buySym: s.buy });
    }
    const sim = await simulateSequence(caller, v.vault, swaps, null);
    swaps.forEach((s, i) => report.steps.push({ sell: s.sellSym, buy: s.buySym, amountIn: s.amountIn, ok: sim.steps[i]?.ok ?? false, error: sim.steps[i]?.err?.msg || null, estimatedAmount: !!swapsFlat[i].fromPrevious }));
    if (sim.navBefore !== null && sim.navAfter !== null) { report.navBefore = sim.navBefore; report.navAfter = sim.navAfter; report.navLossBps = sim.navAfter < sim.navBefore ? bpsOf(sim.navBefore - sim.navAfter, sim.navBefore) : 0n; }
    report.simulatedAs = caller; report.simulationExact = sim.exact; report.warnings = opts.warnings;
    if (args.json) return { json: report };
    const L = [`DRY RUN rebalance, unit #${v.tokenId}, targets ${args.targets}, loss headroom ${v.headroomBps} bps`];
    report.steps.forEach((s, i) => L.push(`  ${i + 1}. ${fmt(s.amountIn, decCache[s.sell])} ${s.sell} -> ${s.buy}  ${s.ok ? "ok" : "FAILS: " + s.error}${s.estimatedAmount ? "  (amount estimated from previous leg)" : ""}`));
    if (report.navLossBps !== undefined) L.push(`whole plan: NAV ${usd(report.navBefore)} -> ${usd(report.navAfter)}  (${report.navLossBps} bps incl. fees)`);
    L.push(`simulated as ${caller}`); opts.warnings.forEach((w) => L.push("warning: " + w));
    const bad = report.steps.find((s) => !s.ok);
    if (bad) { const e = new Fail(EXIT.SIM, "Plan contains a step that would revert; nothing was sent."); e.text = L.join("\n"); throw e; }
    return { text: L.join("\n") };
  }

  // execute: each step re-reads vault state and re-simulates before sending; stop on the first failure
  let prevOut = null;
  for (const s of swapsFlat) {
    const vv = await readVault(env.target);
    let amt = s.fromPrevious ? prevOut : s.units;
    const x = asset(vv, s.sell);
    if (amt > x.tradable) amt = x.tradable;
    try {
      const r = await guardedSwap(env, vv, s.sell, s.buy, amt, opts);
      prevOut = r.amountOut; report.steps.push({ sell: s.sell, buy: s.buy, amountIn: amt, txHash: r.txHash, amountOut: r.amountOut });
    } catch (e) {
      report.steps.push({ sell: s.sell, buy: s.buy, amountIn: amt, error: e.message });
      report.stoppedEarly = true;
      e.extra = { ...(e.extra || {}), completedSteps: report.steps.slice(0, -1) };
      e.message = `Rebalance stopped at step ${report.steps.length}: ${e.message}  (${report.steps.length - 1} earlier step(s) already executed)`;
      throw e;
    }
  }
  report.warnings = opts.warnings;
  if (args.json) return { json: report };
  return { text: [`EXECUTED rebalance on unit #${v.tokenId}:`, ...report.steps.map((s, i) => `  ${i + 1}. ${fmt(s.amountIn, decCache[s.sell])} ${s.sell} -> ${s.buy}  ${link.tx(s.txHash)}`)].join("\n") };
}

async function cmdClaim(env, args) {
  if (args["nft-bay"]) {
    const r = { action: "claim", nftBay: true, allowed: false, reason: "yuzu.mjs does not send NFT Bay claims. The vault accepts the owner or a live Slot-3 session key through allowlisted relays: run autonomy.mjs simulate_nft_reward_claim, then execute_nft_reward_claim after approval. The owner can also press Claim in 06 NFT Bay on yuzu98.ink." };
    const e = new Fail(EXIT.FORBIDDEN, r.reason, r); throw e;
  }
  const v = await readVault(env.target);
  vaultLive(v);
  const cur = await read(ADDR.distributor, ABI.distributor, "currentEpoch");
  const want = args.epoch ? BigInt(args.epoch) : null;
  const todo = [];
  for (let e = cur > 8n ? cur - 8n : 1n; e < cur; e++) {
    if (want !== null && e !== want) continue;
    const [w, claimed] = await Promise.all([read(ADDR.distributor, ABI.distributor, "unitWeight", [e, v.tokenId]), read(ADDR.distributor, ABI.distributor, "epochClaimed", [e, v.tokenId])]);
    if (w > 0n && !claimed) todo.push(e);
  }
  if (!todo.length) { const r = { action: "claim", dryRun: !!env.dry, claimed: [], currentEpoch: cur, note: `Nothing claimable. Epoch ${cur} is still open; epochs close and finalize before they pay.` }; return args.json ? { json: r } : { text: r.note }; }
  const sess = sessionState(v, env.account?.address);
  if (!env.dry && !sess.ok) throw new Fail(EXIT.SESSION, sess.msg);
  const caller = env.account?.address || env.simAs || v.session.key;
  const out = { action: "claim", dryRun: !!env.dry, vault: v.vault, unit: v.tokenId, autoCompoundAsset: v.rewardPayoutAsset, claimed: [] };
  for (const e of todo) {
    const data = encodeFunctionData({ abi: ABI.distributor, functionName: "claim", args: [e, v.tokenId, []] });
    let gas;
    try { gas = await pub.estimateGas({ account: caller, to: ADDR.distributor, data }); }
    catch (err) { const x = explain(revertData(err)); out.claimed.push({ epoch: e, ok: false, error: x.msg }); if (!env.dry) throw new Fail(x.code || EXIT.SIM, `Epoch ${e}: ${x.msg}`, out); continue; }
    if (env.dry) { out.claimed.push({ epoch: e, ok: true, gas }); continue; }
    const price = await pub.getGasPrice(), bal = await pub.getBalance({ address: env.account.address });
    if (bal < gas * 13n / 10n * price) throw new Fail(EXIT.GAS, `Session key ${env.account.address} is out of gas ETH.`);
    const wc = createWalletClient({ account: env.account, chain: CHAIN, transport: transport() });
    const hash = await wc.sendTransaction({ to: ADDR.distributor, data, gas: gas * 13n / 10n }).catch((er) => { throw new Fail(EXIT.SIM, redact(er.shortMessage || er.message)); });
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 90000 }).catch(() => null);
    if (!rc || rc.status !== "success") throw new Fail(EXIT.SIM, `Claim tx failed or timed out: ${link.tx(hash)}`);
    out.claimed.push({ epoch: e, ok: true, txHash: hash, explorer: link.tx(hash) });
  }
  if (args.json) return { json: out };
  const L = [`${env.dry ? "DRY RUN" : "EXECUTED"} epoch claim for unit #${v.tokenId} (permissionless; rewards pay straight into the vault)`];
  out.claimed.forEach((c) => L.push(`  epoch ${c.epoch}: ${c.ok ? (c.txHash ? c.explorer : "would succeed") : "would fail: " + c.error}`));
  L.push(v.rewardPayoutAsset && !/^0x0+$/.test(v.rewardPayoutAsset) ? `auto-compound target is set (${v.rewardPayoutAsset}); the vault swaps WETH rewards into it inside the claim.` : "auto-compound is off (owner has not set a reward payout asset); WETH stays as WETH.");
  return { text: L.join("\n") };
}

const HELP = `yuzu98 ${VERSION}  (Ink Sepolia ${CHAIN_ID}, session-key only)
usage: node scripts/yuzu.mjs <command> [flags]
  status                                  vault, Slot-3 key + expiry, balances, loss headroom, claims
  quote     --in WETH --out USDG --amount 0.01
  swap      --in USDG --out wNVDAx --amount 25|max [--dry-run]
  rebalance --targets WETH:50,wNVDAx:30,USDG:20 [--dry-run] [--min-usd 1] [--max-steps 6]
  claim     [--epoch N] [--dry-run]         permissionless epoch claim (auto-compounds if the owner enabled it)
common flags: --json  --vault-id N  --vault 0x..  --max-slippage-bps 100  --max-loss-bps 50  --min-headroom-bps 30
  --dry-run only: --simulate-as 0xADDR   preview fences when no session key is bound (cannot broadcast)
env: YUZU_VAULT_ID | YUZU_VAULT_ADDRESS, YUZU_RPC_URL, YUZU_SESSION_KEY (writes only)
exit: 0 ok, 1 usage, 2 session key unbound/expired/wrong, 3 loss cap, 4 fence/slippage, 5 out of gas, 6 simulation reverted, 7 vault frozen/gutted/bolted, 8 RPC, 9 not allowed for a session key`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (!cmd || args.help || cmd === "help") { console.log(HELP); return EXIT.OK; }
  if (!["status", "quote", "swap", "rebalance", "claim"].includes(cmd)) throw new Fail(EXIT.USAGE, `Unknown command "${cmd}".\n${HELP}`);
  if (cmd === "claim" && args["nft-bay"]) throw new Fail(EXIT.FORBIDDEN, "yuzu.mjs does not send NFT Bay claims. The vault accepts the owner or a live Slot-3 session key through allowlisted relays: run autonomy.mjs simulate_nft_reward_claim, then execute_nft_reward_claim after approval. The owner can also press Claim in 06 NFT Bay on yuzu98.ink.");
  const cid = await pub.getChainId().catch(() => { throw new Fail(EXIT.RPC, `Cannot reach RPC ${RPC}.`); });
  if (cid !== CHAIN_ID) throw new Fail(EXIT.RPC, `RPC is chain ${cid}, expected Ink Sepolia ${CHAIN_ID}.`);
  const writes = cmd === "swap" || cmd === "rebalance" || (cmd === "claim" && !args["nft-bay"]);
  const dry = !!args["dry-run"];
  const simAs = args["simulate-as"] && args["simulate-as"] !== true ? a(args["simulate-as"]) : null;
  if (simAs && !dry) throw new Fail(EXIT.USAGE, "--simulate-as only works with --dry-run.");
  const account = writes && !dry ? getAccount() : (process.env.YUZU_SESSION_KEY ? getAccount() : null);
  if (writes && !dry && !account) throw new Fail(EXIT.SESSION, "YUZU_SESSION_KEY is not set. Writes need the bound Slot-3 session key (never a cold key). Use --dry-run to simulate.");
  const target = await resolveVault(args);
  const env = { account, dry, simAs, target };
  const res = await ({ status: cmdStatus, quote: cmdQuote, swap: cmdSwap, rebalance: cmdRebalance, claim: cmdClaim }[cmd])(env, args);
  console.log(res.json ? jsonSafe(res.json) : res.text);
  return EXIT.OK;
}

main().then((c) => process.exit(c)).catch((e) => {
  const json = process.argv.includes("--json");
  const code = e instanceof Fail ? e.exitCode : EXIT.RPC;
  const msg = redact(e instanceof Fail ? e.message : isNet(e) ? `RPC request failed (${e.shortMessage || e.message}). Retry in a moment or set YUZU_RPC_URL.` : `Unexpected error: ${e.shortMessage || e.message}`);
  if (e.text) console.log(e.text);
  if (json) console.log(jsonSafe({ ok: false, exitCode: code, error: msg, detail: e.extra || null }));
  else console.error(`error [${code}]: ${msg}`);
  process.exit(code);
});
