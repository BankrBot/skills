// Find Necrolock coins by name, ticker or address, with pair and market data. Read-only.
//   node … scripts/find.ts DEAD
//   node … scripts/find.ts 0x5fD61CB2F642cf5673f95599427daA7b914cdEaD
// Tickers are not unique: anyone can launch "$DEAD". Always confirm the full address with the user before trading.
import { args, coinPage, NETWORK, PAD, readClient } from "./common.ts";

const q = args[0]?.trim();
const client = readClient();
const page = await client.index.launches({ launchpad: PAD, visibility: "all", attribution: "all", limit: 50, ...(q ? { q } : {}) } as never);
if (page.launches.length === 0) {
  console.log(q ? `No Necrolock coin on ${NETWORK.name} matches "${q}". (Coins on the other network: run with${NETWORK.chain.id === 56 ? "out" : ""} CHAIN=bnb.)` : "No coins yet.");
  process.exit(0);
}

// Prices from GeckoTerminal through necrolock.fun's cached proxy (Bankr leaves hidden SDK launches unpriced).
const ids = page.launches.slice(0, 30).map((l) => l.poolId).join(",");
const market = new Map<string, { price: string | null; mcap: string | null; vol: string | null }>();
try {
  const res = await fetch(`https://necrolock.fun/api/gt/pools/multi/${ids}${NETWORK.chain.id === 56 ? "?net=bsc" : ""}`, { signal: AbortSignal.timeout(15_000) });
  const json = (await res.json()) as { data?: { attributes: { address: string; base_token_price_usd: string | null; fdv_usd: string | null; volume_usd?: { h24?: string } } }[] };
  for (const p of json.data ?? []) market.set(p.attributes.address.toLowerCase(), { price: p.attributes.base_token_price_usd, mcap: p.attributes.fdv_usd, vol: p.attributes.volume_usd?.h24 ?? null });
} catch {
  // market data is optional
}

for (const l of page.launches) {
  const m = market.get(l.poolId.toLowerCase());
  console.log(
    [
      `$${l.symbol}`.padEnd(10),
      (l.name ?? "").slice(0, 28).padEnd(28),
      l.tokenAddress,
      `pair ${l.quoteAddress?.toLowerCase() === NETWORK.wrapped.toLowerCase() ? NETWORK.native : l.quoteAddress}`,
      m?.mcap ? `mcap $${Number(m.mcap).toFixed(0)}` : "mcap –",
      m?.vol ? `vol24h $${Number(m.vol).toFixed(2)}` : "",
      coinPage(l.tokenAddress),
    ].join("  "),
  );
}
const tickers = page.launches.map((l) => l.symbol?.toUpperCase());
if (new Set(tickers).size < tickers.length) console.log("\nWARNING: several coins share a ticker. Ask the user which address they mean.");
