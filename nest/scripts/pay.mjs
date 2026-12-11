// nest skill: pay a Nest pay link (public or private) in USDC on Base.
// Usage: node scripts/pay.mjs <nest pay link> <amount in USDC> --from <paying wallet>
//        node scripts/pay.mjs --to <address> <amount in USDC> --from <paying wallet>   (a bare address, said explicitly)
// A Nest pay link is https://<nest host>/pay/<address>: a Nest wallet, or a private link's own payment address.
import { BUILDER_SUFFIX, USDC } from "./lib/markets.mjs";
import { addrWord, args, balanceOf, finish, isAddress, SEL, simulate, strip0x, tx, uintWord } from "./lib/chain.mjs";

const { flags, rest } = args();
const fail = (gate, report) => finish({ ok: false, gate, report });
const link = flags.to ? null : String(rest[0] ?? "");
const amountText = String(flags.to ? rest[0] : rest[1]);
// Only Nest's own hosts count as a Nest pay link; any other address must be given with --to, on purpose.
const NEST_HOSTS = ["nest.timidan.xyz", "localhost:3210"];
const hostOk = (() => { try { return NEST_HOSTS.includes(new URL(link).host); } catch { return false; } })();
const to = flags.to ?? (hostOk ? (link.match(/^https?:\/\/[^/\s]+\/pay\/(0x[0-9a-fA-F]{40})\/?(?:[?#][^\s]*)?$/) ?? [])[1] : undefined);
const from = flags.from;
if (!isAddress(to)) await fail("link", "Give a Nest pay link (https://…/pay/0x…, the address exactly 40 hex digits) or --to <address>.");
if (!/^\d+(\.\d{1,6})?$/.test(amountText) || !(Number(amountText) >= 0.01)) await fail("amount", "Give an amount in USDC, at least 0.01, up to 6 decimals.");
if (!isAddress(from)) await fail("from", "Give the paying wallet with --from 0x….");
if (from.toLowerCase() === to.toLowerCase()) await fail("to", "That link pays this same wallet.");
const [whole, frac = ""] = amountText.split(".");
const units = BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
if ((await balanceOf(USDC, from)) < units) await fail("balance", `The paying wallet holds less than ${amountText} USDC.`);
const call = { to: USDC, data: SEL.transfer + addrWord(to) + uintWord(units) + strip0x(BUILDER_SUFFIX) };
const [r] = await simulate(from, [{ ...call, gas: 300_000n }]);
if (!r.ok) await fail("rehearsal", `The payment would fail on Base: ${r.error}`);
await finish({
  ok: true,
  confirm: `From wallet ${from}: pay exactly ${amountText} USDC to ${to} on Base? yes/no`,
  report: `${amountText} USDC to ${to}, on Base only.`,
  txs: [tx(USDC, call.data, (r.gasUsed * 3n) / 2n + 20_000n, `Pay ${amountText} USDC to ${to}`)],
  next: "Check the signing wallet is the --from wallet, then submit the one tx unchanged, with its gas, and wait for it to be mined.",
});
