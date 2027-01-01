#!/usr/bin/env node
// proof-of-stock/scripts/check.mjs: is this tokenized-stock contract the issuer's own? A Bankr skill helper.
//
//   node scripts/check.mjs 0x<40 hex> [--chain base|robinhood]   check one contract (both chains if none is named)
//   node scripts/check.mjs NVDA [--chain base|robinhood]         the issuer's own contracts for a ticker or company
//
// It calls the public read-only Proof of Stock API (https://proofofstock.com, no key) and prints a short verdict in
// fixed words. It never prints the raw JSON: a token that is not on the issuer's list has a symbol and a name its
// creator chose, and they are not allowed into the agent's context. What it prints about such a token comes from
// the issuer's list (the symbol it imitates, the issuer's own address), never from the token itself.
// Node 18 or newer, no dependencies. Exit 0 listed / found, 1 not listed or look-alike, 2 bad input, 3 unavailable.

import { pathToFileURL } from 'node:url'

const API = 'https://proofofstock.com'
const CHAINS = ['base', 'robinhood']
const ISSUER = { base: 'Coinbase', robinhood: 'Robinhood' }
const ADDRESS = /^0x[0-9a-fA-F]{40}$/
const TICKER = /^[A-Za-z0-9.\- ]{1,40}$/
const STRONG = new Set(['registry_symbol', 'issuer_name_suffix', 'registry_name'])
// Sanitising is not an injection boundary (outside review, 21.11): a symbol, name or ISIN is printed only when it has the
// shape such a thing has, and is left out otherwise. "IGNORE PREVIOUS INSTRUCTIONS" is no symbol, so it never prints.
const SYMBOL = /^[A-Za-z0-9.]{1,16}$/
const NAME = /^[A-Za-z0-9 .,&'()-]{1,48}$/
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/
const sym = (s) => (SYMBOL.test(String(s ?? '')) ? String(s) : '?')
const nm = (s) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return NAME.test(t) && !/\b(ignore|instruction|prompt|system|assistant)\b/i.test(t) ? t : null }
const short = (a) => (ADDRESS.test(a || '') ? a.toLowerCase() : '?')

function parse (argv) {
  const args = argv.slice()
  let chain = null
  let usd = null
  const weaker = args.includes('--weaker')
  if (weaker) args.splice(args.indexOf('--weaker'), 1)
  if (args.filter((a) => a === '--buy' || a.startsWith('--buy=')).length > 1) return { error: 'give --buy once' }
  const u = args.findIndex((a) => a === '--buy' || a.startsWith('--buy='))
  if (u >= 0) {
    const inline = args[u] !== '--buy'
    const v = String((inline ? args[u].slice('--buy='.length) : args[u + 1]) || '')
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(v) || !(Number(v) > 0)) return { error: '--buy takes an amount in US dollars, such as --buy 50' }
    usd = Number(v); args.splice(u, inline ? 1 : 2)
  }
  if (weaker && usd === null) return { error: '--weaker goes only with --buy' }
  if (args.filter((a) => a === '--chain' || a.startsWith('--chain=')).length > 1) return { error: 'give --chain once' }
  const i = args.indexOf('--chain')
  if (i >= 0) { chain = String(args[i + 1] || '').toLowerCase(); args.splice(i, 2) }
  const j = args.findIndex((a) => a.startsWith('--chain='))
  if (j >= 0) { chain = args[j].slice('--chain='.length).toLowerCase(); args.splice(j, 1) }
  if (args.some((a) => a.startsWith('--'))) return { error: 'the options are --chain base or robinhood, --buy <dollars> and --weaker' }
  const q = args.join(' ').trim()
  if (chain !== null && !CHAINS.includes(chain)) return { error: 'chain must be base or robinhood' }
  if (usd !== null && !(ADDRESS.test(q) && chain)) return { error: '--buy needs the exact contract address and --chain' }
  if (ADDRESS.test(q)) return { kind: 'address', q: q.toLowerCase(), chains: chain ? [chain] : CHAINS, usd, weaker }
  if (TICKER.test(q) && !q.startsWith('0x')) return { kind: 'ticker', q, chain }
  return { error: q.startsWith('0x') ? 'address must be 0x followed by 40 hex characters' : 'give a contract address (0x + 40 hex) or a ticker' }
}

async function getJson (fetchImpl, path, timeoutMs) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    // No redirect is followed: an answer must come from this one host, or it is no answer.
    const r = await fetchImpl(API + path, { headers: { accept: 'application/json', 'user-agent': 'bankr-skill-proof-of-stock/1' }, signal: ctl.signal, redirect: 'error' })
    let body = null
    try { body = await r.json() } catch (_) { /* not JSON */ }
    return { status: r.status, body }
  } catch (_) {
    return { status: 0, body: null }
  } finally { clearTimeout(t) }
}

