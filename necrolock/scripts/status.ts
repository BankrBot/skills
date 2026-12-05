// Read-only: the launchpad's rules (#4 on Base; CHAIN=bnb: #1 on BNB Chain), the pairs Bankr lists there, and the
// newest Necrolock coins. Sends nothing.
//   node … scripts/status.ts
import { json, NETWORK, PAD, readClient } from "./common.ts";

const client = readClient();
const { settings } = client.contracts();
const [pad, quotes, page, stats] = await Promise.all([
  settings.pad(PAD),
  settings.quotes(),
  client.index.launches({ launchpad: PAD, visibility: "all", attribution: "all", limit: 10 } as never),
  client.index.launchpadStats(PAD, { window: "all", visibility: "all" }).catch(() => ({ stats: "unavailable (Bankr's index)" })),
]);

const k = pad.knobs;
console.log(`${NETWORK.name}, launchpad #${PAD}:`, json({ paused: pad.paused, vanity: pad.vanity, payees: pad.payees, capController: pad.capController }));
console.log("defaults:", {
  tradingFee: `${Number(k.steadyPips.default) / 10_000}%`,
  snipeFee: `${Number(k.startPips.default) / 10_000}% over ${k.decaySecs.default}s`,
  walletCap: `${Number(k.capBps.default) / 100}% for ${Number(k.capSecs.default) / 3600}h`,
  creatorVest: `${Number(k.vestBps.default) / 100}%`,
});
console.log("pairs:", quotes.filter((q) => q.listed).map((q) => q.quote));
console.log("totals:", json(stats.stats));
for (const l of page.launches) console.log(`${l.deployedAt}  ${l.symbol?.padEnd(8)} ${l.tokenAddress}  ${l.name}`);
