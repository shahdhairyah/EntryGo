// Cashfree server-side adapter. No credentials are stored in this repository.
const env=(key:string)=>Deno.env.get(key)||"";
const origin=env("ENTRYGO_PAYMENT_ORIGIN")||"https://entrygo.live";
const mode=env("CASHFREE_MODE");
const appId=env("CASHFREE_APP_ID"), secret=env("CASHFREE_SECRET_KEY");
const dbUrl=env("SUPABASE_URL").replace(/\/$/,""), dbKey=env("SUPABASE_SERVICE_ROLE_KEY");
const base=mode==="production"?"https://api.cashfree.com/pg":"https://sandbox.cashfree.com/pg";
const enabled=env("ENTRYGO_PAYMENTS_ENABLED")==="true";
const configured=Boolean(appId&&secret&&dbUrl&&dbKey&&(mode==="production"||(mode==="sandbox"&&env("ENTRYGO_ALLOW_SANDBOX")==="true"&&origin!=="https://entrygo.live")));
const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
class SafeError extends Error{constructor(message:string,public status=400){super(message);}}
async function json(res:Response){try{return await res.json();}catch{throw new SafeError("Payment service returned an invalid response.",502);}}
async function rpc(name:string,args:Record<string,unknown>){
  const res=await fetch(dbUrl+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:dbKey,Authorization:"Bearer "+dbKey,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw new SafeError("Registration payment could not be updated. Contact the organiser.",502);
  return await json(res);
}
async function gateway(path:string,method="GET",body?:unknown,key?:string){
  const h:Record<string,string>={"x-client-id":appId,"x-client-secret":secret,"x-api-version":"2025-01-01","Content-Type":"application/json","Accept":"application/json"};
  if(key)h["x-idempotency-key"]=key;
  const res=await fetch(base+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(res.status===404&&method==="GET")return null;
  if(!res.ok)throw new SafeError("Cashfree request could not be completed. Check payment status before retrying.",502);
  return await json(res);
}
async function notifyPaid(id:string){
  try{
    await fetch(dbUrl+"/functions/v1/entrygo-email",{
      method:"POST",
      headers:{apikey:dbKey,Authorization:"Bearer "+dbKey,"Content-Type":"application/json"},
      body:JSON.stringify({action:"payment",registration_id:id}),
      signal:AbortSignal.timeout(45000)
    });
  }catch{
    // Payment stays verified. A later status check retries the idempotent pass email.
  }
}
const orderId=(id:string)=>"eg_"+id.replaceAll("-","");
function registrationId(order:unknown){
  if(typeof order!=="string"||!/^eg_[0-9a-f]{32}$/.test(order))return null;
  const x=order.slice(3);return [x.slice(0,8),x.slice(8,12),x.slice(12,16),x.slice(16,20),x.slice(20)].join("-");
}
function paise(value:unknown){const v=Number(value);return Number.isFinite(v)&&v>=0&&Math.abs(v*100-Math.round(v*100))<0.000001?Math.round(v*100):-1;}
async function verify(order:string,expected?:number,known?:any){
  const id=registrationId(order);if(!id)throw new SafeError("Invalid order reference.");
  const data=known??await gateway("/orders/"+order);
  if(!data)return {paid:false};
  if(data.order_id!==order||data.order_currency!=="INR"||(expected!==undefined&&paise(data.order_amount)!==expected))throw new SafeError("Payment order does not match this registration.",409);
  if(data.order_status!=="PAID")return {paid:false};
  const amount=paise(data.order_amount);if(amount<=0)throw new SafeError("Invalid verified amount.",409);
  const payments=await gateway("/orders/"+order+"/payments");
  if(!Array.isArray(payments))throw new SafeError("Payment confirmation is not available yet.",502);
  const matches=payments.filter(p=>p.payment_status==="SUCCESS"&&p.payment_currency==="INR"&&paise(p.payment_amount)===amount&&p.order_id===order);
  if(matches.length!==1)throw new SafeError("Payment requires reconciliation. Contact the organiser.",409);
  const ref=matches[0].cf_payment_id;
  if((typeof ref!=="string"&&!(typeof ref==="number"&&Number.isSafeInteger(ref)))||!/^\d{1,40}$/.test(String(ref)))throw new SafeError("Invalid gateway payment reference.",502);
  await rpc("gp_payment_complete",{p_registration:id,p_fee_paise:amount,p_payment_id:String(ref)});
  // Email is best-effort and must never change the verified payment result.
  await notifyPaid(id);
  return {paid:true};
}
async function signed(req:Request,raw:string){
  const ts=req.headers.get("x-webhook-timestamp"),sig=req.headers.get("x-webhook-signature");
  if(!ts||!sig)return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(ts+raw)));
  const calculated=btoa(String.fromCharCode(...bytes));
  if(calculated.length!==sig.length)return false;
  let mismatch=0;for(let i=0;i<sig.length;i++)mismatch|=calculated.charCodeAt(i)^sig.charCodeAt(i);
  return mismatch===0;
}
Deno.serve(async req=>{
  try{
    const isWebhook=req.headers.has("x-webhook-signature")||req.headers.has("x-webhook-timestamp");
    if(!isWebhook&&req.headers.get("origin")!==origin)return reply({error:"Origin not allowed."},403);
    if(req.method==="OPTIONS"&&!isWebhook)return new Response(null,{status:204,headers});
    if(req.method!=="POST")return reply({error:"Method not allowed."},405);
    if(!configured)return reply({error:"Online payment is not configured yet. Your pass remains locked. Contact the organiser."},503);
    const raw=await req.text();if(raw.length>100000)return reply({error:"Request too large."},413);
    if(isWebhook){
      if(!await signed(req,raw))return reply({error:"Invalid webhook signature."},401);
      const payload=JSON.parse(raw);
      if(payload.data?.payment?.payment_status!=="SUCCESS")return reply({received:true});
      const id=payload.data?.order?.order_id;if(!registrationId(id))return reply({received:true});
      const result=await verify(id);
      if(!result.paid)return reply({error:"Payment not confirmed by gateway yet."},503);
      return reply({received:true});
    }
    const input=JSON.parse(raw);
    if(!["checkout","verify"].includes(input.action)||typeof input.receipt!=="string"||!/^[0-9a-f]{48}$/.test(input.receipt))return reply({error:"Invalid payment request."},400);
    const context=await rpc("gp_payment_context",{p_receipt:input.receipt});
    if(!context||!Number.isInteger(context.fee_paise)||context.fee_paise<=0)return reply({error:"No approved paid application found."},404);
    if(context.payment_status==="paid"){await notifyPaid(context.id);return reply({paid:true});}
    const order=orderId(context.id);
    let data=await gateway("/orders/"+order);
    if(data){
      const result=await verify(order,context.fee_paise,data);if(result.paid)return reply(result);
    }
    if(input.action==="verify")return reply({paid:false});
    if(!enabled||!context.can_checkout)return reply({error:"New payments are not open. Contact the organiser."},409);
    if(typeof input.phone!=="string"||!/^[6-9]\d{9}$/.test(input.phone))return reply({error:"Enter a valid Indian mobile number."},400);
    if(!data){
      try{data=await gateway("/orders","POST",{order_id:order,order_amount:context.fee_paise/100,order_currency:"INR",customer_details:{customer_id:order,customer_phone:input.phone},order_meta:{notify_url:dbUrl+"/functions/v1/entrygo-payment",return_url:origin+"/register/"}},context.id);}
      catch(e){data=await gateway("/orders/"+order);if(!data)throw e;}
    }
    if(data.order_id!==order||data.order_currency!=="INR"||paise(data.order_amount)!==context.fee_paise)throw new SafeError("Payment order mismatch.",409);
    if(data.order_status==="PAID")return reply(await verify(order,context.fee_paise,data));
    if(data.order_status!=="ACTIVE"||typeof data.payment_session_id!=="string"||!data.payment_session_id)throw new SafeError("This payment order is no longer active. Contact the organiser for reconciliation; do not pay twice.",409);
    return reply({paid:false,payment_session_id:data.payment_session_id,mode});
  }catch(e){
    if(e instanceof SafeError)return reply({error:e.message},e.status);
    // Never log receipts, phone numbers, gateway credentials, or raw request bodies.
    return reply({error:"Payment service could not complete the request. Check status before retrying."},502);
  }
});
