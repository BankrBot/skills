#!/usr/bin/env node
// Read-only helper for Empire Builder vault transactions. Node 18+, no dependencies.
// It never signs, never sends a transaction and never reads a key or any environment variable.
//
//   node vault.mjs check --empire <empire_id> --wallet 0x… --board <leaderboard uuid> \
//        --mode even|weighted|raffle --recipients 100 [--winners 10] \
//        --tokens 0x…,0x… --percent 50 --max 8453:0x…=1000,42161:0x…=250 --file prepare.json
//   node vault.mjs tx   --file prepare.json --digest <sha256 from check> --index 0
//   node vault.mjs burn --empire <empire_id> --wallet 0x… --chain 8453 --amount 1000
//
// `check` verifies a saved POST /api/distribute-prepare response against terms passed on the command
// line and data it fetches itself. Nothing in the response is trusted to say who should be paid or how
// much: the recipients come from the leaderboard, read separately, and the amounts are recomputed.
// `tx` prints one transaction of a checked plan, and refuses if the file no longer matches the digest.
// `burn` builds the vault call that burns the empire's own token.
// Each prints JSON, or "STOP: …" and exits 1.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API = 'https://www.empirebuilder.world';
const RPC = {
  8453: 'https://mainnet.base.org',
  42161: 'https://arb1.arbitrum.io/rpc',
};
const SEL = {
  executeBatch: '0x34fcd5be',
  execute: '0x5c1c6dcd',
  transfer: '0xa9059cbb',
  owner: '0x8da5cb5b',
  decimals: '0x313ce567',
  balanceOf: '0x70a08231',
};
const NATIVE = '0x0000000000000000000000000000000000000000';
const DEAD = '0x000000000000000000000000000000000000dead';
/** The most wallets the API pays from a leaderboard named by UUID. */
const MAX_RECIPIENTS = 1000;

