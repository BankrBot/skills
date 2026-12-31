// Vault autonomy logic. All chain access is injected (`io`), so every path is testable offline.
// io = { read(address, abiName, fn, args), simulate(from, to, data) -> {ok, revertData}, now() }
import { parseAbi, encodeFunctionData, decodeErrorResult, toFunctionSelector, getAddress } from "viem";

const a = (x) => getAddress(x.toLowerCase());
export const ZERO = "0x0000000000000000000000000000000000000000";

export const ADDR = {
  mainframe: a("0xe4cEDd89C251e2132C3c576500b7e33F27CC9b7E"),
  lens: a("0xe17bACb39249Ba277F42B242957242581E8e0DE1"),
  registry: a("0x09c370701837eE4ea4436e3f476D8EfCb4a4B515"),
  rom: a("0x19153C7Df099Bed680f44e148EfBf163C5285766"),
  socketBay: a("0xD1e2A2253402531B0C91aa16774be54FA23F8F4b"),
  cartridge: a("0x054E117F7741366f312054A8dE0Ba2b68bF6475B"),
  companion: a("0xEF69589BCD7721c1eCa7d97a4c8Cf9b2bfc01464"),
  dripper: a("0x643D13e369f2cc52Db6163093300C8641Ff01226"),
  quotrons: a("0x69b56842c64bBEAa58A7B7659761059E34147Be1"),
  wired: a("0x7c701C0148E0e965065AA05E008AC9341E6eFC6c"),
  quotronsHardwire: a("0xfe858a0Dd13DB45Cc11E89902B44e139865e2012"),
  wiredActivate: a("0xc7d264d906b488ef6660005af5450c979f58006c")
};

export const ABI = {
  mainframe: parseAbi([
    "function ownerOf(uint256) view returns (address)", "function getVaultAddress(uint256) view returns (address)",
    "function isGutted(uint256) view returns (bool)", "function boltState(uint256) view returns (uint8)"]),
  vault: parseAbi([
    "function slot4Adapter() view returns (address)", "function aiSessionKey() view returns (address)",
    "function aiSessionExpiry() view returns (uint256)", "function coldGuardian() view returns (address)",
    "function guardianFrozen() view returns (bool)", "function seedUnits(address) view returns (uint256)",
    "function seatSlot4Adapter(address adapter, bytes params)",
    "function executeSlot4Strategy(bytes[] pythUpdateData) payable",
    "function claimExternalNftReward(address target, bytes data, address[] guardedNfts)"]),
  rom: parseAbi(["function evaluate(address vault, bytes params) view returns (bool shouldExecute, address tokenIn, address tokenOut, uint256 amountIn)"]),
  registry: parseAbi([
    "function isCartridgeExecutable(address) view returns (bool ok, uint256 authorTokenId, uint256 runPriceYuzu)",
    "function venues(address) view returns (bool isListed, bool isPaused, bool isLendingMarket, address receiptToken)",
    "function isPricedAsset(address) view returns (bool)", "function getPricedAssets() view returns (address[])",
    "function getNftCollections() view returns (address[])", "function isAllowedClaimRelay(address, bytes4) view returns (bool)"]),
  cartridge: parseAbi([
    "function supplyToCashLeg(uint256 tokenId, address venue, address asset, uint256 amount) returns (uint256 sharesMinted)",
    "function withdrawFromCashLeg(uint256 tokenId, address venue, address asset, uint256 sharesToRedeem) returns (uint256 netToVault, uint256 interestSkim)",
    "function lendingPositions(uint256, address, address) view returns (uint256 principalSupplied, uint256 receiptShares)",
    "function openCallCollateralValuationUsd(uint256 tokenId) view returns (uint256)"]),
  socketBay: parseAbi(["function ramTier(uint256) view returns (uint8)"]),
  lens: parseAbi(["function getLiquidNavUsd(address) view returns (uint256)", "function valueOf(address, uint256) view returns (uint256)", "function requireFresh(address) view returns (uint256)"]),
  erc721: parseAbi(["function balanceOf(address) view returns (uint256)"]),
  dripper: parseAbi(["function lastClaim(address) view returns (uint256)", "function perNft() view returns (uint256)", "function COOLDOWN() view returns (uint256)"]),
  convert: parseAbi(["function hardwire(uint256)", "function activate(uint256)"])
};