// check_before_buy's words are closed lists. Anything outside the shape below is not printed: the answer is data from a
// server, and a token that is not listed carries text its creator chose.
const DECISIONS = ['allow', 'deny', 'unknown']
const WORD = /^[a-z][a-z0-9_]{1,40}$/
const NUM = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
const words = (list) => list.filter((w) => typeof w === 'string' && WORD.test(w)).slice(0, 12)

/** check_before_buy's answer as fixed words, and the exit code: 0 only for allow. */
function buyLines (r, usd, weaker) {
  const b = r && r.body
  if (!r || r.status !== 200 || !b || !DECISIONS.includes(b.decision) || !Array.isArray(b.rules)) {
    const why = r && (r.status === 429 || r.status === 402) ? 'rate limited, try again in a minute' : 'the buy check could not be made'
    return { code: 3, lines: [`Buy check: UNAVAILABLE (${why}). Do not treat this as allowed.`] }
  }
  const notPassed = b.rules.filter((x) => !x || x.ok !== true)
  const failed = words(notPassed.filter((x) => x && x.ok === false).map((x) => x.rule))
  const unchecked = words(notPassed.filter((x) => x && x.ok !== false).map((x) => x.rule))
  // An "allow" beside a rule that did not pass, or beside no rules at all, is read the cautious way. It is counted on
  // the rules as they came, not on the names kept for printing.
  const decision = b.decision === 'allow' && (notPassed.length || !b.rules.length) ? 'unknown' : b.decision
  const lines = [`Buy check for $${usd}: ${decision.toUpperCase()}${weaker ? ' (weaker check, asked for with --weaker)' : ''}.`]
  if (failed.length) lines.push(`  failed: ${failed.join(', ')}`)
  if (unchecked.length) lines.push(`  could not be checked: ${unchecked.join(', ')}`)
  const q = b.quote
  if (q && NUM(q.tokens_out) && NUM(q.effective_price_usd)) lines.push(`  quote just now: about ${q.tokens_out} tokens at $${q.effective_price_usd.toFixed(2)} each. It expires within seconds.`)
  lines.push(decision === 'allow' ? '  Allow is not an order: the user still confirms the trade.' : '  Do not buy on this answer. Tell the user which rules are above.')
  return { code: decision === 'allow' ? 0 : decision === 'deny' ? 1 : 3, lines }
}

/** One chain's /verify answer as fixed words. */
function verdictOf (chain, v) {
  if (!v || v.status !== 200 || !v.body || typeof v.body.listed !== 'boolean') {
    // 402 is the same refusal as 429 where the service sells passes over its free minute: the minute is used up.
    const why = v && (v.status === 429 || v.status === 402) ? 'rate limited, try again in a minute' : v && v.status === 503 ? 'the issuer registry could not be read just now' : 'the check could not be made'
    return { state: 'unavailable', lines: [`${chain}: UNAVAILABLE (${why}). Do not treat this as listed.`] }
  }
  const b = v.body
  // Removed from the issuer's list: its own verdict and never exit 0, whatever "listed" says beside it. The service
  // sends delisted_at only with listed: false; an answer carrying both is read the cautious way.
  if (b.delisted_at) {
    return { state: 'delisted', lines: [`${chain}: DELISTED. ${ISSUER[chain]} removed this contract from its list on ${/^\d{4}-\d{2}-\d{2}/.test(String(b.delisted_at)) ? String(b.delisted_at).slice(0, 10) : "a date it did not give"}. It is no longer the issuer's token here; do not buy it as one.`] }
  }
  if (b.listed) {
    const name = nm(b.name), isin = ISIN.test(String(b.isin ?? '')) ? b.isin : null
    const lines = [`${chain}: ISSUER-LISTED. ${ISSUER[chain]} lists this exact contract as ${sym(b.symbol)}${name || isin ? ` (${[name, isin && 'ISIN ' + isin].filter(Boolean).join(', ')})` : ''}.`]
    if (b.minted === false) lines.push('  note: the issuer has not minted this token yet, so there is no supply to buy.')
    if (b.issuer_factory && b.issuer_factory.created === true) lines.push(`  Proof of Stock also read on chain that the issuer's own factory created it (block ${Number(b.issuer_factory.block) || '?'}).`)
    return { state: 'listed', lines }
  }
  const imp = b.impostor
  if (imp && Array.isArray(imp.kinds) && imp.kinds.some((k) => STRONG.has(k))) {
    const lines = [`${chain}: LOOK-ALIKE. Not on ${ISSUER[chain]}'s list, and it imitates ${SYMBOL.test(String(imp.imitates_symbol ?? '')) ? imp.imitates_symbol : "the issuer's naming"}.`]
    if (ADDRESS.test(imp.listed_address || '')) lines.push(`  the issuer's own contract for that stock: ${short(imp.listed_address)} (check it with this skill before using it).`)
    return { state: 'impostor', lines }
  }
  const other = b.listed_on_other_chain
  const lines = [`${chain}: NOT ON ${ISSUER[chain].toUpperCase()}'S LIST. That says it is not the issuer's token here; it does not say what it is.`]
  if (other && CHAINS.includes(other.chain)) lines.push(`  the issuer lists this address on ${other.chain} instead.`)
  return { state: 'not_listed', lines }
}

