// Customer-side SATROUTE adapter. No embedded signing key or automatic purchase.
import { randomBytes } from 'node:crypto';
const cfg = Object.freeze({"origin":"https://satroute.globalbtc.workers.dev","network":"eip155:8453","asset":"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913","recipient":"0xe103509c233c7304d4f67cf92fa1c37754a7368c","amount":"1000"});
function requireThat(ok,msg){if(!ok)throw Error(msg)}
function orderUrl(category,id){requireThat(["all","ai","developer"].includes(category),"Unknown category");requireThat(typeof id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(id),"Invalid order ID");return cfg.origin+"/v1/compare/usdc?category="+category+"&request_id="+id}
function offerMatches(a){return !!a&&a.scheme==="exact"&&a.network===cfg.network&&a.amount===cfg.amount&&String(a.asset).toLowerCase()===cfg.asset&&String(a.payTo).toLowerCase()===cfg.recipient&&a.maxTimeoutSeconds===120&&a.extra?.name==="USD Coin"&&a.extra?.version==="2"&&Object.keys(a.extra).every(k=>["name","version"].includes(k))}
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==="object")return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x}
function validateOffer(header,body,url){requireThat(JSON.stringify(canonical(header))===JSON.stringify(canonical(body)),"Payment header/body mismatch");requireThat(header?.x402Version===2&&header.resource?.url===url&&header.resource?.mimeType==="application/json"&&Array.isArray(header.accepts)&&header.accepts.length===1&&offerMatches(header.accepts[0])&&!header.extensions,"Unexpected payment terms");return header.accepts[0]}
function decode(s){requireThat(typeof s==="string"&&s.length<65536,"Missing or oversized payment header");return JSON.parse(Buffer.from(s,"base64").toString("utf8"))}
export async function signal(category="ai",{fetcher=fetch}={}) {
  orderUrl(category,"validation");
  const r=await fetcher(cfg.origin+"/v1/signal?category="+category,{redirect:"error",signal:AbortSignal.timeout(15000)});
  requireThat(r.ok,"Free signal unavailable: "+r.status);
  return r.json();
}
// Caller must supply durable, atomic customer-owned budget/order storage and an approved x402 v2 payload creator.
// reserve must enforce customer budget, rate and unique ID across processes before signing.
// record must persist order transitions before returning. Never clear ambiguous orders automatically.
export async function purchase({category="ai",orderId,authorizeAndReserve,createPaymentPayload,record,fetcher=fetch}){
  requireThat(typeof authorizeAndReserve==="function"&&typeof createPaymentPayload==="function"&&typeof record==="function","Customer authorization, signer and persistent storage are required");
  const url=orderUrl(category,orderId);
  const key=randomBytes(32).toString("hex");
  const headers={"Payment-Network":cfg.network,"Idempotency-Key":key};
  const request=(extra={})=>fetcher(url,{method:"GET",headers:{...headers,...extra},redirect:"error",signal:AbortSignal.timeout(25000)});
  const first=await request();
  requireThat(first.status===402,"Expected unsigned payment offer; stop without payment");
  const offer=decode(first.headers.get("PAYMENT-REQUIRED"));
  const terms=validateOffer(offer,await first.json(),url);
  const reserved=await authorizeAndReserve({orderId,url,idempotencyKey:key,priceAtomic:cfg.amount,network:cfg.network,asset:cfg.asset,recipient:cfg.recipient});
  requireThat(reserved===true,"Customer declined or budget exhausted");
  const payload=await createPaymentPayload(offer);
  const a=payload?.payload?.authorization;
  requireThat(payload?.x402Version===2&&offerMatches(payload.accepted)&&JSON.stringify(canonical(payload.accepted))===JSON.stringify(canonical(terms))&&payload.resource?.url===url&&!payload.extensions,"Unexpected signed terms");
  requireThat(a&&String(a.to).toLowerCase()===cfg.recipient&&a.value===cfg.amount&&/^0x[0-9a-f]{40}$/i.test(a.from)&&a.from.toLowerCase()!==cfg.recipient&&/^0x[0-9a-f]{64}$/i.test(a.nonce)&&/^0x[0-9a-f]+$/i.test(payload.payload.signature),"Unexpected payment authorization");
  const now=BigInt(Math.floor(Date.now()/1000));
  requireThat(/^\d+$/.test(a.validBefore)&&/^\d+$/.test(a.validAfter)&&BigInt(a.validAfter)<=now&&BigInt(a.validBefore)>now&&BigInt(a.validBefore)<=now+120n,"Invalid authorization window");
  const paymentHeader=Buffer.from(JSON.stringify(payload)).toString("base64");
  await record({orderId,state:"signed_not_retried",url,idempotencyKey:key,paymentHeader});
  // Only one paid request. No automatic retry on timeout, pending, rejection or ambiguous delivery.
  const response=await request({"PAYMENT-SIGNATURE":paymentHeader});
  const raw=await response.text();
  const receipt=response.headers.get("PAYMENT-RESPONSE");
  await record({orderId,state:"response_received_unverified",status:response.status,raw,receipt});
  return {orderId,status:response.status,raw,receipt,settlementVerified:false};
}
export {orderUrl,validateOffer};