export const ERRORS = parseAbi([
  "error OnlyOwner()", "error OnlyOwnerOrAi()", "error VaultIsFrozen()", "error VaultNotLive()",
  "error Slot4CooldownActive()", "error Slot4CartridgeNotExecutable()", "error Slot4DailyFeeCapExceeded()",
  "error FenceF3ExposureCapExceeded()", "error FenceF5NavSlippageExceeded()", "error FenceF5LossBudgetExhausted()",
  "error FenceF8InputExceeded()", "error FenceF8OutputInsufficient()",
  "error SeedReserveBreached(address asset, uint256 balanceAfter, uint256 requiredSeed)", "error SeedReserveBreached()",
  "error UnpricedOrSeedAssetInFastLane()", "error InsufficientEthSent()", "error EthRescueFailed()", "error SwapNotFunded()",
  "error OraclePriceStale(address asset, uint256 updatedAt, uint256 maxAge)", "error InvalidOraclePrice(address asset)",
  "error OracleDivergenceExceeded(address asset, uint256 chainlinkPrice, uint256 pythPrice)",
  "error AssetNotPriced(address asset)", "error AssetIsPaused(address asset)", "error SlippageExceeded(uint256 amountOut, uint256 minAmountOut)",
  "error VenueNotApproved()", "error InsufficientLendingPosition()",
  "error UnpricedExposure(address asset)", "error ExposureCapExceeded(uint256 totalCollateralUsd, uint256 maxAllowedUsd)", "error ClaimRelayNotAllowed()",
  "error ClaimPricedAssetDecreased(address asset, uint256 balanceBefore, uint256 balanceAfter)", "error GuardedNftMoved(address nft)"
]);

const FENCE = {
  FenceF3ExposureCapExceeded: "F3", OraclePriceStale: "F4", InvalidOraclePrice: "F4", OracleDivergenceExceeded: "F4",
  AssetNotPriced: "F4", AssetIsPaused: "F4", FenceF5NavSlippageExceeded: "F5", FenceF5LossBudgetExhausted: "F5",
  SeedReserveBreached: "F6", VaultNotLive: "F7", FenceF8InputExceeded: "F8", FenceF8OutputInsufficient: "F8"
};

const unpriced = (error, asset) => ({ ok: false, code: "UNPRICED_RECEIPT_OR_EXPOSURE", error, fence: "F4", asset });

export function decodeRevert(data) {
  let name = "UNKNOWN_REVERT", args = [];
  try { ({ errorName: name, args = [] } = decodeErrorResult({ abi: ERRORS, data })); } catch { /* unknown selector */ }
  if (name === "UnpricedExposure") return unpriced(name, args[0]);
  if (name === "ExposureCapExceeded")
    return { ok: false, code: "BLOCKED_BY_FENCE", error: name, fence: null, totalCollateralUsd: args[0], maxAllowedUsd: args[1] };
  const code = name === "Slot4CooldownActive" ? "ERR_ROM_COOLDOWN"
    : name === "Slot4CartridgeNotExecutable" ? "ERR_ROM_NOT_EXECUTABLE"
    : name === "OnlyOwner" || name === "OnlyOwnerOrAi" ? "ERR_NOT_AUTHORIZED" : "BLOCKED_BY_FENCE";
  const asset = FENCE[name] === "F4" ? args[0] : undefined;
  return { ok: false, code, error: name, fence: FENCE[name] || null, ...(asset && { asset }) };
}

