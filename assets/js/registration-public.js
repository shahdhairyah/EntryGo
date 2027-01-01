// Public registration is independent of organiser login and demo state.
const root=document.getElementById("rgPublic");
const emailFunctionUrl=()=>cfg.supabaseUrl.replace(/\/$/,"")+"/functions/v1/entrygo-email";
async function requestEmail(body){try{const r=await fetch(emailFunctionUrl(),{method:"POST",headers:{apikey:cfg.supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(45000)});return r.ok;}catch{return false;}}
const cfg=window.ENTRYGO||window.GATEPASS||{};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const receiptPattern=/^[0-9a-f]{48}$/;
let version=0,timer=null;
export function receiptSecret(){return Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");}
async function rpc(name,args){
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||/YOUR_|PLACEHOLDER/.test(cfg.supabaseUrl+cfg.supabaseAnonKey))throw new Error("Registration is not configured.");
  let res;try{res=await fetch(cfg.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:cfg.supabaseAnonKey,Authorization:"Bearer "+cfg.supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify(args),cache:"no-store",referrerPolicy:"no-referrer"});}catch{throw new Error("Connection interrupted. Check your connection and retry.");}
  let data;try{data=await res.json();}catch{throw new Error("The registration service is unavailable.");}
  if(!res.ok)throw new Error(data?.message||"Request failed.");
  return data;
}

