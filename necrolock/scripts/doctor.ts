// Health check: run this first when something hangs or fails. Read-only, sends nothing, finishes in seconds.
//   [ACCOUNT=0x<Bankr wallet>] [CHAIN=bnb] node … scripts/doctor.ts
// Checks the network choice, the wallet, the RPC, necrolock.fun's API (what the Bankr agent's HTTP tool calls) and
// Bankr's factory, and says what to do about each problem.
import { formatEther, getAddress, isAddress } from "viem";

import { classify, NETWORK, PAD, publicClient, readClient } from "./common.ts";

const results: { check: string; ok: boolean; detail: string; fix?: string }[] = [];
async function check(name: string, run: () => Promise<string>, fix: string) {
  const t0 = Date.now();
  try {
    const detail = await Promise.race([run(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timed out after 15 s")), 15_000))]);
    results.push({ check: name, ok: true, detail: `${detail} (${Date.now() - t0} ms)` });
  } catch (e) {
    results.push({ check: name, ok: false, detail: `${classify(e).code}: ${classify(e).detail}`, fix });
  }
}

await check("network", async () => `${NETWORK.name} (chainId ${NETWORK.chain.id}), Necrolock launchpad #${PAD}`, "Set CHAIN=base or CHAIN=bnb.");
await check(
  "rpc",
  async () => `block ${await publicClient.getBlockNumber()}`,
  `The RPC for ${NETWORK.name} didn't answer. Set ${NETWORK.chain.id === 56 ? "BSC_RPC_URL" : "BASE_RPC_URL"} to another public RPC.`,
);
await check(
  "necrolock api",
  async () => {
    const r = await fetch("https://necrolock.fun/api/agent/ping", { signal: AbortSignal.timeout(10_000) });
    const j = (await r.json()) as { ok?: boolean };
    if (!r.ok || !j.ok) throw new Error(`HTTP ${r.status}`);
    return "reachable";
  },
  "necrolock.fun is unreachable from here. Retry in a minute; if the agent's HTTP calls also hang, use these scripts with ACCOUNT instead.",
);
await check(
  "bankr factory",
  async () => {
    const s = await readClient().status();
    if (s.paused || s.gated) throw new Error(s.paused ? "paused" : "gated");
    return "accepting launches";
  },
  "Bankr's factory isn't accepting launchpad launches right now. Try later.",
);
const acct = process.env.ACCOUNT?.trim();
if (acct)
  await check(
    "wallet",
    async () => {
      if (!isAddress(acct, { strict: false })) throw new Error(`"${acct.slice(0, 50)}" is not an address`);
      const bal = await publicClient.getBalance({ address: getAddress(acct) });
      if (bal === 0n) throw new Error(`no ${NETWORK.native} on ${NETWORK.name} for gas`);
      return `${formatEther(bal)} ${NETWORK.native}`;
    },
    `ACCOUNT must be the user's Bankr wallet, holding some ${NETWORK.native} on ${NETWORK.name} for gas.`,
  );
else results.push({ check: "wallet", ok: false, detail: "ACCOUNT not set", fix: "Set ACCOUNT=0x<the user's Bankr wallet>. Never ask for a private key." });

for (const r of results) console.log(`${r.ok ? "OK  " : "FAIL"} ${r.check.padEnd(14)} ${r.detail}${r.fix ? `\n     → ${r.fix}` : ""}`);
const bad = results.filter((r) => !r.ok);
console.log(bad.length ? `\n${bad.length} problem(s). Fix them before launching or trading.` : "\nAll good.");
console.log(JSON.stringify({ ok: bad.length === 0, results }));
process.exit(bad.length ? 1 : 0);
