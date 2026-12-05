// Show and claim the wallet's hold-to-earn rewards on Necrolock coins: every coin streams part of its fees to whoever
// holds it. Pass token addresses, or none to check every coin on the launchpad (#4 on Base; CHAIN=bnb: #1 on BNB Chain).
//   ACCOUNT=0x<Bankr wallet> [CHAIN=bnb] node … scripts/holders.ts [0x…dead …]   prints the claim for Bankr to submit
import { erc20Abi, formatUnits, type Address } from "viem";

import { args, NETWORK, PAD, printForBankr, publicClient, tokenArg, wallet } from "./common.ts";

const { address, client } = wallet();
let tokens: Address[] = args.map((a) => tokenArg(a, "holders.ts [token …]"));
if (tokens.length === 0) {
  // Every coin on the pad (pages of 100, at most 1,000), not only the newest 100.
  const launches: { tokenAddress: Address }[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 10; i++) {
    const page = (await client.index.launches({ launchpad: PAD, visibility: "all", attribution: "all", limit: 100, ...(cursor ? { cursor } : {}) } as never)) as {
      launches: { tokenAddress: Address }[];
      nextCursor: string | null;
    };
    launches.push(...page.launches);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  const balances = await publicClient.multicall({
    contracts: launches.map((l) => ({ address: l.tokenAddress, abi: erc20Abi, functionName: "balanceOf", args: [address] }) as const),
    allowFailure: true,
  });
  tokens = launches.filter((_, i) => balances[i].status === "success" && (balances[i].result as bigint) > 0n).map((l) => l.tokenAddress);
}
if (tokens.length === 0) {
  console.log(`This wallet holds no Necrolock coins on ${NETWORK.name}, so it has no holder rewards there.`);
  process.exit(0);
}

let any = false;
for (const t of tokens) {
  // One coin failing to read shouldn't hide the others.
  const s = await client.holders.get(t, address).catch((e: Error) => (console.log(t, "couldn't read:", e.message.split("\n")[0]), null));
  if (!s) continue;
  const legs = Object.entries(s.legs).filter(([, v]) => v.asset && v.earned > 0n);
  if (legs.length === 0) continue;
  any = true;
  const parts = await Promise.all(
    legs.map(async ([leg, v]) => {
      const decimals = await publicClient.readContract({ address: v.asset as Address, abi: erc20Abi, functionName: "decimals" }).catch(() => 18);
      const symbol = await publicClient.readContract({ address: v.asset as Address, abi: erc20Abi, functionName: "symbol" }).catch(() => leg);
      return `${formatUnits(v.earned, decimals)} ${symbol}`;
    }),
  );
  console.log(t, parts.join(" + "));
}
if (!any) {
  console.log("Nothing earned yet. Rewards accrue every second while you hold.");
  process.exit(0);
}

const plan = await client.holders.buildClaimAll(address, tokens);
printForBankr(`claim holder rewards on ${NETWORK.name} to ${address} (${plan.txs.length} transaction(s), gas in ${NETWORK.native}).`, plan.txs.map((tx, i) => ({ step: `holder claim ${i + 1}/${plan.txs.length}`, ...tx })));
