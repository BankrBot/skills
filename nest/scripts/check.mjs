// nest skill: rehearse one transaction from a plan on Base's latest state, at its own gas limit, right before it is
// submitted. A pool that moved, a deadline that passed, or a floor that no longer holds shows up here, not on chain.
// Usage: node scripts/check.mjs <wallet> --to <to> --data <data> --gas <gas>
import { args, finish, isAddress, simulate } from "./lib/chain.mjs";

const { flags, rest } = args();
const wallet = rest[0];
if (!isAddress(wallet) || !isAddress(flags.to) || !/^0x[0-9a-fA-F]+$/.test(flags.data ?? "") || !/^\d+$/.test(flags.gas ?? "")) {
  await finish({ ok: false, gate: "input", report: "Give the wallet, then --to, --data and --gas exactly as the plan printed them." });
}
let r;
try { [r] = await simulate(wallet, [{ to: flags.to, data: flags.data, gas: BigInt(flags.gas) }]); }
catch (e) { await finish({ ok: false, gate: "rpc", report: `Stop: Base did not answer the check (${e.message}). Don't submit this step.` }); }
await finish(r.ok
  ? { ok: true, report: "Rehearsed on Base just now: it goes through at its gas limit." }
  : { ok: false, gate: "rehearsal", report: `Stop: this step would fail on Base now (${r.error}). Don't submit it. If this plan's sales already went through, offer the plan's \`recover\` command to the user; otherwise tell the user and wait.` });
