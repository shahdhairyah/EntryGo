// EntryGo transactional registration mailer.
// Zoho CPaaS / ZeptoMail API credentials are stored only in Supabase Edge Function secrets.
const env=(key:string)=>Deno.env.get(key)||"";
const origin=(env("ENTRYGO_EMAIL_ORIGIN")||"https://entrygo.live").replace(/\/$/,"");
function isAllowedRequestOrigin(value:string|null){
  if(!value)return true;
  try{
    const requestUrl=new URL(value);
    if(requestUrl.protocol!=="https:")return false;
    const hostname=requestUrl.hostname.toLowerCase();
    const configuredHost=new URL(origin).hostname.toLowerCase();
    return requestUrl.origin===new URL(origin).origin
      || hostname==="entrygo.live"
      || hostname.endsWith(".entrygo.live")
      || hostname===configuredHost;
  }catch{return false;}
}
const dbUrl=env("SUPABASE_URL").replace(/\/$/,"");
const dbKey=env("SUPABASE_SERVICE_ROLE_KEY");
const rawZohoKey=env("ZOHO_CPAAS_API_KEY").trim().replace(/^["']|["']$/g,"");
const zohoKey=rawZohoKey.replace(/^Zoho-enczapikey\s+/i,"").trim();
const fromAddress=env("ENTRYGO_EMAIL_FROM");
const fromName=env("ENTRYGO_EMAIL_NAME")||"EntryGo";
const mailUrl="https://cpaas.zoho.in/v1.1/email";
function providerValueText(value:unknown):string{
  if(typeof value==="string")return value;
  if(typeof value==="number"||typeof value==="boolean")return String(value);
  if(Array.isArray(value))return value.map(providerValueText).filter(Boolean).join("; ");
  if(value&&typeof value==="object"){
    const record=value as Record<string,unknown>;
    for(const key of ["message","description","error_description","details","reason","error","code"]){
      const nested=record[key];
      if(nested!==undefined&&nested!==null){
        const rendered=providerValueText(nested);
        if(rendered)return rendered;
      }
    }
    try{return JSON.stringify(value);}catch{return "Provider returned an unreadable error object.";}
  }
  return "";
}
function zohoRejection(result:any,status:number):SafeError{
  const providerCode=providerValueText(result?.code||result?.error_code||result?.error?.code||result?.data?.[0]?.code||"");
  const providerMessage=providerValueText(result?.message||result?.error?.message||result?.error||result?.data?.[0]?.message||result?.data?.[0]?.error||result?.details||"Request rejected").replace(/[\\r\\n]+/g," ").slice(0,320);
  const detail=(providerCode?providerCode+": ":"")+providerMessage;
  return new SafeError("Zoho CPaaS rejected the email (HTTP "+status+"): "+detail,502);
}
const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
class SafeError extends Error{constructor(message:string,public status=400){super(message);}}
const validEmail=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const rupees=(paise:unknown)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(paise||0)/100);
async function rpc(name:string,args:Record<string,unknown>,bearer=dbKey){
  const res=await fetch(dbUrl+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:dbKey,Authorization:"Bearer "+bearer,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});
  let data:unknown=null;try{data=await res.json();}catch{}
  if(!res.ok)throw new SafeError("Registration notification could not be prepared.",502);
  return data as any;
}
function randomToken(){
  return Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");
}
async function sha256(value:string){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
function shell(title:string,content:string){
  return '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"></head><body style="margin:0;padding:28px 12px;background:#070b14;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;color:#dce8f4"><div style="max-width:600px;margin:0 auto;background:#0c1422;border:1px solid #203047;border-radius:18px;overflow:hidden"><div style="height:4px;background:#18c7b2;background-image:linear-gradient(90deg,#18c7b2 0%,#4b9eff 52%,#8b7cff 100%)"></div><div style="padding:27px 30px 22px;background:#0e1929;background-image:linear-gradient(135deg,#0e1929 0%,#101f31 70%,#102a33 100%)"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td valign="middle"><span style="display:inline-block;width:31px;height:31px;line-height:31px;text-align:center;border-radius:9px;background:#123d42;border:1px solid #1b6d70;color:#75f0dc;font-size:11px;font-weight:800;vertical-align:middle">EG</span><span style="margin-left:9px;vertical-align:middle;color:#f2f7fc;font-size:13px;font-weight:800;letter-spacing:1.7px">ENTRYGO</span></td><td align="right" valign="middle" style="font-size:9px;letter-spacing:1.35px;color:#7e96ae;font-weight:700">EVENT ACCESS <span style="color:#36cbb9">/</span> SYSTEM</td></tr></table><div style="margin-top:27px;font-size:26px;line-height:1.23;font-weight:750;letter-spacing:-.6px;color:#f3f7fb">'+esc(title)+'</div><div style="margin-top:9px;font-size:13px;line-height:1.65;color:#9badc1">Your event update, delivered securely by EntryGo.</div></div><div style="padding:7px 30px 29px;line-height:1.7;font-size:14px;color:#d3dfeb">'+content+'</div><div style="padding:19px 24px;background:#080f1b;border-top:1px solid #1d2b3e;text-align:center"><p style="margin:0 0 7px;font-size:11px;line-height:1.7;color:#8396aa">Digital Pass System powered by <a href="https://entrygo.live/" style="color:#63e4d2;font-weight:700;text-decoration:none">entrygo.live</a></p><p style="margin:0;font-size:11px;line-height:1.7;color:#8396aa">Event Technology managed by <a href="https://shahdhairyah.in/" style="color:#63e4d2;font-weight:700;text-decoration:none">shahdhairyah.in</a></p></div></div><div style="max-width:600px;margin:12px auto 0;text-align:center;font-size:10px;line-height:1.6;color:#56677d">This is an automated notification from EntryGo.</div></body></html>';
}
function actionButton(label:string,url:string){
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 6px"><tr><td align="center" bgcolor="#13a998" style="border-radius:9px;background:#13a998"><a href="'+esc(url)+'" style="display:inline-block;background:#13a998;border:1px solid #35d2be;color:#041b1a;text-decoration:none;padding:13px 20px;border-radius:9px;font-size:13px;font-weight:800;letter-spacing:.15px">'+esc(label)+'</a></td></tr></table>';
}

function manualPassMessage(c:any){
  const validPass=typeof c?.pass_token==="string"&&/^[A-Za-z0-9_-]{32,128}$/.test(c.pass_token);
  if(!validPass)throw new SafeError("The generated pass is not ready yet.",409);
  const name=esc(c.attendee_name),event=esc(c.event_name),tier=esc(c.pass_tier||"General");
  const venue=c.event_venue?esc(c.event_venue):"Venue to be announced";
  const formatEventTime=(value:unknown)=>{
    if(typeof value!=="string"&&typeof value!=="number")return "To be announced";
    const parsed=new Date(value);
    if(!Number.isFinite(parsed.getTime()))return "To be announced";
    return new Intl.DateTimeFormat("en-IN",{weekday:"short",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:true,timeZone:"Asia/Kolkata"}).format(parsed)+" IST";
  };
  const start=formatEventTime(c.event_starts_at),end=formatEventTime(c.event_ends_at);
  const passUrl=origin+"/p/#"+encodeURIComponent(c.pass_token);
  const details='<div style="margin:21px 0 17px;border:1px solid #26384d;border-radius:13px;overflow:hidden;background:#101c2b"><div style="padding:16px 18px;background:#142337;border-bottom:1px solid #26384d"><div style="font-size:10px;letter-spacing:1.5px;font-weight:800;color:#63e4d2;margin-bottom:7px">YOUR EVENT / DETAILS</div><div style="font-size:18px;line-height:1.4;font-weight:750;color:#f1f6fb">'+event+'</div></div><div style="padding:16px 18px 15px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td width="50%" valign="top" style="padding:0 10px 14px 0"><div style="font-size:9px;letter-spacing:1.2px;color:#8195ab;font-weight:800">STARTS</div><div style="font-size:12px;line-height:1.6;color:#e0eaf4;font-weight:700;margin-top:5px">'+esc(start)+'</div></td><td width="50%" valign="top" style="padding:0 0 14px 10px"><div style="font-size:9px;letter-spacing:1.2px;color:#8195ab;font-weight:800">ENDS</div><div style="font-size:12px;line-height:1.6;color:#e0eaf4;font-weight:700;margin-top:5px">'+esc(end)+'</div></td></tr><tr><td colspan="2" style="padding:12px 0 0;border-top:1px solid #26384d"><div style="font-size:9px;letter-spacing:1.2px;color:#8195ab;font-weight:800">VENUE</div><div style="font-size:12px;color:#e0eaf4;font-weight:700;margin-top:5px">'+venue+'</div></td></tr></table><div style="margin-top:14px;padding-top:12px;border-top:1px solid #26384d"><span style="font-size:11px;color:#91a4b9">PASS TYPE</span><span style="margin-left:8px;font-size:11px;font-weight:800;color:#63e4d2">'+tier+'</span></div></div></div>';
  const cta=actionButton("View your digital pass & QR",passUrl);
  const textSchedule="Starts: "+start+"; Ends: "+end+"; Venue: "+(c.event_venue||"Venue to be announced")+".";
  return {
    subject:"Your digital pass is ready | "+String(c.event_name||"EntryGo event"),
    html:shell("Your entry pass is ready",'<p style="margin:0 0 8px;font-size:15px">Hello <b>'+name+'</b>,</p><p style="margin:0 0 18px;color:#a5b6c8">Your organiser has issued your digital entry pass. Your event schedule and pass details are below.</p>'+details+'<div style="margin:0 0 6px;padding:15px 17px;border-radius:12px;background:#102d32;border:1px solid #20565a"><div style="font-size:12px;font-weight:800;color:#78ebd8;letter-spacing:.2px">READY FOR EVENT DAY?</div><div style="font-size:13px;line-height:1.65;color:#b7d4d4;margin-top:4px">Open your secure digital pass and present its QR code at the entrance.</div></div>'+cta+'<p style="margin:17px 0 0;color:#879bb0;font-size:12px">Keep this email private. Your QR pass is unique to you and should not be shared.</p>'),
    text:"Hello "+String(c.attendee_name||"Attendee")+", your "+String(c.pass_tier||"General")+" EntryGo pass for "+String(c.event_name||"the event")+" is ready. "+textSchedule+" Open your digital pass: "+passUrl
  };
}

function eventScheduleHtml(c:any){
  const formatEventTime=(value:unknown)=>{
    if(typeof value!=="string"&&typeof value!=="number")return "To be announced";
    const parsed=new Date(value);
    if(!Number.isFinite(parsed.getTime()))return "To be announced";
    return new Intl.DateTimeFormat("en-IN",{weekday:"short",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:true,timeZone:"Asia/Kolkata"}).format(parsed)+" IST";
  };
  const start=esc(formatEventTime(c.event_starts_at));
  const end=esc(formatEventTime(c.event_ends_at));
  return '<div style="margin:16px 0 19px;padding:15px 17px;border:1px solid #26384d;border-radius:11px;background:#101c2b"><div style="font-size:9px;letter-spacing:1.4px;font-weight:800;color:#63e4d2;margin-bottom:10px">EVENT SCHEDULE / IST</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td width="50%" valign="top" style="padding:9px 10px 4px 0;border-top:1px solid #26384d"><div style="font-size:9px;color:#8195ab;font-weight:800;letter-spacing:1px">STARTS</div><div style="font-size:12px;line-height:1.6;color:#e0eaf4;font-weight:700;margin-top:5px">'+start+'</div></td><td width="50%" valign="top" style="padding:9px 0 4px 10px;border-top:1px solid #26384d"><div style="font-size:9px;color:#8195ab;font-weight:800;letter-spacing:1px">ENDS</div><div style="font-size:12px;line-height:1.6;color:#e0eaf4;font-weight:700;margin-top:5px">'+end+'</div></td></tr></table></div>';
}
function eventScheduleText(c:any){
  const formatEventTime=(value:unknown)=>{
    if(typeof value!=="string"&&typeof value!=="number")return "To be announced";
    const parsed=new Date(value);
    if(!Number.isFinite(parsed.getTime()))return "To be announced";
    return new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(parsed)+" IST";
  };
  return "Event starts: "+formatEventTime(c.event_starts_at)+". Event ends: "+formatEventTime(c.event_ends_at)+". ";
}

function messageFor(type:string,c:any,statusUrl:string){
  const name=esc(c.attendee_name),event=esc(c.event_name),venue=c.event_venue?'<p><b>Venue:</b> '+esc(c.event_venue)+'</p>':"";
  const details='<div style="margin:18px 0;padding:15px 17px;border:1px solid #26384d;border-radius:11px;background:#101c2b"><div style="font-size:9px;letter-spacing:1.4px;font-weight:800;color:#63e4d2;margin-bottom:10px">REGISTRATION / DETAILS</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="padding:6px 0;font-size:12px;color:#8195ab">Event</td><td align="right" style="padding:6px 0;font-size:12px;color:#e0eaf4;font-weight:700">'+event+'</td></tr>'+(venue?'<tr><td style="padding:6px 0;font-size:12px;color:#8195ab">Venue</td><td align="right" style="padding:6px 0;font-size:12px;color:#e0eaf4;font-weight:700">'+esc(c.event_venue)+'</td></tr>':'')+'<tr><td style="padding:6px 0;font-size:12px;color:#8195ab">Registration ID</td><td align="right" style="padding:6px 0;font-size:12px;color:#e0eaf4;font-weight:700">'+esc(c.registration_id)+'</td></tr></table></div>';
  const schedule=eventScheduleHtml(c),scheduleText=eventScheduleText(c);
  const statusAction=actionButton("View registration status",statusUrl);
  const validPass=typeof c.pass_token==="string"&&/^[A-Za-z0-9_-]{32,128}$/.test(c.pass_token);
  const passUrl=validPass?origin+"/p/#"+encodeURIComponent(c.pass_token):"";
  if(type==="submitted"){
    const state=c.status==="approved"?(Number(c.fee_paise)>0?"Your registration has been approved. Complete payment from the status page to unlock your pass.":"Your registration has been automatically approved. Your pass is available from the status page."):c.status==="rejected"?"Your registration was not accepted.": "Your registration has been received and is waiting for admin approval.";
    return {subject:"Registration submitted — "+c.event_name,html:shell("Registration submitted successfully",'<p>Hello '+name+',</p><p>We have received your registration for <b>'+event+'</b>.</p><p>'+state+'</p>'+details+schedule+statusAction+'<p style="color:#91a4b9;font-size:13px">Keep this private link to track your registration. Anyone with the link may be able to view its status and pass.</p>'),text:"Hello "+c.attendee_name+", your registration for "+c.event_name+" has been submitted. "+state+" "+scheduleText+"Status: "+statusUrl};
  }
  if(type==="approved_free"){
    if(!validPass)throw new SafeError("The approved free pass is not ready yet.",409);
    return {subject:"You're approved — your EntryGo pass is ready",html:shell("Registration approved",'<p>Hello '+name+',</p><p>Good news! Your registration for <b>'+event+'</b> has been approved.</p><p>Your free digital entry pass is ready. Present it at the event entrance.</p>'+details+schedule+actionButton("Open your digital pass",passUrl)+statusAction),text:"Hello "+c.attendee_name+", your registration for "+c.event_name+" is approved. Your pass: "+passUrl+" "+scheduleText+"Status: "+statusUrl};
  }
  if(type==="approved_paid"){
    return {subject:"Registration approved — payment required for "+c.event_name,html:shell("Your registration is approved",'<p>Hello '+name+',</p><p>Your registration for <b>'+event+'</b> has been approved by the organiser.</p><div style="margin:20px 0;padding:16px 17px;background:#302617;border:1px solid #66502a;border-radius:11px"><p style="margin:0 0 6px;color:#f4d58c"><b>PAYMENT REQUIRED</b></p><p style="margin:0;color:#f5e7c5">Amount due: <b>'+rupees(c.fee_paise)+'</b></p><p style="margin:8px 0 0;color:#d5c6a4">Complete payment securely from your registration status page. Your entry pass will be issued only after payment is verified.</p></div>'+details+schedule+actionButton("Continue to payment",statusUrl)+'<p style="color:#91a4b9;font-size:13px">The status page contains the secure Cashfree checkout and payment status controls. Do not pay again if your payment is already processing; refresh the status page first.</p>'),text:"Hello "+c.attendee_name+", your registration for "+c.event_name+" has been approved. "+scheduleText+"Amount due: "+rupees(c.fee_paise)+". Complete payment from this secure status page: "+statusUrl+". Your pass is issued after payment verification."};
  }
  if(type==="rejected"){
    return {subject:"Registration update — "+c.event_name,html:shell("Registration update",'<p>Hello '+name+',</p><p>Thank you for applying to <b>'+event+'</b>.</p><p>After review, the organiser has not approved this registration. No entry pass has been issued.</p>'+details+schedule+statusAction+'<p>Please contact the event organiser if you need further information.</p>'),text:"Hello "+c.attendee_name+", your registration for "+c.event_name+" was not approved. "+scheduleText+"Status: "+statusUrl};
  }
  if(type==="pass_ready"){
    if(!validPass)throw new SafeError("The paid entry pass is not ready yet.",409);
    return {subject:"Payment confirmed — your EntryGo pass is ready",html:shell("Payment confirmed. You're all set.",'<p>Hello '+name+',</p><p>Your payment for <b>'+event+'</b> has been successfully verified.</p><p>Your digital entry pass is now ready. Present it at the event entrance.</p>'+details+schedule+actionButton("Open your digital pass",passUrl)+statusAction),text:"Hello "+c.attendee_name+", payment for "+c.event_name+" is verified. "+scheduleText+"Your EntryGo pass: "+passUrl+" Status: "+statusUrl};
  }
  throw new SafeError("Unknown email notification.");
}
async function sendOne(type:string,c:any){
  if(!validEmail(c?.recipient_email))return {sent:false,reason:"no_email"};
  const claimed=await rpc("gp_email_claim",{p_registration:c.registration_id,p_type:type});
  if(claimed!==true)return {sent:false,reason:"already_claimed"};
  try{
    const token=randomToken(),hash=await sha256(token);
    await rpc("gp_email_issue_status_link",{p_registration:c.registration_id,p_token_hash:hash});
    const statusUrl=origin+"/register/#status/"+token;
    const message=messageFor(type,c,statusUrl);
    const res=await fetch(mailUrl,{method:"POST",headers:{"Authorization":"Zoho-enczapikey "+zohoKey,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({from:{address:fromAddress,name:fromName},to:[{email_address:{address:c.recipient_email,name:String(c.attendee_name||"Attendee").slice(0,100)}}],subject:message.subject,htmlbody:message.html,textbody:message.text}),signal:AbortSignal.timeout(20000)});
    let result:any=null;try{result=await res.json();}catch{}
    if(!res.ok){
      throw zohoRejection(result,res.status);
    }
    const messageId=String(result?.data?.[0]?.message_id||result?.message_id||result?.request_id||"");
    await rpc("gp_email_finish",{p_registration:c.registration_id,p_type:type,p_success:true,p_provider_message_id:messageId||null,p_error:null});
    return {sent:true};
  }catch(e){
    const safe=e instanceof SafeError?e.message:"Email delivery failed.";
    try{await rpc("gp_email_finish",{p_registration:c.registration_id,p_type:type,p_success:false,p_provider_message_id:null,p_error:safe});}catch{}
    throw e;
  }
}
async function sendManualPass(c:any,bearer:string){
  if(!validEmail(c?.recipient_email))return {sent:false,reason:"no_email"};
  const claimed=await rpc("gp_email_manual_pass_claim",{p_event:c.event_id,p_pass:c.pass_id},bearer);
  if(claimed!==true)return {sent:false,reason:"already_sent_or_in_progress"};
  try{
    const message=manualPassMessage(c);
    const res=await fetch(mailUrl,{method:"POST",headers:{"Authorization":"Zoho-enczapikey "+zohoKey,"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({from:{address:fromAddress,name:fromName},to:[{email_address:{address:c.recipient_email,name:String(c.attendee_name||"Attendee").slice(0,100)}}],subject:message.subject,htmlbody:message.html,textbody:message.text}),signal:AbortSignal.timeout(20000)});
    let result:any=null;try{result=await res.json();}catch{}
    if(!res.ok){
      throw zohoRejection(result,res.status);
    }
    const messageId=String(result?.data?.[0]?.message_id||result?.message_id||result?.request_id||"");
    await rpc("gp_email_manual_pass_finish",{p_event:c.event_id,p_pass:c.pass_id,p_success:true,p_provider_message_id:messageId||null,p_error:null},bearer);
    return {sent:true};
  }catch(e){
    const safe=e instanceof SafeError?e.message:"Email delivery failed.";
    try{await rpc("gp_email_manual_pass_finish",{p_event:c.event_id,p_pass:c.pass_id,p_success:false,p_provider_message_id:null,p_error:safe},bearer);}catch{}
    throw e;
  }
}
async function sendApprovalIfNeeded(c:any){
  if(c.status!=="approved")return null;
  if(Number(c.fee_paise)>0&&c.payment_status==="pending")return await sendOne("approved_paid",c);
  if(Number(c.fee_paise)===0&&c.payment_status==="free"&&c.pass_token)return await sendOne("approved_free",c);
  return null;
}
async function getUser(token:string){
  const res=await fetch(dbUrl+"/auth/v1/user",{headers:{apikey:dbKey,Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
  if(!res.ok)return null;
  try{return await res.json();}catch{return null;}
}
Deno.serve(async req=>{
  try{
    const requestOrigin=req.headers.get("origin");
    if(req.method==="OPTIONS"){
      // This endpoint uses bearer tokens and one-time receipt tokens, not browser cookies.
      // Wildcard CORS is safe here and avoids rejecting the site's apex/www origin during preflight.
      return new Response(null,{status:204,headers});
    }
    if(req.method!=="POST")return reply({error:"Method not allowed."},405);
    if(!dbUrl||!dbKey||!zohoKey||!validEmail(fromAddress))return reply({error:"Email service is not configured. Add the Zoho CPaaS API key and sender details to Supabase Edge Function secrets."},503);
    const raw=await req.text();if(raw.length>16000)return reply({error:"Request too large."},413);
    const input=JSON.parse(raw);
    if(input.action==="submitted"){
      if(typeof input.receipt!=="string"||!/^[0-9a-f]{48}$/.test(input.receipt))return reply({error:"Invalid registration receipt."},400);
      const c=await rpc("gp_email_public_context",{p_receipt:input.receipt});
      if(!c?.registration_id)return reply({error:"Registration not found."},404);
      if(!validEmail(c.recipient_email))return reply({sent:false,reason:"no_email"});
      const submitted=await sendOne("submitted",c);
      const approval=await sendApprovalIfNeeded(c);
      return reply({submitted:submitted.sent,approval:approval?.sent||false});
    }
    if(input.action==="manual_pass"){
      if(!isAllowedRequestOrigin(requestOrigin))return reply({error:"Origin not allowed."},403);
      const auth=req.headers.get("authorization")||"";
      const token=auth.replace(/^Bearer\s+/i,"");
      if(!token||token===auth)return reply({error:"Sign in required."},401);
      const user=await getUser(token);if(!user?.id)return reply({error:"Sign in required."},401);
      const isUuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
      if(!isUuid(input.event_id)||!isUuid(input.pass_id))return reply({error:"Invalid event or pass reference."},400);
      const c=await rpc("gp_email_manual_pass_context",{p_event:input.event_id,p_pass:input.pass_id},token);
      if(!c?.pass_id)return reply({error:"Pass not found for this event."},404);
      if(!validEmail(c.recipient_email))return reply({sent:false,reason:"no_email"});
      const sent=await sendManualPass(c,token);
      return reply({sent:sent.sent,reason:sent.reason||null});
    }
    if(input.action==="review"){
      if(!isAllowedRequestOrigin(requestOrigin))return reply({error:"Origin not allowed."},403);
      const auth=req.headers.get("authorization")||"";
      const token=auth.replace(/^Bearer\s+/i,"");
      if(!token||token===auth)return reply({error:"Sign in required."},401);
      const user=await getUser(token);if(!user?.id)return reply({error:"Sign in required."},401);
      if(typeof input.event_id!=="string"||typeof input.registration_id!=="string"||!["approved","rejected"].includes(input.decision))return reply({error:"Invalid review notification."},400);
      const c=await rpc("gp_email_admin_context",{p_event:input.event_id,p_registration:input.registration_id,p_decision:input.decision},token);
      if(!validEmail(c?.recipient_email))return reply({sent:false,reason:"no_email"});
      const type=input.decision==="rejected"?"rejected":Number(c.fee_paise)>0?"approved_paid":"approved_free";
      const sent=await sendOne(type,c);
      return reply({sent:sent.sent});
    }
    if(input.action==="payment"){
      const auth=req.headers.get("authorization")||"";
      if(!dbKey||auth!=="Bearer "+dbKey)return reply({error:"Not authorised."},401);
      if(typeof input.registration_id!=="string")return reply({error:"Invalid payment notification."},400);
      const c=await rpc("gp_email_payment_context",{p_registration:input.registration_id});
      if(!c?.registration_id)return reply({error:"Verified paid pass not found."},404);
      if(!validEmail(c.recipient_email))return reply({sent:false,reason:"no_email"});
      const sent=await sendOne("pass_ready",c);
      return reply({sent:sent.sent});
    }
    return reply({error:"Unknown notification action."},400);
  }catch(e){
    if(e instanceof SafeError)return reply({error:e.message},e.status);
    return reply({error:"Email notification could not be sent. Check the registration status page and email service configuration."},502);
  }
});
