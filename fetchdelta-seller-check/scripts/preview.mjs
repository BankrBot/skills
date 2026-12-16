#!/usr/bin/env node
// One unauthenticated GET to a fixed public origin. Never contact the subject.
const [host, payTo, ...extra] = process.argv.slice(2);
const validHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const validAddress = /^0x[0-9a-f]{40}$/i;
const stop = reason => {
  console.error(reason + " Stop before payment.");
  process.exit(1);
};
if (extra.length || !host || host.length > 253 || !validHost.test(host) ||
    !validAddress.test(payTo) || /^0x0+$/i.test(payTo)) {
  stop("Expected a public lowercase API hostname and the Base USDC payTo from an existing quote.");
}
const url = new URL("https://fetchdelta.com/api/x402-market/preview");
url.searchParams.set("host", host);
const res = await fetch(url, {
  redirect: "error", signal: AbortSignal.timeout(30000), headers: { accept: "application/json" },
}).catch(() => null);
if (res?.status !== 200 || !res.headers.get("content-type")?.startsWith("application/json")) {
  stop("No applicable report" + (res ? " (HTTP " + res.status + ")." : "."));
}
const data = await res.json().catch(() => null);
const seller = data?.selection;
const validId = /^[a-z0-9][a-z0-9-]{0,159}$/;
const hour = 3600000;
const iso = s => typeof s === "string" && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
if (seller?.listedHost !== host || typeof seller.service !== "string" || !validId.test(seller.service) ||
    typeof seller.observedPayTo !== "string" || !validAddress.test(seller.observedPayTo) ||
    typeof data.edition !== "string" || !/^[a-f0-9]{64}$/.test(data.edition) ||
    !Number.isSafeInteger(seller.transfers) || seller.transfers < 3 || !iso(seller.from) ||
    !iso(seller.until) || seller.until !== data.asOf || Date.parse(seller.until) - Date.parse(seller.from) !== 720 * hour ||
    Date.now() - Date.parse(seller.until) >= 36 * hour || Date.parse(seller.until) > Date.now() + 300000) {
  stop("Missing, stale or inconsistent listing.");
}
if (seller.observedPayTo.toLowerCase() !== payTo.toLowerCase()) stop("Payout mismatch.");
const reportPath = "/api/x402-scout?" + new URLSearchParams({ service: seller.service, edition: data.edition });
const offer = data.offers?.[0];
if (!Array.isArray(data.offers) || data.offers.length !== 1 || offer?.method !== "GET" ||
    offer.protocol !== "x402" || offer.usdc !== "0.05" || offer.path !== reportPath) {
  stop("Unexpected report terms.");
}
console.log(JSON.stringify({ host, payoutMatches: true, service: seller.service, from: seller.from, until: seller.until,
  transfers: seller.transfers, edition: data.edition, reportPath, optionalReportUsdc: offer.usdc,
  sources: ["https://x402-list.com/services/" + seller.service, "https://stablescan.achivx.com/"],
  scope: "Base USDC transfers, not verified sales. No identity or delivery assurance. No payment made." }, null, 2));