// ---------------------------------------------------------------- denylist + claim allowlist
const sel = (s) => toFunctionSelector(s);
export const DENIED = [
  "redeem()", "redeem(uint256)", "redeem(uint256[])", "burn()", "burn(uint256)", "burn(address,uint256)", "setSkipNFT(bool)",
  "transfer(address,uint256)", "transferFrom(address,address,uint256)", "approve(address,uint256)",
  "increaseAllowance(address,uint256)", "setApprovalForAll(address,bool)", "safeTransferFrom(address,address,uint256)",
  "safeTransferFrom(address,address,uint256,bytes)", "safeTransferFrom(address,address,uint256,uint256,bytes)",
  "safeBatchTransferFrom(address,address,uint256[],uint256[],bytes)", "hardwire(uint256)", "activate(uint256)"
].map((signature) => ({ signature, selector: sel(signature) }));

export const RELAYS = [
  { name: "Quotrons", target: ADDR.quotrons, signature: "claimAndWithdraw(uint256[],address[])", selector: "0xab05a250" },
  { name: "WIRED", target: ADDR.wired, signature: "claimRewards(uint256)", selector: "0x0962ef79" },
  { name: "SepoliaRewardDripper", target: ADDR.dripper, signature: "claimRewards()", selector: "0x372500ab" }
];

export function checkClaimCall(target, data) {
  const selector = String(data).slice(0, 10).toLowerCase();
  const denied = DENIED.find((d) => d.selector === selector);
  if (denied) return { ok: false, code: "BLOCKED_SELECTOR", error: denied.signature };
  const relay = RELAYS.find((r) => r.target.toLowerCase() === String(target).toLowerCase() && r.selector === selector);
  return relay ? { ok: true, relay } : { ok: false, code: "BLOCKED_SELECTOR", error: "target and selector are not on the local claim allowlist" };
}

// ---------------------------------------------------------------- shared reads
const same = (x, y) => x.toLowerCase() === y.toLowerCase();

export async function loadUnit(io, tokenId) {
  const id = BigInt(tokenId);
  const [vault, owner, gutted, bolt] = await Promise.all(["getVaultAddress", "ownerOf", "isGutted", "boltState"]
    .map((fn) => io.read(ADDR.mainframe, "mainframe", fn, [id])));
  const [aiKey, expiry, frozen, guardian, now] = await Promise.all([
    ...["aiSessionKey", "aiSessionExpiry", "guardianFrozen", "coldGuardian"].map((fn) => io.read(vault, "vault", fn, [])), io.now()]);
  const aiLive = aiKey !== ZERO && now <= expiry;
  return { id, vault, owner, gutted, bolt: Number(bolt), frozen, guardian, aiKey, aiLive, now };
}

/** Returns a refusal unless `signer` is the bound, unexpired Slot-3 key and not an owner or guardian key. */
export function checkSigner(u, signer) {
  if (!signer) return { ok: false, code: "READ_ONLY", error: "YUZU_SLOT3_KEY is not set. Read-only and propose-only mode." };
  if (same(signer, u.owner) || same(signer, u.guardian)) return { ok: false, code: "ERR_FORBIDDEN_KEY", error: "That is an owner or guardian key. Refusing to use it." };
  if (!u.aiLive || !same(signer, u.aiKey)) return { ok: false, code: "ERR_NOT_AUTHORIZED", error: "Key is not the bound, unexpired Slot-3 session key." };
  return { ok: true };
}

