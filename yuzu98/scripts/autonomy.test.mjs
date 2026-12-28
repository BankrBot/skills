import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeErrorResult, toFunctionSelector, decodeFunctionData, encodeAbiParameters, encodeEventTopics, parseAbi } from "viem";
import * as core from "./autonomy-core.mjs";
import { gasFees, claimData, receiptsFromLogs } from "./autonomy.mjs";

const A = (n) => "0x" + String(n).repeat(40);
const [OWNER, AI, VAULT, GUARD, VENUE, ASSET, RECEIPT, NFT] = [1, 2, 3, 4, 5, 6, 7, 8].map(A);
const RECEIPT2 = A(9);
const revert = (errorName) => ({ ok: false, revertData: encodeErrorResult({ abi: core.ERRORS, errorName }) });

function mock(over = {}) {
  const s = { gutted: false, paused: false, rom: core.ADDR.rom, signal: true, sim: { ok: true }, sims: [], ...over };
  const values = {
    getVaultAddress: VAULT, ownerOf: OWNER, isGutted: s.gutted, boltState: 0,
    aiSessionKey: AI, aiSessionExpiry: 2000n, guardianFrozen: false, coldGuardian: GUARD, slot4Adapter: s.rom,
    isCartridgeExecutable: [false, 0n, 0n], evaluate: [s.signal, ASSET, RECEIPT, 5n],
    venues: [true, s.paused, true, RECEIPT], ramTier: 1, getLiquidNavUsd: s.nav ?? 1000n, getPricedAssets: [ASSET],
    lendingPositions: [10n, 10n], seedUnits: 1n, getNftCollections: [NFT], isAllowedClaimRelay: true,
    lastClaim: 0n, COOLDOWN: 0n, perNft: 3n, openCallCollateralValuationUsd: s.openCallUsd ?? 0n
  };
  s.io = {
    now: async () => 1000n,
    lendingReceipts: async () => s.receipts ?? [RECEIPT],
    read: async (address, abi, fn, args) => {
      if (fn === "valueOf") return s.unpriced === args[0] ? 0n : args[1];
      if (fn === "balanceOf") return address === RECEIPT ? 10n : address === RECEIPT2 ? s.receipt2Bal ?? 0n : 100n;
      return values[fn];
    },
    simulate: async (from, to, data) => { s.sims.push({ from, to, data }); return s.sim; }
  };
  return s;
}
const sender = () => { const sent = []; return { sent, send: async (tx) => { sent.push(tx); return { txHash: "0xabc" }; } }; };
const cash = { tokenId: 0, venue: VENUE, asset: ASSET, op: "SUPPLY", amount: 5n };
const claim = { tokenId: 0, target: core.ADDR.dripper, data: "0x372500ab" };

test("(a) every execute refuses without YUZU_SLOT3_KEY", async () => {
  const { sent, send } = sender();
  for (const [fn, p] of [[core.execute_slot4_strategy, { tokenId: 0 }], [core.execute_cash_leg, cash], [core.execute_nft_reward_claim, claim]])
    assert.equal((await fn(mock().io, p, undefined, send)).code, "READ_ONLY");
  assert.equal(sent.length, 0);
});

test("owner and unbound keys are refused", async () => {
  const { sent, send } = sender();
  assert.equal((await core.execute_slot4_strategy(mock().io, { tokenId: 0 }, OWNER, send)).code, "ERR_FORBIDDEN_KEY");
  assert.equal((await core.execute_slot4_strategy(mock().io, { tokenId: 0 }, A(9), send)).code, "ERR_NOT_AUTHORIZED");
  assert.equal(sent.length, 0);
});

test("(b) NO_SIGNAL sends nothing", async () => {
  const { sent, send } = sender();
  assert.equal((await core.execute_slot4_strategy(mock({ signal: false }).io, { tokenId: 0 }, AI, send)).code, "NO_SIGNAL");
  assert.equal(sent.length, 0);
});

test("(b) unmounted and cooldown", async () => {
  assert.equal((await core.simulate_slot4_strategy(mock({ rom: core.ZERO }).io, { tokenId: 0 })).code, "ERR_ROM_UNMOUNTED");
  const cold = mock({ sim: revert("Slot4CooldownActive"), signal: false });
  assert.equal((await core.simulate_slot4_strategy(cold.io, { tokenId: 0 })).code, "ERR_ROM_COOLDOWN");
  const env = await core.get_actionable_envelope(cold.io, { tokenId: 0 });
  assert.equal(env.slot4.cooldownActive, true);
  assert.equal(env.slot4.canAiExecute, false);
  assert.equal(env.slot4.romExecutable, true); // default ROM, unlisted in the registry
});

