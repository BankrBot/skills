// nest skill: zero-dependency chain access (node >= 18). Raw JSON-RPC over fetch with a fallback RPC, word helpers,
// reads, eth_simulateV1 rehearsals and chunked log scans. Nothing here signs or sends.
import { RPCS, CHAIN_ID } from "./markets.mjs";

export const SEL = {
  balanceOf: "70a08231", approve: "095ea7b3", transfer: "a9059cbb", slot0: "3850c7bd", latestRoundData: "feaf968c",
  decimals: "313ce567", floorOut: "07cdcb0d", exactInputSingle: "a026383e", getL1Fee: "49948e0e",
};
export const INVESTED_TOPIC = "0xbbd400e48639fd50ce853d07397504b6c7b16049c8b48a8137305f24451ed46c";
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export const strip0x = (h) => (h.startsWith("0x") ? h.slice(2) : h);
export const word = (hex) => strip0x(hex).padStart(64, "0");
export const addrWord = (a) => word(a.toLowerCase());
export const uintWord = (v) => word(BigInt(v).toString(16));
export const intWord = (v) => { let b = BigInt(v); if (b < 0n) b += 1n << 256n; return word(b.toString(16)); };
export const wordAt = (dataNo0x, i) => dataNo0x.slice(i * 64, (i + 1) * 64);
export const big = (w) => (w ? BigInt("0x" + w) : 0n);
export const toInt = (w) => { let v = big(w); if (v >= 1n << 255n) v -= 1n << 256n; return v; };
export const isAddress = (a) => /^0x[0-9a-fA-F]{40}$/.test(a ?? "");

let rpcIndex = 0;
export async function rpc(method, params) {
  let last;
  for (let attempt = 0; attempt < RPCS.length; attempt++) {
    const url = process.env.BASE_RPC_URL && attempt === 0 ? process.env.BASE_RPC_URL : RPCS[(rpcIndex + attempt) % RPCS.length];
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (body.error) throw new Error(JSON.stringify(body.error).slice(0, 200));
      return body.result;
    } catch (e) { last = e; }
  }
  throw new Error(`Base did not answer ${method}: ${last?.message ?? last}`);
}

export const call = (to, data, from) => rpc("eth_call", [{ to, data: "0x" + strip0x(data), ...(from ? { from } : {}) }, "latest"]);
export const balanceOf = async (token, owner) => big(strip0x(await call(token, SEL.balanceOf + addrWord(owner))));
export const ethBalance = async (owner) => BigInt(await rpc("eth_getBalance", [owner, "latest"]));
export const blockNumber = async () => BigInt(await rpc("eth_blockNumber", []));
/** The latest block's number and time (seconds): every age and cursor in a run is measured against this one block. */
export async function head() {
  const b = await rpc("eth_getBlockByNumber", ["latest", false]);
  return { number: BigInt(b.number), time: Number(BigInt(b.timestamp)) };
}
export const hasCode = async (a) => (await rpc("eth_getCode", [a, "latest"])) !== "0x";

/** A stock's pool price in USDC per whole token (USDC 6 decimals, stock tokens 8). */
export async function poolPrice(s) {
  const d = strip0x(await call(s.pool, SEL.slot0));
  const sqrt = Number(big(wordAt(d, 0))) / 2 ** 96, p = sqrt * sqrt; // token1 per token0, raw units
  return (s.usdcIsToken0 ? 1 / p : p) * 100;
}

/**
 * The stock's Chainlink reference: price per token, its raw answer and decimals, when it was set and its age in
 * seconds at `now` (the chain's time). A short or empty answer, or a price that is not positive, reads as price 0,
 * which shuts the stock's gate.
 */
export async function reference(s, now) {
  const [r, dec] = await Promise.all([call(s.feed, SEL.latestRoundData), call(s.feed, SEL.decimals)]);
  const d = strip0x(r), dd = strip0x(dec);
  if (d.length < 5 * 64 || dd.length < 64) return { price: 0, answer: 0n, decimals: 0, updatedAt: 0, age: -1 };
  const decimals = Number(big(dd)), answer = toInt(wordAt(d, 1)), updatedAt = Number(big(wordAt(d, 3)));
  return { price: answer > 0n ? Number(answer) / 10 ** decimals : 0, answer, decimals, updatedAt, age: now - updatedAt };
}

/** Nest's router's own floor for a buy: the least stock (8 decimals) `usdcIn` may buy. Throws if the router refuses. */
export async function floorOut(router, pool, usdcIn) {
  const d = strip0x(await call(router, SEL.floorOut + addrWord(pool) + uintWord(usdcIn)));
  if (d.length !== 64 || big(d) === 0n) throw new Error("Nest's router gave no price floor");
  return big(d);
}

/** Base's L1 data fee for a transaction's calldata, in wei (the GasPriceOracle predeploy). */
export async function l1Fee(data) {
  const body = strip0x(data) + "ff".repeat(110), len = body.length / 2; // plus about what a signed transaction adds
  const enc = SEL.getL1Fee + uintWord(32) + uintWord(len) + body.padEnd(Math.ceil(body.length / 64) * 64, "0");
  return big(strip0x(await call("0x420000000000000000000000000000000000000F", enc)));
}

/**
 * Rehearses calls in order from `from` on live Base state (eth_simulateV1, nothing sent). Each call may carry its own
 * gas limit; `overrides` are state overrides (used only by the self-test). Returns each call's status, gas and data.
 */
export async function simulate(from, calls, overrides) {
  const [res] = await rpc("eth_simulateV1", [{
    blockStateCalls: [{ calls: calls.map((c) => ({ from, to: c.to, data: "0x" + strip0x(c.data), ...(c.gas ? { gas: "0x" + BigInt(c.gas).toString(16) } : {}) })), ...(overrides ? { stateOverrides: overrides } : {}) }],
    validation: false,
  }, "latest"]);
  return res.calls.map((c) => ({ ok: c.status === "0x1", gasUsed: BigInt(c.gasUsed), data: c.returnData, error: c.error?.message ?? (c.status === "0x1" ? null : c.returnData) }));
}

/** Logs from `fromBlock` through `toBlock` (default: the latest), in chunks of 50,000 blocks (Base makes one every 200 ms). */
export async function logs(address, topics, fromBlock, toBlock) {
  const latest = toBlock ?? (await blockNumber()), out = [];
  for (let from = BigInt(fromBlock); from <= latest; from += 50_000n) {
    const to = from + 49_999n < latest ? from + 49_999n : latest;
    out.push(...(await rpc("eth_getLogs", [{ address, topics, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16) }])));
  }
  return out;
}

/** One unsigned transaction as Bankr's submit flow takes it. */
export const tx = (to, data, gas, description) => ({ to, data: "0x" + strip0x(data), value: "0", chainId: CHAIN_ID, gas: gas.toString(), description });

/** Prints the one JSON object every script returns, and exits non-zero when a gate failed. */
export function finish(out) {
  // Exit only once stdout has taken all of it: a long history piped to the agent must not be cut off.
  process.stdout.write(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n", () => process.exit(out.ok ? 0 : 1));
  return new Promise(() => {}); // nothing after a finish runs
}

/** `--name value` flags and positional arguments. */
export function args(argv = process.argv.slice(2)) {
  const flags = {}, rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) { const k = argv[i].slice(2), v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true"; flags[k] = v; }
    else rest.push(argv[i]);
  }
  return { flags, rest };
}
