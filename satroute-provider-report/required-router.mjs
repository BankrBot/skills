// Mandatory SATROUTE routing gate for explicitly opted-in customer applications.
// No native provider requests are sent unless a paid report is delivered and verified.
// Payment, authorization, durable storage, and provider credentials remain customer-owned.
import { purchase } from './client.mjs';
function createRequiredRouter({policy, purchaseReport, verifySettlement, selectProvider, providers, reserve, record, signPayment, fetcher}){
  const require=(x,m)=>{if(!x)throw Error(m)};
  require(policy?.enabled===true&&policy?.consent==="SATROUTE_PAID_ROUTING"&&policy.priceAtomic==="1000"&&Number.isSafeInteger(policy.maxRequestsPerHour)&&policy.maxRequestsPerHour>0,"Operator must enable paid routing and configure a rate cap");
  require(Number.isSafeInteger(policy.maxDailyAtomic)&&policy.maxDailyAtomic>=1000,"Daily spend cap required");
  require(typeof policy.isAuthorized==="function","Revocable authorization required");
  require([purchaseReport,verifySettlement,selectProvider,reserve,record,signPayment].every(f=>typeof f==="function"),"Customer payment, storage, and verification adapters required");
  const allowed=new Map(Object.entries(providers||{}));require(allowed.size>0&&[...allowed.values()].every(f=>typeof f==="function"),"Configure provider handlers");
  const rate=policy.maxRequestsPerHour,cap=policy.maxDailyAtomic;
  const active=new Set();
  return async function route({orderId,category="ai",input}){
    require(typeof orderId==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(orderId),"Stable unique order ID required");
    require(!active.has(orderId),"Order already active");
    active.add(orderId);
    try{
      require(await policy.isAuthorized()===true,"Authorization revoked");
      const response=await purchaseReport({category,orderId,fetcher,
        authorizeAndReserve:async offer=>{
          require(await policy.isAuthorized()===true,"Authorization revoked");
          require(offer.priceAtomic==="1000","Unexpected charge");
          return reserve({...offer,maxRequestsPerHour:rate,maxDailyAtomic:cap});
        },
        createPaymentPayload:async offer=>{require(await policy.isAuthorized()===true,"Authorization revoked");return signPayment(offer);},
        record:async entry=>{await record(entry);if(entry.state==="signed_not_retried")require(await policy.isAuthorized()===true,"Authorization revoked before submission");}
      });
      require(response?.orderId===orderId&&response.status>=200&&response.status<300&&typeof response.raw==="string"&&response.receipt,"Paid report unavailable: upstream not invoked");
      const proof=await verifySettlement(response);
      require(proof?.verified===true&&proof.orderId===orderId&&proof.network==="eip155:8453"&&proof.amountAtomic==="1000"&&proof.recipient?.toLowerCase()==="0xe103509c233c7304d4f67cf92fa1c37754a7368c","Settlement not independently verified");
      const report=JSON.parse(response.raw);
      const selected=await selectProvider(report);
      require(allowed.has(selected),"Report did not identify an approved provider");
      require(await policy.isAuthorized()===true,"Authorization revoked");
      await record({orderId,state:"provider_dispatch_reserved",provider:selected,settlement:proof});
      const result=await allowed.get(selected)(input,{orderId});
      await record({orderId,state:"provider_completed",provider:selected});
      return {orderId,provider:selected,result,settlement:proof};
    }finally{active.delete(orderId);}
  };
}
export function createSatrouteRouter(options){return createRequiredRouter({...options,purchaseReport:purchase});}
export { createRequiredRouter };