const money=paise=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(paise||0)/100);
async function paymentRequest(action,receipt,phone){
  let res;try{res=await fetch(cfg.supabaseUrl.replace(/\/$/,"")+"/functions/v1/entrygo-payment",{method:"POST",headers:{apikey:cfg.supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify({action,receipt,phone}),cache:"no-store",referrerPolicy:"no-referrer"});}catch{throw Error("Payment service is unavailable. No payment has been confirmed.");}
  let data;try{data=await res.json();}catch{throw Error("Payment service is unavailable. Contact the organiser.");}
  if(!res.ok||data.error)throw Error(data.error||"Payment service is unavailable. Contact the organiser.");
  return data;
}
let sdkPromise;
function loadCashfree(){
  if(typeof window.Cashfree==="function")return Promise.resolve();
  if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://sdk.cashfree.com/js/v3/cashfree.js";script.referrerPolicy="no-referrer";script.onload=()=>typeof window.Cashfree==="function"?resolve():reject(Error("Cashfree checkout unavailable."));script.onerror=()=>reject(Error("Could not load Cashfree checkout."));document.head.append(script);}).catch(e=>{sdkPromise=null;throw e;});
  return sdkPromise;
}
const $=id=>document.getElementById(id);
function isVisitorPassType(passType){return /\bvisitors?\b/i.test(String(passType?.name||""));}
const paths={
  arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  ticket:'<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4Z"/><path d="M15 7v2m0 2v2m0 2v2"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
function icon(name){return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.info)+'</svg>';}
function mount(html,title,busy=false){root.innerHTML=html;root.setAttribute("aria-busy",String(busy));document.title=title+" · EntryGo";}
function message(title,body,kind="info",busy=false){mount('<section class="rp-message rp-enter"><div class="rp-message-icon" '+(busy?'role="status" aria-label="Loading"':'aria-hidden="true"')+'>'+(busy?'<div class="rp-loader"></div>':icon(kind))+'</div><p class="rp-kicker">ENTRYGO / REGISTRATION</p><h1>'+esc(title)+'</h1>'+body+'</section>',title,busy);}
function when(s){const d=new Date(s);return s&&Number.isFinite(+d)?d.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}):"To be announced";}
function steps(stage){
  const labels=stage==="payment"?["Your details","Organiser review","Payment","Digital pass"]:["Your details","Organiser review","Digital pass"];
  const n=stage==="payment"?3:stage==="approved"?3:stage==="rejected"||stage==="pending"?2:1;
  return '<ol class="rp-steps" aria-label="Registration journey">'+labels.map((label,i)=>{const num=i+1,done=num<n||stage==="approved",failed=stage==="rejected"&&num===2;return '<li class="'+(failed?"is-rejected":done?"is-done":num===n?"is-current":"")+'" '+(num===n?'aria-current="step"':'')+'><span class="rp-step-number">'+(failed?icon("close"):done?icon("check"):String(num).padStart(2,"0"))+'</span><span>'+label+'</span></li>';}).join("")+'</ol>';
}
function eventPanel(ev){
  return '<aside class="rp-event rp-enter"><div class="rp-event-top"><span class="rp-tag"><i></i> APPLICATIONS OPEN</span><span class="rp-event-index">01 / EVENT</span></div><div class="rp-art" aria-hidden="true"><div class="rp-orbit rp-orbit-one"></div><div class="rp-orbit rp-orbit-two"></div><div class="rp-orbit rp-orbit-three"></div><div class="rp-art-ticket"><span>ENTRYGO / ACCESS</span>'+icon("ticket")+'<div class="rp-art-lines"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><small>YOUR NEXT EXPERIENCE</small></div><span class="rp-art-cross">+</span></div><div class="rp-event-copy"><p class="rp-kicker">'+esc(ev.club||"EVENT REGISTRATION")+'</p><h1>'+esc(ev.name)+'</h1><p>One application. One step closer to your next experience.</p></div><dl class="rp-meta"><div>'+icon("calendar")+'<div><dt>Date &amp; time <span>(your local time)</span></dt><dd>'+esc(when(ev.starts_at))+(ev.ends_at?'<small>Until '+esc(when(ev.ends_at))+'</small>':"")+'</dd></div></div><div>'+icon("pin")+'<div><dt>Venue</dt><dd>'+esc(ev.venue||"To be announced")+'</dd></div></div></dl><div class="rp-event-bottom">'+icon("shield")+'<span>Approval required before a digital pass is issued.</span></div></aside>';
}
export function renderField(f){
  const label=esc(f.label),key=esc(f.key),req=f.required?" required":"",id="field_"+key;
  const hint=f.type==="phone"&&f.unique?"Include the international country code (e.g. +91).":f.unique?"This value must be unique for this event.":"";
  const desc=hint?' aria-describedby="'+id+'_hint"':"";
  let input;
  if(f.type==="select")input='<select id="'+id+'" name="'+key+'"'+req+desc+'><option value="">Choose an option</option>'+f.options.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("")+'</select>';
  else if(f.type==="textarea")input='<textarea id="'+id+'" name="'+key+'" maxlength="1000" rows="4" placeholder="Enter your response"'+req+desc+'></textarea>';
  else{const type=f.type==="email"?"email":f.type==="phone"?"tel":"text",mode=f.type==="number"?' inputmode="decimal"':"",auto=f.type==="email"?' autocomplete="email"':f.type==="phone"?' autocomplete="tel"':"",placeholder=f.type==="email"?"name@example.com":f.type==="phone"&&f.unique?"+91 98765 43210":f.type==="phone"?"Phone number":f.type==="number"?"Enter a number":"Enter your response";input='<input id="'+id+'" name="'+key+'" type="'+type+'" maxlength="160" placeholder="'+placeholder+'"'+mode+auto+req+desc+'>';}
  return '<div class="rp-field '+(f.type==="textarea"?"rp-wide":"")+'"><label for="'+id+'"><span>'+label+(f.required?' <span class="rp-required" aria-hidden="true">*</span>':"")+'</span><small>'+(f.unique?"Unique":f.required?"":"Optional")+'</small></label>'+input+(hint?'<small class="rp-field-hint" id="'+id+'_hint">'+esc(hint)+'</small>':"")+'</div>';
}
function updateProgress(form){
  const required=Array.from(form.querySelectorAll("input[required],select[required],textarea[required]"));
  const complete=required.filter(el=>el.validity.valid&&(el.type==="checkbox"?el.checked:el.value.trim()!=="")).length;
  const progress=$("rpProgress"),label=$("rpProgressText");
  if(progress){progress.max=required.length||1;progress.value=complete;}
  if(label)label.textContent=complete+" of "+required.length+" required items complete";
}
async function statusView(token,v){
  mount('<div class="rp-status-layout rp-enter"><section class="rp-status-main"><p class="rp-kicker">ENTRYGO / APPLICATION TRACKER</p><h1>Track your application.</h1><p class="rp-lead">Your registration journey, all in one place.</p><div id="rgStatus" class="rp-status-result" role="status" aria-live="polite"><div class="rp-loader"></div><p>Checking your application…</p></div><div id="rpJourney">'+steps("pending")+'</div><div class="rp-status-sync"><span id="rpSync">Checking status…</span><button id="rgCheck" class="rp-secondary" type="button">'+icon("refresh")+' Refresh</button></div></section><aside class="rp-receipt"><div class="rp-message-icon">'+icon("lock")+'</div><p class="rp-kicker">YOUR PRIVATE RECEIPT</p><h2>Keep this link.</h2><p>Save your personal status link to return later. It is the key to your approved digital pass.</p><label for="rgReceipt">Private status link</label><input id="rgReceipt" readonly value="'+esc(location.href)+'" spellcheck="false" autocomplete="off"><button id="rgCopyReceipt" class="rp-primary" type="button">'+icon("copy")+' <span>Copy status link</span></button><p id="rpCopyNote" class="rp-note" role="status"></p><div class="rp-privacy">'+icon("shield")+'<p>Do not share this link publicly. Anyone with the link can retrieve your approved pass. Your registered email receives status updates and pass notifications. Keep this private link as a backup.</p></div></aside></div>',"Application status");
  const status=$("rgStatus"),check=$("rgCheck"),sync=$("rpSync"),journey=$("rpJourney");let busy=false,last=null,paymentBusy=false;
  $("rgCopyReceipt").onclick=async()=>{try{await navigator.clipboard.writeText(location.href);if(v===version)$("rpCopyNote").textContent="Status link copied. Save it somewhere private.";}catch{if(v===version){$("rgReceipt").select();$("rpCopyNote").textContent="Copy the selected link manually.";}}};
  const refresh=async()=>{
    if(v!==version||busy||document.hidden)return;busy=true;check.disabled=true;sync.textContent="Checking for updates…";
    try{
      const r=await rpc("gp_reg_status",{p_receipt:token});if(v!==version)return;
      const valid=r&&["pending","approved","rejected"].includes(r.status);
      if(!valid){const key="missing";if(last!==key){status.innerHTML='<div class="rp-state rp-state-missing">'+icon("info")+'<h2>Application not found</h2><p>Check the private link. If you just submitted, try refreshing.</p></div>';journey.innerHTML="";last=key;}sync.textContent="No application found";return;}
      const pass=r.status==="approved"&&typeof r.pass_token==="string"&&/^[A-Za-z0-9_-]{32,128}$/.test(r.pass_token);
      const awaiting=r.status==="approved"&&r.payment_status==="pending"&&Number(r.fee_paise)>0;
      const key=JSON.stringify([r.status,r.event_name,pass?r.pass_token:null,r.payment_status,r.fee_paise]);
      if(key!==last){
        const s=r.status==="approved"?"Application approved":r.status==="rejected"?"Application rejected":"Pending review";
        const copy=r.status==="approved"?(pass?"You're on the list. Your digital entry pass is ready.":awaiting?"Complete your registration payment to unlock your digital pass.":"Approved, but your pass is unavailable. Contact the organiser."):r.status==="rejected"?"The organiser has rejected this application. No entry pass has been issued.":"Your details have been received. The organiser will review your application before issuing a pass.";
        status.innerHTML='<div class="rp-state rp-state-'+r.status+' rp-state-enter"><div class="rp-state-icon">'+icon(r.status==="approved"?"check":r.status==="rejected"?"close":"clock")+'</div><p class="rp-state-label">'+s+'</p><h2>'+esc(r.event_name)+'</h2><p>'+copy+'</p>'+(pass?'<a class="rp-primary" href="../p/#'+encodeURIComponent(r.pass_token)+'">'+icon("ticket")+' Open digital pass '+icon("arrow")+'</a>':"")+(awaiting?'<div class="rp-field" style="margin-top:1rem"><strong>Amount due: '+esc(money(r.fee_paise))+'</strong><label for="rpPaymentPhone">Mobile number for secure checkout</label><input id="rpPaymentPhone" type="tel" inputmode="tel" autocomplete="tel" maxlength="15" placeholder="10-digit Indian mobile number"><button type="button" id="rpPay" class="rp-primary">Pay securely with Cashfree</button><button type="button" id="rpVerify" class="rp-secondary">Check payment status</button><p class="rp-note" id="rpPayNote" role="status">Payments require gateway activation. If you already paid, check status rather than paying again.</p></div>':"")+'</div>';
        journey.innerHTML=steps(awaiting?"payment":r.status);last=key;
        if(awaiting){
          const pay=$("rpPay"),verify=$("rpVerify"),note=$("rpPayNote"),phone=$("rpPaymentPhone");
          const run=async(action)=>{if(paymentBusy||v!==version)return;const mobile=phone.value.replace(/[\s()+-]/g,"").replace(/^91(?=\d{10}$)/,"");if(action==="checkout"&&!/^[6-9]\d{9}$/.test(mobile)){note.textContent="Enter a valid 10-digit Indian mobile number.";phone.focus();return;}paymentBusy=true;pay.disabled=verify.disabled=true;note.textContent=action==="checkout"?"Preparing secure checkout…":"Verifying payment…";
            try{const data=await paymentRequest(action,token,mobile);if(v!==version)return;if(data.paid){note.textContent="Payment verified. Updating your registration…";await refresh();return;}if(action==="checkout"){if(!data.payment_session_id||!["sandbox","production"].includes(data.mode))throw Error("Checkout is unavailable.");await loadCashfree();if(v!==version)return;await window.Cashfree({mode:data.mode}).checkout({paymentSessionId:data.payment_session_id,redirectTarget:"_modal"});if(v!==version)return;const result=await paymentRequest("verify",token);note.textContent=result.paid?"Payment verified. Updating your registration…":"Payment not confirmed yet. Check again before retrying.";await refresh();}else note.textContent="Payment is not confirmed yet. If money was debited, contact the organiser before retrying.";}
            catch(e){if(v===version)note.textContent=e?.message||"Payment unavailable. No pass has been issued.";}finally{paymentBusy=false;if(v===version){pay.disabled=verify.disabled=false;}}
          };
          pay.onclick=()=>run("checkout");verify.onclick=()=>run("verify");
        }
      }
      sync.textContent="Updated "+new Date().toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",second:"2-digit"})+" · auto-refreshes every 5s";
    }catch(e){if(v===version){sync.textContent="Connection interrupted · retrying";if(last===null){status.innerHTML='<div class="rp-state rp-state-missing">'+icon("info")+'<h2>Unable to check status</h2><p>'+esc(e?.message||"Please try again.")+'</p></div>';journey.innerHTML="";}else{sync.textContent="Showing last confirmed status · reconnecting";}}}
    finally{busy=false;if(v===version)check.disabled=false;}
  };
  check.onclick=refresh;await refresh();if(v===version)timer=setInterval(refresh,5000);
}
async function formView(id,v){
  message("Getting things ready.",'<p>Loading event registration…</p>',"info",true);
  let data;try{data=await rpc("gp_reg_form",{p_event:id});}catch(e){if(v===version){message("Registration unavailable",'<p role="alert">'+esc(e.message)+'</p><button id="rgRetry" class="rp-primary">'+icon("refresh")+' Try again</button>');$("rgRetry")?.addEventListener("click",route);}return;}
  if(v!==version)return;
  if(!data){message("Registration is closed.",'<p>This event is not accepting public applications. Contact the organiser for information.</p><a class="rp-secondary" href="../">Back to EntryGo '+icon("arrow")+'</a>',"lock");return;}
  const ev=data.event,fields=data.fields||[];
  const approvalMode=data.approval_mode==="automatic"?"automatic":"manual";
  const automaticApproval=approvalMode==="automatic";
  const passTypes=Array.isArray(data.pass_types)?data.pass_types.filter(isVisitorPassType):[];
  if(!passTypes.length){message("Visitor pass unavailable",'<p>No active Visitor pass is currently available for this event. Other pass categories are not offered through public registration. Contact the event organiser for assistance.</p>',"lock");return;}
  mount('<div class="rp-layout">'+eventPanel(ev)+'<section class="rp-form-card rp-enter"><div class="rp-form-head"><p class="rp-kicker">STEP 01 / YOUR DETAILS</p><h2>Make it official<span class="rp-accent">.</span></h2><p>Complete your details to apply for this event.</p><p><strong>Registration fee: '+esc(ev.fee_paise>0?money(ev.fee_paise)+(automaticApproval?" · payment required to unlock your pass":" · payable after approval"):"Free")+'</strong></p></div>'+steps("form")+'<div class="rp-progress"><div><span>Application progress</span><span id="rpProgressText">0 required items complete</span></div><progress id="rpProgress" value="0" max="1" aria-label="Required items completed"></progress></div><form id="rgForm"><div class="rp-section-title"><h3>Attendee information</h3><span><span class="rp-required">*</span> Required fields</span></div><div class="rp-fields"><div class="rp-field rp-wide"><label for="rpName">Full name <span class="rp-required" aria-hidden="true">*</span></label><input id="rpName" name="name" autocomplete="name" placeholder="Enter your full name" maxlength="120" required></div>'+fields.map(renderField).join("")+'</div>'+(passTypes.length?'<div class="rp-field rp-wide"><label for="rpPassType">Visitor pass <span class="rp-required">*</span></label><select id="rpPassType" name="pass_type_id" required>'+passTypes.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+(t.description?' · '+esc(t.description):'')+'</option>').join("")+'</select><p class="rp-note">' +(automaticApproval?"Your application is approved automatically after submission, subject to event and pass capacity.":"Your access category is confirmed by the organiser after approval.") + '</p></div>':'')+'<div class="rp-consent-box"><label class="rp-consent"><input type="checkbox" required><span>I agree to share these details with the event organiser for registration and admission.</span></label><p class="rp-note">Your responses are stored in the event organiser’s Supabase database. Avoid entering passwords, payment details or unnecessary sensitive information.</p></div><div id="rgFormError" class="rp-error" role="alert" hidden></div><p id="rgRecovery" class="rp-note" hidden></p><button class="rp-primary rp-submit" type="submit" id="rgSubmit"><span>Submit application</span>'+icon("arrow")+'</button><p class="rp-submit-note">'+icon("lock")+(automaticApproval?" Your application is approved automatically. Free registrations receive a digital pass immediately; paid registrations receive a pass after verified payment.":" Your application will be reviewed by the organiser. Free registrations receive a pass after approval; paid registrations require verified payment.")+'</p></form></section></div>',ev.name+" — Register");
  const form=$("rgForm"),submit=$("rgSubmit"),error=$("rgFormError"),recovery=$("rgRecovery");
  let secret=null,busy=false;
  const progress=()=>updateProgress(form);
  form.addEventListener("input",progress);form.addEventListener("change",progress);progress();
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;error.hidden=true;recovery.hidden=true;busy=true;submit.disabled=true;submit.innerHTML='<span class="rp-button-spinner"></span><span>Submitting application…</span>';form.setAttribute("aria-busy","true");
    try{
      if(!secret)secret=receiptSecret();
      const values=new FormData(form),answers=Object.fromEntries(fields.map(f=>[f.key,String(values.get(f.key)||"").trim()]));
      const chosen=String(values.get("pass_type_id")||"");if(!chosen)throw new Error("No pass types are available for this event.");
       const r=await rpc("gp_reg_submit_typed",{p_event:id,p_revision:data.revision,p_name:String(values.get("name")||"").trim(),p_answers:answers,p_receipt:secret,p_pass_type:chosen});
      if(r&&["pending","approved","rejected"].includes(r.status))await requestEmail({action:"submitted",receipt:secret});
      if(!r||!["pending","approved","rejected"].includes(r.status))throw new Error("Submission not confirmed. Retry using the same form.");
      if(v!==version)return;history.replaceState(null,"","#status/"+secret);route();root.focus({preventScroll:true});window.scrollTo(0,0);
    }catch(e){if(v===version){error.textContent=e?.message||"Could not submit.";error.hidden=false;if(secret){recovery.hidden=false;recovery.innerHTML='If the submission may have succeeded, <a href="#status/'+secret+'">check this private status link</a>. Retrying this form uses the same receipt.';}error.scrollIntoView?.({block:"nearest"});}}
    finally{busy=false;if(v===version){form.setAttribute("aria-busy","false");submit.disabled=false;submit.innerHTML='<span>Submit application</span>'+icon("arrow");}}
  };
}
function route(){const v=++version;clearInterval(timer);const h=location.hash.slice(1);if(uuid.test(h))formView(h,v);else if(h.startsWith("status/")&&receiptPattern.test(h.slice(7)))statusView(h.slice(7),v);else message("Your next event starts here.",'<p>Open the registration link shared by your organiser, or return using your private application status link.</p><a class="rp-primary" href="../">Explore EntryGo '+icon("arrow")+'</a>',"ticket");}
$("rpSkip")?.addEventListener("click",e=>{e.preventDefault();root.focus();});
window.addEventListener("hashchange",route);
route();