test("(c) paused or gutted escalates to the owner and never simulates a retry", async () => {
  for (const over of [{ paused: true }, { gutted: true }]) {
    for (const op of ["SUPPLY", "WITHDRAW"]) {
      const s = mock(over), { sent, send } = sender();
      const r = await core.execute_cash_leg(s.io, { ...cash, op }, AI, send);
      assert.equal(r.code, "OWNER_CASH_LEG_EXIT");
      assert.equal(r.escalation.signer, "owner");
      assert.equal(sent.length + s.sims.length, 0);
    }
  }
});

test("cash leg enforces seed floor and RAM cap", async () => {
  assert.equal((await core.simulate_cash_leg(mock().io, { ...cash, amount: 100n })).fence, "F6");
  assert.equal((await core.simulate_cash_leg(mock({ nav: 100n }).io, { ...cash, amount: 99n })).error, "RamSlot2CapExceeded"); // 20% of 100 = 20, 10 used
  assert.equal((await core.simulate_cash_leg(mock().io, { ...cash, amount: 99n, op: "WITHDRAW" })).ok, true);
});

test("(d) WIRED redeem() and other asset-moving selectors are blocked", async () => {
  const s = mock();
  for (const sig of ["redeem()", "redeem(uint256)", "burn(uint256)", "setSkipNFT(bool)", "approve(address,uint256)", "transferFrom(address,address,uint256)"]) {
    const r = await core.simulate_nft_reward_claim(s.io, { tokenId: 0, target: core.ADDR.wired, data: toFunctionSelector(sig) });
    assert.equal(r.code, "BLOCKED_SELECTOR", sig);
  }
  assert.equal(s.sims.length, 0);
});

test("(d) guardedNfts is populated from the vault's collections", async () => {
  const s = mock();
  const r = await core.simulate_nft_reward_claim(s.io, claim);
  assert.deepEqual(r.guardedNfts, [NFT]);
  const { args } = decodeFunctionData({ abi: core.ABI.vault, data: s.sims[0].data });
  assert.equal(args[2][0].toLowerCase(), NFT);
});

test("(e) happy path for all three Tier-2 actions", async () => {
  for (const [sim, exec, p] of [[core.simulate_slot4_strategy, core.execute_slot4_strategy, { tokenId: 0 }],
    [core.simulate_cash_leg, core.execute_cash_leg, cash], [core.simulate_nft_reward_claim, core.execute_nft_reward_claim, claim]]) {
    assert.equal((await sim(mock().io, p)).code, "SIMULATED");
    const { sent, send } = sender();
    assert.equal((await exec(mock().io, p, AI, send)).code, "SENT");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].value, 0n);
  }
});

test("owner-only deployment: simulation revert stops the send", async () => {
  const { sent, send } = sender();
  assert.equal((await core.execute_nft_reward_claim(mock({ sim: revert("OnlyOwner") }).io, claim, AI, send)).code, "ERR_NOT_AUTHORIZED");
  assert.equal(sent.length, 0);
});

test("selectors, unmount refusal and gas caps", () => {
  for (const r of core.RELAYS) assert.equal(toFunctionSelector(r.signature), r.selector, r.name);
  assert.equal(toFunctionSelector("hardwire(uint256)"), "0xb63c28b2");
  assert.equal(toFunctionSelector("activate(uint256)"), "0xb260c42a");
  assert.equal(claimData({ relay: "SepoliaRewardDripper" }), "0x372500ab");
  assert.equal(core.proposeSetRom(VAULT, core.ZERO).code, "ERR_UNMOUNT_UNSUPPORTED");
  assert.deepEqual(gasFees(100n), { maxPriorityFeePerGas: 1_000_000n, maxFeePerGas: 2_000_000n });
  assert.equal(gasFees(5_000_000n).maxFeePerGas, 6_000_000n);
});

