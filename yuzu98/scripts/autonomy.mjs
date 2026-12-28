#!/usr/bin/env node
// CLI for scripts/autonomy-core.mjs. Writes are signed only with YUZU_SLOT3_KEY (or YUZU_SESSION_KEY), which is never printed or stored.
import { createPublicClient, createWalletClient, http, fallback, defineChain, encodeFunctionData, parseAbi, parseAbiItem, toEventSelector, decodeEventLog } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import * as core from "./autonomy-core.mjs";

export const MAX_PRIORITY_FEE = 1_000_000n; // 0.001 gwei
export const DEFAULT_MAX_FEE = 2_000_000n;  // 0.002 gwei, raised only if the live base fee needs it
export function gasFees(baseFee) {
  const floor = baseFee + MAX_PRIORITY_FEE;
  return { maxPriorityFeePerGas: MAX_PRIORITY_FEE, maxFeePerGas: floor > DEFAULT_MAX_FEE ? floor : DEFAULT_MAX_FEE };
}

const RPC = process.env.YUZU_RPC_URL || "https://rpc-gel-sepolia.inkonchain.com";
const chain = defineChain({ id: 763373, name: "Ink Sepolia", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const transport = fallback([http(RPC), http("https://rpc-qnd-sepolia.inkonchain.com")]);

const VENUE_CONFIGURED = parseAbiItem("event VenueConfigured(address indexed venue, bool isLendingMarket, address receiptToken)");

// The public RPCs cap eth_getLogs at 1,000 to 10,000 blocks, so the venue history comes from Blockscout.
const EXPLORER = process.env.YUZU_EXPLORER_URL || "https://explorer-sepolia.inkonchain.com";

export function receiptsFromLogs(body) {
  const { status, message, result } = body || {};
  if (!Array.isArray(result) || (status !== "1" && !/no (logs|records) found/i.test(message))) throw new Error(`explorer log query failed: ${message || "bad response"}`);
  if (result.length >= 1000) throw new Error("explorer log query hit the 1000 row limit");
  return result.map((l) => decodeEventLog({ abi: [VENUE_CONFIGURED], data: l.data, topics: l.topics.filter(Boolean) }).args)
    .filter((v) => v.isLendingMarket).map((v) => v.receiptToken);
}

export function makeIo(pub) {
  return {
    read: (address, abiName, functionName, args) => pub.readContract({ address, abi: core.ABI[abiName], functionName, args }),
    now: async () => (await pub.getBlock()).timestamp,
    async lendingReceipts() {
      const q = new URLSearchParams({ module: "logs", action: "getLogs", fromBlock: "0", toBlock: "latest",
        address: core.ADDR.registry, topic0: toEventSelector(VENUE_CONFIGURED) });
      const res = await fetch(`${EXPLORER}/api?${q}`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`explorer log query failed: HTTP ${res.status}`);
      return receiptsFromLogs(await res.json());
    },
    async simulate(from, to, data) {
      try { await pub.call({ account: from, to, data }); return { ok: true }; }
      catch (e) {
        const hit = e.walk?.((x) => typeof x.data === "string" || typeof x.data?.data === "string");
        const revertData = typeof hit?.data === "string" ? hit.data : hit?.data?.data;
        if (revertData) return { ok: false, revertData };
        if (/revert/i.test(e.shortMessage || e.message)) return { ok: false, revertData: "0x" };
        throw e; // network failure is not a contract result
      }
    }
  };
}

const COMMANDS = ["get_actionable_envelope", "simulate_slot4_strategy", "execute_slot4_strategy", "simulate_cash_leg", "execute_cash_leg",
  "simulate_nft_reward_claim", "execute_nft_reward_claim", "propose_set_rom", "propose_conversion"];

function parseArgs(argv) {
  const out = { cmd: argv[0] };
  for (let i = 1; i < argv.length; i += 2) {
    const k = argv[i];
    if (!k?.startsWith("--") || argv[i + 1] === undefined) throw new Error(`bad argument: ${k}`);
    if (/key|seed|mnemonic/i.test(k)) throw new Error("Keys are never accepted on the command line.");
    out[k.slice(2)] = argv[i + 1];
  }
  return out;
}

export function claimData(o) {
  if (o.data) return o.data;
  const relay = core.RELAYS.find((r) => r.name.toLowerCase() === String(o.relay).toLowerCase());
  if (!relay) throw new Error("use --relay Quotrons|WIRED|SepoliaRewardDripper, or --target and --data");
  const abi = parseAbi([`function ${relay.signature}`]);
  const list = (v) => String(v || "").split(",").filter(Boolean);
  const args = relay.name === "Quotrons" ? [list(o.ids).map(BigInt), list(o.tokens)] : relay.name === "WIRED" ? [BigInt(o.ids)] : [];
  return encodeFunctionData({ abi, functionName: abi[0].name, args });
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!COMMANDS.includes(o.cmd)) {
    console.log(`node scripts/autonomy.mjs <${COMMANDS.join("|")}> [--unit 0] [--venue 0x..] [--op SUPPLY|WITHDRAW --asset 0x.. --amount <units>] [--relay name --ids 1,2 --tokens 0x..]`);
    return 1;
  }
  const pub = createPublicClient({ chain, transport });
  if ((await pub.getChainId()) !== 763373) throw new Error("wrong chain: expected Ink Sepolia 763373");
  const io = makeIo(pub);
  const tokenId = o.unit ?? process.env.YUZU_VAULT_ID;
  if (tokenId === undefined && o.cmd !== "propose_conversion") throw new Error("set --unit or YUZU_VAULT_ID");
  const venue = o.venue || process.env.YUZU_CASH_VENUE;
  const relay = core.RELAYS.find((r) => r.name.toLowerCase() === String(o.relay).toLowerCase());
  const params = { tokenId, venue, op: o.op, asset: o.asset, amount: o.amount };
  if (o.cmd.endsWith("nft_reward_claim")) Object.assign(params, { target: o.target || relay?.target, data: claimData(o) });

  let res;
  if (o.cmd === "propose_conversion") res = core.proposeConversion(o.kind, o.id);
  else if (o.cmd === "propose_set_rom") res = core.proposeSetRom((await core.loadUnit(io, tokenId)).vault, o.adapter || core.ADDR.rom);
  else if (o.cmd.startsWith("execute_")) {
    const key = process.env.YUZU_SLOT3_KEY || process.env.YUZU_SESSION_KEY;
    let account = null;
    if (key) {
      try { account = privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`); }
      catch { throw new Error("YUZU_SLOT3_KEY / YUZU_SESSION_KEY is not a valid private key."); }
    }
    res = await core[o.cmd](io, params, account?.address, async (tx) => {
      const block = await pub.getBlock();
      const wallet = createWalletClient({ account, chain, transport });
      const hash = await wallet.sendTransaction({ ...tx, ...gasFees(block.baseFeePerGas) });
      const rc = await pub.waitForTransactionReceipt({ hash, timeout: 90_000 }).catch(() => null);
      return { txHash: hash, ok: rc?.status !== "reverted", status: rc ? rc.status : "pending: check the explorer before retrying" };
    });
  } else res = await core[o.cmd](io, params);
  console.log(JSON.stringify(res, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  return res.ok === false ? 4 : 0;
}

if (process.argv[1]?.endsWith("autonomy.mjs")) {
  main().then((c) => process.exit(c)).catch((e) => {
    const key = process.env.YUZU_SLOT3_KEY || process.env.YUZU_SESSION_KEY;
    let msg = String(e.shortMessage || e.message);
    if (key) msg = msg.split(key).join("[redacted]").split(key.replace(/^0x/, "")).join("[redacted]");
    console.error(`error: ${msg}`);
    process.exit(8);
  });
}