class Stop extends Error {}
const need = (ok, why) => {
  if (!ok) throw new Stop(why);
};
const lower = (v) => String(v ?? '').toLowerCase();
const isAddress = (v) => /^0x[0-9a-f]{40}$/.test(v);
const word = (n) => BigInt(n).toString(16).padStart(64, '0');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    need(argv[i].startsWith('--') && argv[i + 1] !== undefined, `expected "--name value", got "${argv[i]}"`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

// ---- ABI encoding: Call = (address target, uint256 value, bytes data) ----
function encodeCall({ target, value, data }) {
  const hex = data.slice(2);
  const padded = hex.padEnd(Math.ceil(hex.length / 64) * 64, '0');
  return word(target) + word(value) + word(96) + word(hex.length / 2) + padded;
}
function encodeExecuteBatch(calls) {
  const parts = calls.map(encodeCall);
  let offset = calls.length * 32;
  const heads = parts.map((part) => {
    const head = word(offset);
    offset += part.length / 2;
    return head;
  });
  return SEL.executeBatch + word(32) + word(calls.length) + heads.join('') + parts.join('');
}
const encodeExecute = (call) => SEL.execute + word(32) + encodeCall(call);

// ---- Chain reads ----
async function rpc(chainId, method, params) {
  const res = await fetch(RPC[chainId], {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json();
  need(json.result !== undefined, `chain ${chainId} ${method} failed: ${json.error?.message ?? res.status}`);
  return json.result;
}
const call = (chainId, to, data) => rpc(chainId, 'eth_call', [{ to, data }, 'latest']);

async function assertOwnedVault(chainId, vault, wallet) {
  need(BigInt(await rpc(chainId, 'eth_chainId', [])) === BigInt(chainId), `RPC is not chain ${chainId}`);
  const code = await rpc(chainId, 'eth_getCode', [vault, 'latest']);
  need(code !== '0x', `vault ${vault} is not deployed on chain ${chainId}`);
  const owner = '0x' + (await call(chainId, vault, SEL.owner)).slice(-40);
  need(lower(owner) === wallet, `vault owner on chain ${chainId} is ${owner}, not ${wallet}`);
}
async function balanceAndDecimals(chainId, token, holder) {
  if (token === NATIVE) {
    return [BigInt(await rpc(chainId, 'eth_getBalance', [holder, 'latest'])), 18];
  }
  const balance = BigInt(await call(chainId, token, SEL.balanceOf + word(holder)));
  return [balance, Number(BigInt(await call(chainId, token, SEL.decimals)))];
}
function units(amount, decimals) {
  const s = amount.toString().padStart(decimals + 1, '0');
  const whole = s.slice(0, s.length - decimals);
  const frac = decimals ? s.slice(-decimals).replace(/0+$/, '') : '';
  return frac ? `${whole}.${frac}` : whole;
}
/** A decimal string as base units, exactly. More decimals than the token has is refused, not rounded. */
function toBaseUnits(text, decimals, what) {
  need(/^\d+(\.\d+)?$/.test(text ?? ''), `${what} must be a positive decimal number`);
  const [whole, frac = ''] = text.split('.');
  need(frac.length <= decimals, `${what} has more decimals than the token's ${decimals}`);
  return BigInt(whole + frac.padEnd(decimals, '0'));
}

// ---- Empire Builder reads (each is public and independent of the prepare response) ----
async function getJson(path) {
  const res = await fetch(`${API}${path}`, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  need(res.ok, `${path}: HTTP ${res.status}`);
  return res.json();
}
async function loadEmpire(id) {
  need(/^[A-Za-z0-9_-]{1,120}$/.test(id ?? ''), '--empire must be an Empire ID');
  const { empire } = await getJson(`/api/empires/${id}`);
  const vault = lower(empire?.empire_address);
  need(isAddress(vault), `empire ${id} has no vault address`);
  return { empire, vault };
}

/** The integer weight the API gives a leaderboard score: its whole part, and never less than 1. */
function scoreWeight(score) {
  if (score === null || score === undefined) return 1n;
  const raw = String(score).trim();
  if (!raw || raw.toLowerCase() === 'nan') return 1n;
  const fromNumber = () => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 1n;
    const f = Math.floor(n);
    return f <= 0 || f > Number.MAX_SAFE_INTEGER ? 1n : BigInt(f);
  };
  if (/e/i.test(raw)) return fromNumber();
  const m = raw.match(/^(-?)(\d+)/);
  if (m) {
    const b = BigInt(m[1] + m[2]);
    return b > 0n ? b : 1n;
  }
  return fromNumber();
}

/** The wallets a payout from this board may reach, in rank order, with their weights. */
async function loadEligible(empireId, empire, vault, board, count) {
  const { leaderboard, entries } = await getJson(`/api/leaderboards/${board}`);
  need(
    lower(leaderboard?.base_token) === lower(empire.base_token) && lower(leaderboard?.empire_address) === vault,
    `leaderboard ${board} does not belong to this empire`,
  );
  need(Array.isArray(entries) && entries.length > 0, `leaderboard ${board} has no entries`);
  const { blockedAddresses } = await getJson(`/api/blocked/${empireId}`);
  need(Array.isArray(blockedAddresses), 'could not read the empire\'s blocked wallets');
  const blocked = new Set([...blockedAddresses.map(lower), vault]);

  const ranked = [...entries].sort((a, b) => Number(a.rank) - Number(b.rank));
  const eligible = [];
  const skippedBlocked = [];
  const seen = new Set();
  for (const entry of ranked) {
    const address = lower(entry.address);
    need(isAddress(address), `leaderboard entry at rank ${entry.rank} is not an address`);
    if (blocked.has(address)) {
      skippedBlocked.push(address);
      continue;
    }
    need(!seen.has(address), `leaderboard lists ${address} twice`);
    seen.add(address);
    eligible.push({ address, rank: Number(entry.rank), weight: scoreWeight(entry.score) });
    if (eligible.length >= count) break;
  }
  return { eligible, skippedBlocked, name: String(leaderboard.name ?? '') };
}

/** Parses "--max 8453:0xToken=1000,42161:0xToken=5" into a map of "chain:token" -> decimal text. */
function parseMax(text) {
  const caps = new Map();
  for (const item of String(text ?? '').split(',').filter(Boolean)) {
    const m = item.trim().match(/^(\d+):(0x[0-9a-fA-F]{40})=(\d+(?:\.\d+)?)$/);
    need(m, `--max entry "${item}" must look like 8453:0xToken=1000`);
    caps.set(`${m[1]}:${lower(m[2])}`, m[3]);
  }
  need(caps.size > 0, '--max is required: the most to send per chain and token, e.g. 8453:0xToken=1000');
  return caps;
}

/** The plan's transactions exactly as they will be submitted, and a digest that pins them. */
function submissions(plan) {
  need(Array.isArray(plan?.transactions) && plan.transactions.length > 0, 'no transactions in the file');
  const list = plan.transactions.map((tx) => ({
    to: lower(tx.contractAddress),
    chainId: tx.chainId,
    value: String(tx.value),
    data: lower(tx.data),
    batchIndex: tx.batchIndex,
  }));
  const canonical = list.map((t) => `${t.chainId}:${t.to}:${t.value}:${t.data}`).join('\n');
  return { list, digest: createHash('sha256').update(canonical).digest('hex') };
}

/** What each recipient must receive of `total`, as the API splits it. Zero shares are not sent. */
function expectedAmounts(mode, recipients, total) {
  const n = BigInt(recipients.length);
  let amounts;
  if (mode === 'weighted') {
    const weightSum = recipients.reduce((sum, r) => sum + r.weight, 0n);
    amounts = recipients.map((r) => (total * r.weight) / weightSum);
  } else {
    amounts = recipients.map(() => total / n);
  }
  // Whatever the division leaves over goes to the first recipient.
  amounts[0] += total - amounts.reduce((sum, a) => sum + a, 0n);
  return amounts;
}

// ---- check ----
async function check(args) {
  const wallet = lower(args.wallet);
  const tokens = new Set(lower(args.tokens).split(',').filter(Boolean));
  const mode = args.mode;
  const board = String(args.board ?? '');
  const count = Number(args.recipients);
  need(isAddress(wallet), '--wallet must be an address');
  need(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(board), '--board must be the leaderboard\'s UUID');
  need(['even', 'weighted', 'raffle'].includes(mode), '--mode must be even, weighted or raffle');
  need(Number.isInteger(count) && count > 0 && count <= MAX_RECIPIENTS, `--recipients must be a whole number from 1 to ${MAX_RECIPIENTS}`);
  need(tokens.size > 0 && [...tokens].every(isAddress), '--tokens must be a comma-separated list of addresses');
  // The API takes a percentage to two decimals. Anything finer is refused here, never rounded.
  need(/^\d{1,3}(\.\d{1,2})?$/.test(args.percent ?? ''), '--percent must be a number with at most two decimals');
  const percentBps = BigInt(toBaseUnits(args.percent, 2, '--percent'));
  need(percentBps > 0n && percentBps <= 10000n, '--percent must be above 0 and at most 100');
  const winners = mode === 'raffle' ? Number(args.winners) : null;
  if (mode === 'raffle') need(Number.isInteger(winners) && winners > 0, '--winners is required for a raffle');
  else need(args.winners === undefined, '--winners is only for a raffle');
  const caps = parseMax(args.max);
  need(args.file, '--file is required');

  const { empire, vault } = await loadEmpire(args.empire);
  const { eligible, skippedBlocked, name } = await loadEligible(args.empire, empire, vault, board, count);
  const eligibleSet = new Set(eligible.map((r) => r.address));

  const plan = JSON.parse(readFileSync(args.file, 'utf8'));
  const { list, digest } = submissions(plan);

  // Every transaction: this vault, no native value on the outer call, and data that is exactly its calls.
  const groups = new Map(); // "chain:token" -> [{ to, amount }] in the order paid
  const batches = new Map(); // chain -> Set(batchIndex)
  for (const [i, tx] of plan.transactions.entries()) {
    const where = `chain ${tx.chainId} batch ${tx.batchIndex}`;
    need(RPC[tx.chainId], `${where}: this script only checks Base (8453) and Arbitrum (42161)`);
    need(list[i].to === vault, `${where}: target is not the empire's vault`);
    need(list[i].value === '0', `${where}: outer value must be 0`);
    need(Array.isArray(tx.calls) && tx.calls.length > 0, `${where}: no calls`);
    const seen = batches.get(tx.chainId) ?? new Set();
    need(Number.isInteger(tx.batchIndex) && !seen.has(tx.batchIndex), `${where}: bad or repeated batchIndex`);
    batches.set(tx.chainId, seen.add(tx.batchIndex));

    const calls = tx.calls.map((c) => ({ target: lower(c.target), value: String(c.value), data: lower(c.data) }));
    for (const c of calls) {
      need(isAddress(c.target) && /^\d+$/.test(c.value) && /^0x([0-9a-f]{2})*$/.test(c.data), `${where}: malformed call`);
      let token, to, amount;
      if (c.data === '0x') {
        [token, to, amount] = [NATIVE, c.target, BigInt(c.value)];
      } else {
        need(/^0xa9059cbb0{24}[0-9a-f]{104}$/.test(c.data), `${where}: a call is not a plain ERC-20 transfer`);
        need(c.value === '0', `${where}: a token transfer carries native value`);
        [token, to, amount] = [c.target, '0x' + c.data.slice(34, 74), BigInt('0x' + c.data.slice(74))];
      }
      need(tokens.has(token), `${where}: moves ${token}, which was not selected`);
      need(amount > 0n, `${where}: zero amount`);
      const key = `${tx.chainId}:${token}`;
      const paid = groups.get(key) ?? [];
      need(!paid.some((p) => p.to === to), `${where}: pays ${to} twice in ${token}`);
      paid.push({ to, amount });
      groups.set(key, paid);
    }
    need(list[i].data === encodeExecuteBatch(calls), `${where}: data does not match calls`);
  }
  for (const [chainId, seen] of batches) {
    need([...seen].every((i) => i >= 0 && i < seen.size), `chain ${chainId}: batchIndex has gaps`);
    await assertOwnedVault(chainId, vault, wallet);
  }

  // Who is paid, and how much, against the leaderboard read above. The response's own
  // `recipients` list is never consulted.
  let raffleWinners = null;
  const payouts = [];
  for (const [key, paid] of groups) {
    const [chain, token] = key.split(':');
    const where = `chain ${chain} token ${token}`;
    const total = paid.reduce((sum, p) => sum + p.amount, 0n);
    const paidMap = new Map(paid.map((p) => [p.to, p.amount]));

    for (const { to } of paid) {
      need(eligibleSet.has(to), `${where}: pays ${to}, which is not among the top ${count} eligible wallets of the leaderboard`);
    }

    if (mode === 'raffle') {
      const wanted = Math.min(winners, eligible.length);
      need(paid.length === wanted, `${where}: pays ${paid.length} winners, not the ${wanted} agreed`);
      const set = [...paidMap.keys()].sort().join(',');
      raffleWinners ??= set;
      need(raffleWinners === set, `${where}: the winners differ from another chain or token of the same raffle`);
      // Winners are paid evenly; one of them also receives the remainder.
      const each = total / BigInt(wanted);
      const extra = total - each * BigInt(wanted);
      const withExtra = paid.filter((p) => p.amount === each + extra).length;
      const plain = paid.filter((p) => p.amount === each).length;
      need(
        extra === 0n ? plain === wanted : withExtra === 1 && plain === wanted - 1,
        `${where}: the raffle winners are not paid evenly`,
      );
    } else {
      const expected = expectedAmounts(mode, eligible, total);
      for (const [i, r] of eligible.entries()) {
        const got = paidMap.get(r.address) ?? 0n;
        need(
          got === expected[i],
          `${where}: rank ${r.rank} ${r.address} is paid ${got}, but a ${mode} split of this total gives ${expected[i]}`,
        );
      }
    }

    const [balance, decimals] = await balanceAndDecimals(Number(chain), token, vault);
    // Rounded down: never more than the agreed share of what the vault holds now.
    const shareCap = (balance * percentBps) / 10000n;
    need(total <= shareCap, `${where}: sends ${units(total, decimals)}, above ${args.percent}% of the vault balance`);
    need(caps.has(key), `${where}: no agreed maximum. Add ${key}=<amount> to --max`);
    const absoluteCap = toBaseUnits(caps.get(key), decimals, `--max for ${key}`);
    need(total <= absoluteCap, `${where}: sends ${units(total, decimals)}, above the agreed maximum ${caps.get(key)}`);

    const sorted = [...paid].sort((a, b) => (a.amount < b.amount ? 1 : -1));
    payouts.push({
      chainId: Number(chain),
      token,
      total: units(total, decimals),
      agreedMaximum: caps.get(key),
      vaultBalance: units(balance, decimals),
      wallets: paid.length,
      largest: sorted.slice(0, 5).map((p) => ({ address: p.to, amount: units(p.amount, decimals) })),
      smallest: units(sorted[sorted.length - 1].amount, decimals),
    });
  }
  for (const key of caps.keys()) need(groups.has(key), `--max names ${key}, which the plan does not pay`);

  return {
    ok: true,
    digest,
    vault,
    owner: wallet,
    leaderboard: { id: board, name, mode, eligibleWallets: eligible.length, blockedWalletsSkipped: skippedBlocked },
    transactions: list.map((t, index) => ({ index, chainId: t.chainId, batchIndex: t.batchIndex })),
    payouts,
  };
}

// ---- tx ----
function tx(args) {
  need(args.file, '--file is required');
  need(/^[0-9a-f]{64}$/.test(args.digest ?? ''), '--digest must be the digest printed by check');
  const { list, digest } = submissions(JSON.parse(readFileSync(args.file, 'utf8')));
  need(digest === args.digest, 'the file no longer matches the plan that was checked and confirmed');
  const index = Number(args.index);
  need(Number.isInteger(index) && index >= 0 && index < list.length, `--index must be from 0 to ${list.length - 1}`);
  const t = list[index];
  return {
    transaction: { to: t.to, chainId: t.chainId, value: t.value, data: t.data },
    description: `Empire Builder payout, chain ${t.chainId} batch ${t.batchIndex}`,
    waitForConfirmation: true,
  };
}

// ---- burn ----
async function burn(args) {
  const wallet = lower(args.wallet);
  const chainId = Number(args.chain);
  need(isAddress(wallet), '--wallet must be an address');
  need(RPC[chainId], '--chain must be 8453 or 42161');
  const { empire, vault } = await loadEmpire(args.empire);
  const token = [empire.base_token, empire.attached_base_token].map(lower).find(isAddress);
  need(token, 'this empire has no ERC-20 token to burn');
  await assertOwnedVault(chainId, vault, wallet);
  const [balance, decimals] = await balanceAndDecimals(chainId, token, vault);
  const amount = toBaseUnits(args.amount, decimals, '--amount');
  need(amount > 0n, 'the amount is zero');
  need(amount <= balance, `the vault holds only ${units(balance, decimals)}`);
  const inner = { target: token, value: '0', data: SEL.transfer + word(DEAD) + word(amount) };
  return {
    ok: true,
    burns: units(amount, decimals),
    token,
    vaultBalance: units(balance, decimals),
    to: DEAD,
    transaction: { to: vault, chainId, value: '0', data: encodeExecute(inner) },
  };
}

try {
  const [command, ...rest] = process.argv.slice(2);
  const run = { check, tx, burn }[command];
  need(run, 'usage: vault.mjs check|tx|burn … (see the top of this file)');
  console.log(JSON.stringify(await run(parseArgs(rest)), null, 2));
} catch (err) {
  console.error(`STOP: ${err.message}`);
  process.exit(1);
}
