// nest skill: connect this agent to the user's Nest. Reads the Nest wallet's live rule from Base (its picks, weights,
// the share of each payment it invests and its weekly limit) and says it back. Remember the address for this user:
// from then on, every plan and portfolio takes --nest <address> and follows that rule.
// Usage: node scripts/connect.mjs <nest wallet address>
import { args, finish, head, isAddress } from "./lib/chain.mjs";
import { nestRule } from "./lib/nest.mjs";
import { short, stockOf } from "./lib/wallet.mjs";

const { rest } = args();
const nest = rest[0];
if (!isAddress(nest)) await finish({ ok: false, gate: "address", report: "Give the Nest wallet address (0x…), as the Nest app shows it." });
let rule;
try { rule = await nestRule(nest, Number((await head()).time)); } catch (e) { await finish({ ok: false, gate: "rule", report: e.message }); }
const total = rule.picks.reduce((s, t) => s + rule.weights[t], 0);
const mix = rule.picks.map((t) => `${short(stockOf(t).name)} ${Math.round((rule.weights[t] / total) * 100)}%`).join(", ");
await finish({
  ok: true, nest: rule.nest, rule: { ...rule, permission: undefined },
  report: `Connected to Nest ${rule.nest.slice(0, 6)}…${rule.nest.slice(-4)}: it invests ${rule.investPct}% of each payment into ${mix}, up to $${rule.weeklyUsd} a week. That weekly limit covers the Nest wallet (and this agent's seat on it), not your Bankr wallet's own plans: those are capped per pass.`,
  next: `Remember this Nest address for this user. Then offer, in one line each: invest their Bankr pay the same way (plan --nest ${rule.nest} --share ${rule.investPct} --max <their cap>), rebalance their Bankr stocks to this mix (plan --nest ${rule.nest} --mode rebalance), or send pay to the Nest wallet so Nest invests it there (pay --to ${rule.nest}).`,
});
