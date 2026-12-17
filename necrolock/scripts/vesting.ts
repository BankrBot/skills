// A coin's vesting, and releasing what has unlocked. The creator releases their own schedule; anyone may push the
// holders' vested slice to the coin's distributor.
//   ACCOUNT=0x<Bankr wallet> [CHAIN=bnb] node … scripts/vesting.ts 0x…dead   prints the release for Bankr to submit
import { formatUnits } from "viem";

import { args, NETWORK, printForBankr, tokenArg, wallet } from "./common.ts";

const token = tokenArg(args[0], "vesting.ts <token>");
const { address, client } = wallet();
const v = await client.vesting.get(token);
if (!v.escrow || v.schedules.length === 0 || v.vestingStart == null) {
  console.log("This coin has no vesting.");
  process.exit(0);
}

const start = Number(v.vestingStart);
const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
const actions: { label: string; build: () => ReturnType<typeof client.vesting.buildRelease> }[] = [];
for (const s of v.schedules) {
  const mine = s.beneficiary.toLowerCase() === address.toLowerCase();
  console.log(
    `${s.role.padEnd(8)} total ${formatUnits(s.total, 18)} · released ${formatUnits(s.released, 18)} · releasable now ${formatUnits(s.releasable, 18)} · cliff ${day(start + Number(s.cliffSeconds))} · ends ${day(start + Number(s.durationSeconds))}${mine ? " (this wallet)" : ""}`,
  );
  if (s.releasable === 0n) continue;
  if (s.role === "creator" && mine) actions.push({ label: "release creator vest", build: () => client.vesting.buildRelease(token, address) });
  if (s.role === "holders") actions.push({ label: "push holders' vest", build: () => client.vesting.buildReleaseToHolders(token, address) });
}
if (actions.length === 0) {
  console.log("Nothing this wallet can release right now.");
  process.exit(0);
}
const txs = await Promise.all(actions.map(async (a) => ({ step: a.label, ...(await a.build()) })));
printForBankr(`${actions.map((a) => a.label).join(" and ")} for ${token} on ${NETWORK.name} (gas in ${NETWORK.native}).`, txs);