export function tier3(type, to, abi, functionName, args, reason) {
  return { tier: 3, type, signer: "owner", unsigned: true, chainId: 763373, to, value: "0", data: encodeFunctionData({ abi, functionName, args }), reason };
}
export const proposeSetRom = (vault, adapter) => {
  if (!adapter || adapter === ZERO) return { ok: false, code: "ERR_UNMOUNT_UNSUPPORTED", error: "seatSlot4Adapter(address(0)) reverts. There is no unmount." };
  return tier3("SET_SLOT4_ROM", vault, ABI.vault, "seatSlot4Adapter", [adapter, "0x"], "ROM changes are owner only.");
};
export function proposeConversion(kind, id) {
  if (kind !== "hardwire" && kind !== "activate") throw new Error("kind must be hardwire or activate");
  return tier3(kind === "hardwire" ? "QUOTRONS_HARDWIRE" : "WIRED_ACTIVATE", kind === "hardwire" ? ADDR.quotronsHardwire : ADDR.wiredActivate,
    ABI.convert, kind, [BigInt(id)], "One-way conversion. Propose only.");
}

// ---------------------------------------------------------------- Slot 4
const slot4Data = (pyth) => encodeFunctionData({ abi: ABI.vault, functionName: "executeSlot4Strategy", args: [pyth] });

async function slot4State(io, u) {
  const mountedRom = await io.read(u.vault, "vault", "slot4Adapter", []);
  const mounted = mountedRom !== ZERO;
  const isDefaultRom = mounted && same(mountedRom, ADDR.rom);
  let registryOk = false, runPriceYuzu = 0n, signal = null;
  if (mounted) {
    const c = await io.read(ADDR.registry, "registry", "isCartridgeExecutable", [mountedRom]);
    registryOk = c[0]; runPriceYuzu = c[2];
    // slot4Params has no getter: this evaluates the default params. The contract uses the stored ones.
    if (isDefaultRom) signal = await io.read(mountedRom, "rom", "evaluate", [u.vault, "0x"]);
  }
  // The contract skips the registry check for its default adapter, so the default ROM is executable even unlisted.
  return { mountedRom, mounted, isDefaultRom, romExecutable: isDefaultRom || registryOk, runPriceYuzu: isDefaultRom ? 0n : runPriceYuzu,
    signal, hasSignal: signal ? signal[0] : false };
}

export async function simulate_slot4_strategy(io, { tokenId, pythUpdateData = [], from }) {
  const u = await loadUnit(io, tokenId);
  const s = await slot4State(io, u);
  if (!s.mounted) return { ok: false, code: "ERR_ROM_UNMOUNTED" };
  if (!s.isDefaultRom) return { ok: false, code: "ERR_ROM_NOT_EXECUTABLE", error: "V1 runs the built-in RS-MOMENTUM ROM only.", mountedRom: s.mountedRom };
  const caller = from || (u.aiLive ? u.aiKey : u.owner);
  const data = slot4Data(pythUpdateData);
  // Pre-flight runs before the signal check is reported, so cooldown and freeze are never hidden by NO_SIGNAL.
  const sim = await io.simulate(caller, u.vault, data);
  if (!sim.ok) return decodeRevert(sim.revertData);
  if (!s.hasSignal) return { ok: true, code: "NO_SIGNAL", broadcast: false };
  const [, tokenIn, tokenOut, amountIn] = s.signal;
  return { ok: true, code: "SIMULATED", action: "SLOT4", to: u.vault, data, from: caller, tokenIn, tokenOut, amountIn, runPriceYuzu: 0n };
}

