// Pin a coin's metadata (name, ticker, logo, description, links) to IPFS through necrolock.fun and print its
// ipfs:// link, which launch.ts takes as METADATA_URI. Sends no transaction.
//   NAME="Grave Digger" SYMBOL=DIG IMAGE=https://…/dig.png [DESCRIPTION="…"] [WEBSITE=https://…] [X=https://x.com/…] [TELEGRAM=https://t.me/…] \
//     node … scripts/metadata.ts
// IMAGE must be an https:// or ipfs:// link to a square PNG, JPG, WEBP or GIF.
import { fail, NET } from "./common.ts";

const name = process.env.NAME?.trim();
const symbol = process.env.SYMBOL?.trim().replace(/^\$/, "");
if (!name || !symbol) fail("MISSING_PARAM", "Set NAME and SYMBOL.");
const image = process.env.IMAGE?.trim();
if (image && !/^(https:\/\/|ipfs:\/\/)/.test(image)) fail("BAD_IMAGE", `Got "${image.slice(0, 60)}".`);

const res = await fetch("https://necrolock.fun/api/metadata", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    name,
    symbol,
    description: process.env.DESCRIPTION,
    image,
    external_url: process.env.WEBSITE,
    tweet_url: process.env.X,
    telegram: process.env.TELEGRAM,
    // Optional: CHAIN and ACCOUNT add the fields Bankr's own launches carry (launch provider, chain, deployer).
    chain: process.env.CHAIN ? NET : undefined,
    deployer: process.env.ACCOUNT?.trim(),
  }),
  signal: AbortSignal.timeout(45_000),
}).catch((e: Error) => fail("NECROLOCK_API_UNAVAILABLE", e.message));
const json = (await res.json().catch(() => ({}))) as { uri?: string; error?: string };
// 400: the logo link itself (doesn't open, a web page, too big…). An https:// logo is copied to IPFS.
if (!res.ok || !json.uri) fail(res.status === 400 ? "BAD_IMAGE" : "METADATA_FAILED", json.error ?? `HTTP ${res.status}`);
console.log("METADATA_URI =", json.uri);
