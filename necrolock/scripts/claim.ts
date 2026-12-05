// Show and claim every fee the wallet is owed on Bankr's ledger (CHAIN=bnb for BNB Chain): creator fees, the
// launchpad payee share, and pull balances.
//   ACCOUNT=0x<Bankr wallet> [CHAIN=bnb] node … scripts/claim.ts     prints the claim transactions for Bankr to submit
import { json, NETWORK, printForBankr, wallet } from "./common.ts";

const { address, client } = wallet();
const owed = await client.fees.getOwed(address);
console.log(`owed on ${NETWORK.name} per pair currency:`, json(owed.totalByQuote));
if (owed.buckets.length === 0 && owed.balances.length === 0) {
  console.log("Nothing to claim.");
  process.exit(0);
}

const { txs } = await client.fees.buildClaimAll(address);
printForBankr(`claim Necrolock fees on ${NETWORK.name} to ${address} (${txs.length} transaction(s), gas in ${NETWORK.native}).`, txs.map((tx, i) => ({ step: `claim ${i + 1}/${txs.length}`, ...tx })));