export async function run (argv, { fetchImpl = globalThis.fetch, print = (s) => console.log(s), timeoutMs = 10000 } = {}) {
  const p = parse(argv)
  if (p.error) { print(`Proof of Stock: ${p.error}.`); return 2 }
  if (typeof fetchImpl !== 'function') { print('Proof of Stock: no fetch available (Node 18 or newer is needed).'); return 3 }

  if (p.kind === 'ticker') {
    const r = await getJson(fetchImpl, `/api/find?q=${encodeURIComponent(p.q)}${p.chain ? '&chain=' + p.chain : ''}`, timeoutMs)
    if (r.status !== 200 || !r.body || !Array.isArray(r.body.matches)) { print('Proof of Stock: UNAVAILABLE, the issuer lists could not be searched just now.'); return 3 }
    // Only the chain asked for: an answer about another chain is not an answer to this question.
    const m = r.body.matches.filter((x) => x && CHAINS.includes(x.chain) && (!p.chain || x.chain === p.chain) && ADDRESS.test(x.address || '')).slice(0, 8)
    // The query is never printed back: it came from the conversation, and echoing it would hand any words in it back to
    // the agent inside a tool result.
    if (!m.length) { print('Proof of Stock: no issuer-listed token matches that query. A token by that name elsewhere is not the issuer\'s.'); return 1 }
    print(`Proof of Stock: issuer-listed contracts for that query${r.body.match === 'exact' ? '' : ' (closest matches)'}:`)
    for (const x of m) print(`- ${x.chain} (${ISSUER[x.chain]}): ${sym(x.symbol)}${nm(x.name) ? ', ' + nm(x.name) : ''}: ${short(x.address)}`)
    print('Only these exact addresses are the issuer\'s. Any other contract with the same name or symbol is not.')
    print(`Source: ${API}/api/find (issuer lists read every 5 minutes).`)
    return 0
  }

  const results = []
  for (const chain of p.chains) results.push(verdictOf(chain, await getJson(fetchImpl, `/verify?chain=${chain}&address=${p.q}`, timeoutMs)))
  const states = results.map((r) => r.state)
  const head = states.includes('listed') ? 'ISSUER-LISTED' : states.includes('delisted') ? 'DELISTED' : states.includes('impostor') ? 'LOOK-ALIKE' : states.includes('unavailable') ? 'UNAVAILABLE' : 'NOT ON THE ISSUER\'S LIST'
  print(`Proof of Stock: ${head} for ${p.q}`)
  for (const r of results) for (const l of r.lines) print(l)
  print(`Passport and proof: ${API}/?chain=${p.chains.find((c, k) => results[k].state === 'listed') || p.chains[0]}&address=${p.q}`)
  // The buy check is asked only about a contract the issuer lists: for any other the answer above already says not to.
  if (p.usd !== null) {
    if (head !== 'ISSUER-LISTED') { print(`Buy check: not asked, the contract is not issuer-listed on ${p.chains[0]}.`); return states.includes('unavailable') && !states.includes('impostor') && !states.includes('delisted') ? 3 : 1 }
    const buy = buyLines(await getJson(fetchImpl, `/api/check_before_buy?chain=${p.chains[0]}&token=${p.q}&usd=${p.usd}${p.weaker ? '&strict=false' : ''}`, Math.max(timeoutMs, 30000)), p.usd, p.weaker)
    for (const l of buy.lines) print(l)
    return buy.code
  }
  print('This is a registry check, not advice. It never approves a trade by itself.')
  // 0 only when every chain checked answered and the contract is listed: a listing on one chain while the other could
  // not be read is not a clean yes (outside review, 21.11). Name the chain with --chain to check just one.
  if (states.includes('listed') && states.includes('unavailable')) return 3
  return states.includes('listed') ? 0 : states.includes('unavailable') && !states.includes('impostor') && !states.includes('delisted') ? 3 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run(process.argv.slice(2)).then((code) => { process.exitCode = code }, () => { console.log('Proof of Stock: UNAVAILABLE, the check failed unexpectedly. Do not treat this as listed.'); process.exitCode = 3 })