// ---------------------------------------------------------------- cash leg
async function cashState(io, u, venue) {
  const [listed, paused, lending, receipt] = await io.read(ADDR.registry, "registry", "venues", [venue]);
  const [tier, nav, assets] = await Promise.all([
    io.read(ADDR.socketBay, "socketBay", "ramTier", [u.id]),
    io.read(ADDR.lens, "lens", "getLiquidNavUsd", [u.vault]),
    io.read(ADDR.registry, "registry", "getPricedAssets", [])]);
  const supplied = [];
  for (const asset of assets) {
    const [principal, shares] = await io.read(ADDR.cartridge, "cartridge", "lendingPositions", [u.id, venue, asset]);
    if (principal === 0n && shares === 0n) continue;
    supplied.push({ asset, principal, shares });
  }
  const capPct = Math.min(Number(tier), 5) * 20;
  // Mirrors YuzuCartridge._requireSlot2Cap: receipts from every lending venue plus open call collateral share one cap.
  const openCallUsd = await io.read(ADDR.cartridge, "cartridge", "openCallCollateralValuationUsd", [u.id]);
  const capUsd = ((nav + openCallUsd) * BigInt(tier) * 2000n) / 10000n;
  // _cashReceipts is private, so take every receipt the registry has ever configured, plus this venue's.
  let receiptsError = null, configured = [];
  try { configured = await io.lendingReceipts(); } catch (e) { receiptsError = e.shortMessage || e.message; }
  const receipts = [...new Set([...configured, receipt].filter((x) => x !== ZERO).map((x) => getAddress(x)))];
  let suppliedUsd = 0n;
  const held = [];
  for (const token of receipts) {
    const bal = await io.read(token, "erc721", "balanceOf", [u.vault]);
    if (bal === 0n) continue;
    const usd = await io.read(ADDR.lens, "lens", "valueOf", [token, bal]);
    suppliedUsd += usd;
    held.push({ token, usd });
  }
  const used = suppliedUsd + openCallUsd;
  return { active: listed && lending && !paused && receipt !== ZERO, listed, paused, lending, receipt, supplied, suppliedUsd, capPct,
    openCallUsd, capUsd, held, receiptsError, headroomUsd: capUsd > used ? capUsd - used : 0n };
}

/** Why a supply cannot be sized: a held receipt the contract cannot price, or receipts that could not be listed. */
async function supplyBlocker(io, u, s, caller) {
  if (s.receiptsError) return { ok: false, code: "BLOCKED_BY_FENCE", error: "LendingReceiptsUnavailable", detail: s.receiptsError };
  for (const { token, usd } of s.held) {
    const fresh = await io.simulate(caller, ADDR.lens, encodeFunctionData({ abi: ABI.lens, functionName: "requireFresh", args: [token] }));
    if (!fresh.ok) return unpriced(decodeRevert(fresh.revertData).error, token);
    if (usd === 0n) return unpriced("UnpricedExposure", token);
  }
  return null;
}

export async function simulate_cash_leg(io, { tokenId, op, venue, asset, amount, from }) {
  if (op !== "SUPPLY" && op !== "WITHDRAW") return { ok: false, code: "ERR_BAD_REQUEST", error: "op must be SUPPLY or WITHDRAW" };
  const u = await loadUnit(io, tokenId);
  const s = await cashState(io, u, venue);
  const value = BigInt(amount);
  const fn = op === "SUPPLY" ? "supplyToCashLeg" : "withdrawFromCashLeg";
  const args = [u.id, venue, asset, value];
  const escalate = (reason) => ({ ok: false, code: "OWNER_CASH_LEG_EXIT", escalation: op === "WITHDRAW"
    ? tier3("OWNER_CASH_LEG_EXIT", ADDR.cartridge, ABI.cartridge, fn, args, reason)
    : { tier: 3, type: "OWNER_CASH_LEG_EXIT", signer: "owner", unsigned: true, reason, positions: s.supplied.map((p) =>
        tier3("OWNER_CASH_LEG_EXIT", ADDR.cartridge, ABI.cartridge, "withdrawFromCashLeg", [u.id, venue, p.asset, p.shares], reason)) } });
  if (u.gutted) return escalate("Unit is gutted.");
  if (s.paused) return escalate("Lending venue is paused.");
  if (!s.listed || !s.lending) return { ok: false, code: "BLOCKED_BY_FENCE", error: "VenueNotApproved" };
  if (u.frozen) return { ok: false, code: "BLOCKED_BY_FENCE", error: "VaultIsFrozen" };
  if (u.bolt !== 0) return { ok: false, code: "BLOCKED_BY_FENCE", error: "VaultNotLive", fence: "F7" };
  if (value <= 0n) return { ok: false, code: "ERR_BAD_REQUEST", error: "amount must be positive (wei or share units)" };
  if (op === "SUPPLY") {
    if (s.receipt === ZERO) return { ok: false, code: "BLOCKED_BY_FENCE", error: "VenueNotApproved" };
    const blocked = await supplyBlocker(io, u, s, from || (u.aiLive ? u.aiKey : u.owner));
    if (blocked) return blocked;
    const [bal, seed] = await Promise.all([io.read(asset, "erc721", "balanceOf", [u.vault]), io.read(u.vault, "vault", "seedUnits", [asset])]);
    if (bal < value + seed) return { ok: false, code: "BLOCKED_BY_FENCE", error: "SeedReserveBreached", fence: "F6" };
    // Same shared cap supplyToCashLeg enforces on chain, checked here before simulating.
    const usd = await io.read(ADDR.lens, "lens", "valueOf", [asset, value]);
    if (usd > s.headroomUsd) return { ok: false, code: "BLOCKED_BY_FENCE", error: "RamSlot2CapExceeded", capPct: s.capPct, headroomUsd: s.headroomUsd,
      openCallUsd: s.openCallUsd, sharedSlot2CapUsd: s.capUsd };
  }
  const caller = from || (u.aiLive ? u.aiKey : u.owner);
  const data = encodeFunctionData({ abi: ABI.cartridge, functionName: fn, args });
  const sim = await io.simulate(caller, ADDR.cartridge, data);
  if (!sim.ok) return decodeRevert(sim.revertData);
  return { ok: true, code: "SIMULATED", action: op, to: ADDR.cartridge, data, from: caller };
}