test("shared Slot-2 cap: open call collateral reduces supply headroom", async () => {
  const head = async (over) => (await core.get_actionable_envelope(mock(over).io, { tokenId: 0, venue: VENUE })).cashLeg;
  const none = await head({});
  assert.equal(none.sharedSlot2CapUsd, 200n); // tier 1: 20% of 1000
  assert.equal(none.remainingSupplyHeadroomUsd, 190n); // 200 - 10 supplied
  const open = await head({ openCallUsd: 100n });
  assert.equal(open.openCallUsd, 100n);
  assert.equal(open.sharedSlot2CapUsd, 220n); // 20% of (1000 + 100)
  assert.equal(open.suppliedUsd, 10n);
  assert.equal(open.remainingSupplyHeadroomUsd, 110n); // 220 - 10 - 100
  assert.equal((await head({ openCallUsd: 1000n })).remainingSupplyHeadroomUsd, 0n); // floored

  const over = mock({ openCallUsd: 100n });
  assert.equal((await core.simulate_cash_leg(over.io, { ...cash, amount: 111n })).fence, "F6"); // seed floor still first
  const s = mock({ openCallUsd: 150n }); // cap 230, headroom 70
  const { sent, send } = sender();
  assert.equal((await core.execute_cash_leg(s.io, { ...cash, amount: 71n }, AI, send)).error, "RamSlot2CapExceeded");
  assert.equal(sent.length, 0);
  assert.equal((await core.simulate_cash_leg(s.io, { ...cash, amount: 70n })).code, "SIMULATED");
});

test("shared Slot-2 cap counts receipts from other venues", async () => {
  const env = await core.get_actionable_envelope(mock({ receipts: [RECEIPT, RECEIPT2], receipt2Bal: 40n }).io, { tokenId: 0, venue: VENUE });
  assert.equal(env.cashLeg.suppliedUsd, 50n);
  assert.equal(env.cashLeg.remainingSupplyHeadroomUsd, 150n);
});

test("UnpricedExposure(address) decodes with the offending asset", () => {
  const data = encodeErrorResult({ abi: core.ERRORS, errorName: "UnpricedExposure", args: [RECEIPT] });
  assert.equal(data.slice(0, 10), toFunctionSelector("UnpricedExposure(address)"));
  const r = core.decodeRevert(data);
  assert.equal(r.code, "UNPRICED_RECEIPT_OR_EXPOSURE");
  assert.equal(r.error, "UnpricedExposure");
  assert.equal(r.asset.toLowerCase(), RECEIPT);
  const cap = core.decodeRevert(encodeErrorResult({ abi: core.ERRORS, errorName: "ExposureCapExceeded", args: [3n, 2n] }));
  assert.deepEqual([cap.error, cap.totalCollateralUsd, cap.maxAllowedUsd], ["ExposureCapExceeded", 3n, 2n]);
});

test("unpriced receipt blocks supply but not withdraw", async () => {
  const s = mock({ unpriced: RECEIPT });
  const r = await core.simulate_cash_leg(s.io, cash);
  assert.equal(r.code, "UNPRICED_RECEIPT_OR_EXPOSURE");
  assert.equal(r.asset.toLowerCase(), RECEIPT);
  assert.equal((await core.get_actionable_envelope(s.io, { tokenId: 0, venue: VENUE })).cashLeg.remainingSupplyHeadroomUsd, 0n);
  assert.equal((await core.simulate_cash_leg(s.io, { ...cash, op: "WITHDRAW" })).ok, true);
});

test("failed receipt discovery fails closed for supply only", async () => {
  const s = mock();
  s.io.lendingReceipts = async () => { throw new Error("log range too large"); };
  assert.equal((await core.simulate_cash_leg(s.io, cash)).error, "LendingReceiptsUnavailable");
  assert.equal((await core.simulate_cash_leg(s.io, { ...cash, op: "WITHDRAW" })).ok, true);
});

test("paused or stale collateral oracle names the asset", () => {
  const r = core.decodeRevert(encodeErrorResult({ abi: core.ERRORS, errorName: "AssetIsPaused", args: [ASSET] }));
  assert.deepEqual([r.error, r.fence, r.asset.toLowerCase()], ["AssetIsPaused", "F4", ASSET]);
});

test("lending receipts come from VenueConfigured logs and bad responses throw", () => {
  const abi = parseAbi(["event VenueConfigured(address indexed venue, bool isLendingMarket, address receiptToken)"]);
  const log = (lending, receipt) => ({ topics: [...encodeEventTopics({ abi, args: { venue: VENUE } }), null, null],
    data: encodeAbiParameters([{ type: "bool" }, { type: "address" }], [lending, receipt]) });
  const got = receiptsFromLogs({ status: "1", message: "OK", result: [log(true, RECEIPT), log(false, ASSET)] });
  assert.deepEqual(got.map((x) => x.toLowerCase()), [RECEIPT]);
  assert.deepEqual(receiptsFromLogs({ status: "0", message: "No logs found", result: [] }), []);
  assert.throws(() => receiptsFromLogs({ status: "0", message: "rate limited", result: null }));
});
