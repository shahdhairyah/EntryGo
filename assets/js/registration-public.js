// Public registration is independent of organiser login and demo state.
const root=document.getElementById("rgPublic");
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
function screen(title,body){root.innerHTML='<section class="rg-public-card"><p class="rg-eyebrow">ENTRYGO / EVENT REGISTRATION</p><h1>'+esc(title)+'</h1>'+body+'</section>';}
function when(s){const d=new Date(s);return s&&Number.isFinite(+d)?d.toLocaleString():"To be announced";}
export function renderField(f){
  const label=esc(f.label),key=esc(f.key),req=f.required?" required":"",star=f.required?" *":"",id="field_"+key;
  let input;
  if(f.type==="select")input='<select id="'+id+'" name="'+key+'"'+req+'><option value="">Choose an option</option>'+f.options.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("")+'</select>';
  else if(f.type==="textarea")input='<textarea id="'+id+'" name="'+key+'" maxlength="1000" rows="4"'+req+'></textarea>';
  else{const type=f.type==="email"?"email":f.type==="phone"?"tel":"text",mode=f.type==="number"?' inputmode="decimal"':"",auto=f.type==="email"?' autocomplete="email"':f.type==="phone"?' autocomplete="tel"':"",phone=f.type==="phone"&&f.unique?' placeholder="+91 98765 43210" title="Include +country code"':"";input='<input id="'+id+'" name="'+key+'" type="'+type+'" maxlength="160"'+mode+auto+phone+req+'>';}
  return '<label for="'+id+'"><span>'+label+star+(f.unique?' <small class="rg-unique">Unique</small>':"")+'</span>'+input+'</label>';
}
async function statusView(token,v){
  screen("Application status",'<p class="rg-public-sub">Checking your application…</p><div id="rgStatus" role="status"></div><label>Private status link<input id="rgReceipt" readonly value="'+esc(location.href)+'"></label><div class="rg-actions"><button id="rgCopyReceipt" type="button">Copy status link</button><button id="rgCheck" type="button" class="rg-secondary">Refresh status</button></div><p class="rg-public-note">Keep this link private. Anyone with it can view the application status and retrieve the approved pass. No account or email delivery is required.</p>');
  const status=document.getElementById("rgStatus"),check=document.getElementById("rgCheck");let busy=false;
  document.getElementById("rgCopyReceipt").onclick=async()=>{try{await navigator.clipboard.writeText(location.href);document.getElementById("rgCopyReceipt").textContent="Copied";}catch{document.getElementById("rgReceipt").select();}};
  const refresh=async()=>{
    if(v!==version||busy||document.hidden)return;busy=true;check.disabled=true;
    try{const r=await rpc("gp_reg_status",{p_receipt:token});if(v!==version)return;
      if(!r){status.innerHTML='<div class="rg-state"><h2>Application not found</h2><p>Check the private link or return to the original registration form.</p></div>';return;}
      const s=r.status==="approved"?"Approved":r.status==="rejected"?"Rejected":"Pending review";
      const validPass=r.status==="approved"&&typeof r.pass_token==="string"&&/^[A-Za-z0-9_-]{32,128}$/.test(r.pass_token);
      status.innerHTML='<div class="rg-state rg-'+esc(r.status)+'"><span class="rg-status">'+s+'</span><h2>'+esc(r.event_name)+'</h2><p>'+(r.status==="approved"?(validPass?"Your application is approved. Open your digital entry pass below.":"Approved, but the pass is unavailable. Contact the organiser.") :r.status==="rejected"?"Your application was rejected. No entry pass was created.":"Your application has been received. The organiser will review it. No pass is issued until approval.")+'</p>'+(validPass?'<a class="rg-primary" href="../p/#'+encodeURIComponent(r.pass_token)+'">Open digital pass ↗</a>':"")+'</div>';
    }catch(e){if(v===version)status.textContent=e?.message||"Could not check status.";}finally{busy=false;if(v===version)check.disabled=false;}
  };
  check.onclick=refresh;await refresh();if(v===version)timer=setInterval(refresh,5000);
}
async function formView(id,v){
  screen("Register for an event",'<p class="rg-public-sub" role="status">Loading registration form…</p>');
  let data;try{data=await rpc("gp_reg_form",{p_event:id});}catch(e){if(v===version)screen("Registration unavailable",'<p role="alert">'+esc(e.message)+'</p><button id="rgRetry">Try again</button>');document.getElementById("rgRetry")?.addEventListener("click",route);return;}
  if(v!==version)return;
  if(!data){screen("Registration closed",'<p>This event is not accepting public applications. Contact the organiser for information.</p>');return;}
  const ev=data.event,fields=data.fields||[];
  screen(ev.name,'<p class="rg-public-sub">'+esc(ev.club||"Event registration")+'</p><div class="rg-event-meta"><span>'+esc(when(ev.starts_at)+(ev.ends_at?" → "+when(ev.ends_at):""))+'</span><span>'+esc(ev.venue||"Venue to be announced")+'</span></div><div class="rg-public-notice"><strong>Approval required</strong><p>Submit your details. The organiser reviews your application before issuing a digital pass.</p></div><form id="rgForm"><label><span>Full name *</span><input name="name" autocomplete="name" maxlength="120" required></label>'+fields.map(renderField).join("")+'<label class="rg-consent"><input type="checkbox" required><span>I agree to share these details with the event organiser for registration and admission.</span></label><p class="rg-public-note">Your answers are stored in the event organiser’s Supabase database. Do not enter passwords, payment details or sensitive information unless necessary. Fields marked * are required.</p><p id="rgFormError" class="rg-error" role="alert" hidden></p><button type="submit" id="rgSubmit">Submit application →</button><p id="rgRecovery" hidden></p></form>');
  const form=document.getElementById("rgForm"),submit=document.getElementById("rgSubmit"),error=document.getElementById("rgFormError"),recovery=document.getElementById("rgRecovery");
  let secret=null,busy=false;
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;error.hidden=true;busy=true;submit.disabled=true;submit.textContent="Submitting…";
    try{
      if(!secret)secret=receiptSecret();
      const values=new FormData(form),answers=Object.fromEntries(fields.map(f=>[f.key,String(values.get(f.key)||"").trim()]));
      const r=await rpc("gp_reg_submit",{p_event:id,p_revision:data.revision,p_name:String(values.get("name")||"").trim(),p_answers:answers,p_receipt:secret});
      if(!r||!["pending","approved","rejected"].includes(r.status))throw new Error("Submission not confirmed. Retry using the same form.");
      if(v!==version)return;history.replaceState(null,"","#status/"+secret);route();
    }catch(e){if(v===version){error.textContent=e?.message||"Could not submit.";error.hidden=false;if(secret){recovery.hidden=false;recovery.innerHTML='If the submission may have succeeded, <a href="#status/'+secret+'">check this private status link</a>. Retrying this form uses the same receipt.';}}}
    finally{busy=false;if(v===version){submit.disabled=false;submit.textContent="Submit application →";}}
  };
}
function route(){const v=++version;clearInterval(timer);const h=location.hash.slice(1);if(uuid.test(h))formView(h,v);else if(h.startsWith("status/")&&receiptPattern.test(h.slice(7)))statusView(h.slice(7),v);else screen("Event registration",'<p>Open the registration link shared by your event organiser, or use your private application status link.</p><a class="rg-secondary" href="../">Back to EntryGo</a>');}
window.addEventListener("hashchange",route);
route();