// ---------------------------------------------------------------- NFT claims
export async function vaultedCollections(io, vault) {
  const all = await io.read(ADDR.registry, "registry", "getNftCollections", []);
  const held = [];
  for (const c of all) {
    const n = await io.read(c, "erc721", "balanceOf", [vault]).catch(() => 0n); // ERC-1155 has no balanceOf(address)
    if (n > 0n) held.push({ collection: c, count: n });
  }
  return held;
}

export async function simulate_nft_reward_claim(io, { tokenId, target, data, value = 0n, from }) {
  if (BigInt(value) !== 0n) return { ok: false, code: "ERR_BAD_REQUEST", error: "msg.value must be 0" };
  const check = checkClaimCall(target, data);
  if (!check.ok) return check;
  const u = await loadUnit(io, tokenId);
  if (!(await io.read(ADDR.registry, "registry", "isAllowedClaimRelay", [target, check.relay.selector])))
    return { ok: false, code: "BLOCKED_BY_FENCE", error: "ClaimRelayNotAllowed" };
  const guardedNfts = (await vaultedCollections(io, u.vault)).map((x) => x.collection);
  const caller = from || (u.aiLive ? u.aiKey : u.owner);
  const call = encodeFunctionData({ abi: ABI.vault, functionName: "claimExternalNftReward", args: [target, data, guardedNfts] });
  const sim = await io.simulate(caller, u.vault, call);
  if (!sim.ok) return decodeRevert(sim.revertData);
  return { ok: true, code: "SIMULATED", action: "NFT_CLAIM", to: u.vault, data: call, from: caller, guardedNfts };
}

// ---------------------------------------------------------------- execute (Tier 2). `send` is only reached with a valid Slot-3 key.
async function execute(io, simulate, params, signer, send) {
  if (!signer) return checkSigner(null, null);
  const gate = checkSigner(await loadUnit(io, params.tokenId), signer);
  if (!gate.ok) return gate;
  const sim = await simulate(io, { ...params, from: signer });
  if (!sim.ok || sim.code === "NO_SIGNAL") return sim;
  return { ...sim, code: "SENT", ...(await send({ to: sim.to, data: sim.data, value: 0n })) };
}
export const execute_slot4_strategy = (io, p, signer, send) => execute(io, simulate_slot4_strategy, p, signer, send);
export const execute_cash_leg = (io, p, signer, send) => execute(io, simulate_cash_leg, p, signer, send);
export const execute_nft_reward_claim = (io, p, signer, send) => execute(io, simulate_nft_reward_claim, p, signer, send);

