#!/usr/bin/env node
// Read-only helper for Empire Builder vault transactions. Node 18+, no dependencies.
// It never signs, never sends a transaction and never reads a key or any environment variable.
//
//   node vault.mjs check --empire <empire_id> --wallet 0x… --tokens 0x…,0x… --percent 50 --max-recipients 100 --file prepare.json
//   node vault.mjs burn  --empire <empire_id> --wallet 0x… --chain 8453 --amount 1000
//
// `check` verifies a saved POST /api/distribute-prepare response against the request and the chain.
// `burn` builds the vault call that burns the empire's own token. Both print JSON, or "STOP: …" and exit 1.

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

async function loadEmpire(id) {
  need(/^[A-Za-z0-9_-]{1,120}$/.test(id ?? ''), '--empire must be an Empire ID');
  const res = await fetch(`${API}/api/empires/${id}`, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  need(res.ok, `empire ${id}: HTTP ${res.status}`);
  const { empire } = await res.json();
  const vault = lower(empire?.empire_address);
  need(isAddress(vault), `empire ${id} has no vault address`);
  return { empire, vault };
}

// ---- check ----
async function check(args) {
  const wallet = lower(args.wallet);
  const tokens = new Set(lower(args.tokens).split(',').filter(Boolean));
  const percent = Number(args.percent);
  const maxRecipients = Number(args['max-recipients']);
  need(isAddress(wallet), '--wallet must be an address');
  need(tokens.size > 0 && [...tokens].every(isAddress), '--tokens must be a comma-separated list of addresses');
  need(percent > 0 && percent <= 100, '--percent must be above 0 and at most 100');
  need(Number.isInteger(maxRecipients) && maxRecipients > 0, '--max-recipients must be a positive integer');
  need(args.file, '--file is required');

  const { vault } = await loadEmpire(args.empire);
  const plan = JSON.parse(readFileSync(args.file, 'utf8'));
  need(Array.isArray(plan.transactions) && plan.transactions.length > 0, 'no transactions in the file');
  need(Array.isArray(plan.recipients), 'no recipients in the file');
  const allowed = new Set(plan.recipients.map((r) => lower(r.address)));

  const totals = new Map(); // "chain:token" -> bigint
  const paid = new Map(); // "chain:token:recipient" -> bigint
  const people = new Set();
  const batches = new Map(); // chain -> Set(batchIndex)

  for (const tx of plan.transactions) {
    const where = `chain ${tx.chainId} batch ${tx.batchIndex}`;
    need(RPC[tx.chainId], `${where}: this script only checks Base (8453) and Arbitrum (42161)`);
    need(lower(tx.contractAddress) === vault, `${where}: target is not the empire's vault`);
    need(String(tx.value) === '0', `${where}: outer value must be 0`);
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
      need(allowed.has(to), `${where}: pays ${to}, which is not in the recipient list`);
      need(to !== NATIVE && to !== vault, `${where}: pays the zero address or the vault itself`);
      need(amount > 0n, `${where}: zero amount`);
      const key = `${tx.chainId}:${token}:${to}`;
      need(!paid.has(key), `${where}: pays ${to} twice in ${token}`);
      paid.set(key, amount);
      people.add(to);
      const totalKey = `${tx.chainId}:${token}`;
      totals.set(totalKey, (totals.get(totalKey) ?? 0n) + amount);
    }
    need(lower(tx.data) === encodeExecuteBatch(calls), `${where}: data does not match calls`);
  }
  need(people.size <= maxRecipients, `pays ${people.size} wallets, more than ${maxRecipients}`);
  for (const [chainId, seen] of batches) {
    need([...seen].every((i) => i >= 0 && i < seen.size), `chain ${chainId}: batchIndex has gaps`);
    await assertOwnedVault(chainId, vault, wallet);
  }

  const payouts = [];
  for (const [key, total] of totals) {
    const [chain, token] = key.split(':');
    const [balance, decimals] = await balanceAndDecimals(Number(chain), token, vault);
    const cap = (balance * BigInt(Math.round(percent * 100))) / 10000n;
    need(total <= cap, `chain ${chain}: sends ${units(total, decimals)} of ${token}, above ${percent}% of the vault balance`);
    const amounts = [...paid].filter(([k]) => k.startsWith(`${key}:`)).map(([k, a]) => [k.split(':')[2], a]);
    amounts.sort((a, b) => (a[1] < b[1] ? 1 : -1));
    payouts.push({
      chainId: Number(chain),
      token,
      total: units(total, decimals),
      vaultBalance: units(balance, decimals),
      wallets: amounts.length,
      largest: amounts.slice(0, 5).map(([address, a]) => ({ address, amount: units(a, decimals) })),
      smallest: units(amounts[amounts.length - 1][1], decimals),
    });
  }
  return { ok: true, vault, owner: wallet, transactions: plan.transactions.length, wallets: people.size, payouts };
}

// ---- burn ----
async function burn(args) {
  const wallet = lower(args.wallet);
  const chainId = Number(args.chain);
  need(isAddress(wallet), '--wallet must be an address');
  need(RPC[chainId], '--chain must be 8453 or 42161');
  need(/^\d+(\.\d+)?$/.test(args.amount ?? ''), '--amount must be a positive decimal number of whole tokens');
  const { empire, vault } = await loadEmpire(args.empire);
  const token = [empire.base_token, empire.attached_base_token].map(lower).find(isAddress);
  need(token, 'this empire has no ERC-20 token to burn');
  await assertOwnedVault(chainId, vault, wallet);
  const [balance, decimals] = await balanceAndDecimals(chainId, token, vault);
  const [whole, frac = ''] = args.amount.split('.');
  need(frac.length <= decimals, `the token has ${decimals} decimals`);
  const amount = BigInt(whole + frac.padEnd(decimals, '0'));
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
  const run = { check, burn }[command];
  need(run, 'usage: vault.mjs check|burn --empire <id> --wallet 0x… …');
  console.log(JSON.stringify(await run(parseArgs(rest)), null, 2));
} catch (err) {
  console.error(`STOP: ${err.message}`);
  process.exit(1);
}