// ---------------------------------------------------------------- read-only envelope
export async function get_actionable_envelope(io, { tokenId, venue }) {
  const u = await loadUnit(io, tokenId);
  const s = await slot4State(io, u);
  let cooldownActive = null, simOk = false;
  if (s.mounted) {
    const r = await io.simulate(u.aiLive ? u.aiKey : u.owner, u.vault, slot4Data([]));
    simOk = r.ok;
    if (r.ok) cooldownActive = false;
    else if (decodeRevert(r.revertData).error === "Slot4CooldownActive") cooldownActive = true;
  }
  const slot4 = { mountedRom: s.mountedRom, isDefaultRom: s.isDefaultRom, romExecutable: s.romExecutable, runPriceYuzu: s.runPriceYuzu,
    hasSignal: s.hasSignal, cooldownActive, canAiExecute: u.aiLive && simOk && s.isDefaultRom && s.hasSignal };

  let cashLeg = { venue: venue || null, active: false, suppliedWei: null, suppliedUsd: null, ramSlot2CapPct: null, remainingSupplyHeadroomUsd: null, openCallUsd: null, sharedSlot2CapUsd: null, supplyBlocker: null, canAiOperate: false };
  if (venue) {
    const c = await cashState(io, u, venue);
    // Probe with a 1-unit withdraw of an open position: deployments that are owner-only revert here.
    let canAiOperate = false;
    const p = c.supplied.find((x) => x.shares > 0n);
    if (u.aiLive && !u.gutted && !u.frozen && u.bolt === 0 && c.active && p) {
      const data = encodeFunctionData({ abi: ABI.cartridge, functionName: "withdrawFromCashLeg", args: [u.id, venue, p.asset, 1n] });
      canAiOperate = (await io.simulate(u.aiKey, ADDR.cartridge, data)).ok;
    }
    const blocked = await supplyBlocker(io, u, c, u.aiLive ? u.aiKey : u.owner);
    cashLeg = { venue, active: c.active, suppliedWei: c.supplied.map((x) => ({ asset: x.asset, wei: x.principal, shares: x.shares })),
      suppliedUsd: c.suppliedUsd, ramSlot2CapPct: c.capPct, remainingSupplyHeadroomUsd: blocked ? 0n : c.headroomUsd,
      openCallUsd: c.openCallUsd, sharedSlot2CapUsd: c.capUsd, supplyBlocker: blocked, canAiOperate };
  }

  const held = await vaultedCollections(io, u.vault);
  const activeTargets = [];
  for (const r of RELAYS) {
    if (!(await io.read(ADDR.registry, "registry", "isAllowedClaimRelay", [r.target, r.selector]))) continue;
    let pendingRewards = null, aiCallable = false;
    if (r.target === ADDR.dripper) {
      const [last, cd, per] = await Promise.all(["lastClaim", "COOLDOWN", "perNft"].map((fn) => io.read(r.target, "dripper", fn, fn === "lastClaim" ? [u.vault] : [])));
      const nfts = held.reduce((n, x) => n + x.count, 0n);
      pendingRewards = u.now >= last + cd ? per * nfts : 0n; // estimate
      // Only the no-argument claim can be probed without knowing token ids.
      if (u.aiLive) aiCallable = (await simulate_nft_reward_claim(io, { tokenId, target: r.target, data: r.selector, from: u.aiKey })).ok;
    } else aiCallable = null; // needs token ids: run simulate_nft_reward_claim
    activeTargets.push({ name: r.name, target: r.target, signature: r.signature, pendingRewards, aiCallable });
  }
  const claimRelays = { collections: held, activeTargets, blockedSelectors: DENIED };
  return { tokenId: u.id, vault: u.vault, slot4, cashLeg, claimRelays };
}
