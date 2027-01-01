// Registration workspace. All writes go through authenticated RPCs.
export const DEFAULT_FIELDS=[
  {key:"email",label:"Email address",type:"email",required:true,unique:true,options:[]},
  {key:"phone",label:"Phone number",type:"phone",required:false,unique:false,options:[]},
  {key:"roll_number",label:"Roll / enrollment number",type:"text",required:false,unique:false,options:[]}
];
const TYPES=[["text","Short text / roll number"],["email","Email"],["phone","Phone"],["number","Number"],["select","Dropdown"],["textarea","Long text"]];
export function prepareFields(fields){
  return fields.map(f=>({key:f.key,label:String(f.label).trim(),type:f.type,required:!!f.required||!!f.unique,unique:!!f.unique&&f.type!=="textarea",options:f.type==="select"?(Array.isArray(f.options)?f.options:String(f.options||"").split("\n")).map(x=>x.trim()).filter(Boolean):[]}));
}
export async function mountRegistrationAdmin({root,sb,id,active,esc,toast,eventSchedule,canPrice=false}){
  let event,settings;
  try{
    const [e,f]=await Promise.all([sb.from("gp_events").select("id,name,starts_at,ends_at,lifecycle_mode,max_attendees").eq("id",id).maybeSingle(),sb.from("gp_registration_forms").select("*").eq("event_id",id).maybeSingle()]);
    if(e.error||f.error)throw e.error||f.error;
    if(!e.data)throw new Error("Event unavailable.");
    event=e.data;settings=f.data;
  }catch(e){if(active())root.innerHTML='<section class="orbit-panel sc-capacity" role="alert"><h2>Registration workspace unavailable</h2><p>'+esc(e?.message||"Could not load registration.")+'</p><p>Check that the public registration SQL migration has been applied.</p><button class="orbit-btn" id="rgRetry">Retry</button></section>';root.querySelector("#rgRetry")?.addEventListener("click",()=>location.reload());return ()=>{};}
  if(!active())return ()=>{};
  document.title="Registration · "+event.name+" · EntryGo";
  let fields=JSON.parse(JSON.stringify(settings?.fields||DEFAULT_FIELDS)),revision=settings?.revision||0,hasApplications=false,busy=false,disposed=false,polling=false,dirty=true,channel=null,timer=null;
  const url=new URL("register/#"+id,location.href.split("#")[0]).href;
  root.innerHTML='<header class="pm-hero rg-hero"><div><a class="pm-back" href="#/e/'+esc(id)+'">← Event overview</a><p class="pm-overline">ENTRYGO / REGISTRATION STUDIO</p><h1>Public registration<span>.</span></h1><p>'+esc(event.name)+' · '+esc(eventSchedule(event))+'</p></div><div class="rr-actions"><a class="orbit-btn" href="#/e/'+esc(id)+'/passes">Issued passes ↗</a><a class="orbit-btn orbit-primary" href="#/e/'+esc(id)+'/registrations/review">Review registrations ↗</a></div></header><section class="rg-overview" id="rgOverview" aria-label="Registration configuration overview"></section><section class="orbit-panel rg-panel"><div class="rg-heading"><div><p class="eo-overline">PUBLIC FORM / ACCESS</p><h2>Registration link</h2><p id="rgFormStatus"></p></div><label class="rg-check"><input type="checkbox" id="rgOpen"> Accept public registrations</label></div><div class="rg-link"><input class="input" id="rgLink" readonly aria-label="Public registration link" value="'+esc(url)+'"><button class="orbit-btn" id="rgCopy">Copy link</button><a class="orbit-btn" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open form ↗</a></div><div class="rg-field-grid" style="margin-top:1rem"><label>Application approval mode<select class="input" id="rgApprovalMode"><option value="manual">Manual approval</option><option value="automatic">Automatic approval</option></select></label><div><p class="ef-hint" style="margin:0 0 10px">Choose the approval workflow independently of pricing: Free + Manual issues a pass after organiser approval; Free + Automatic issues it immediately. Paid + Manual starts payment after organiser approval; Paid + Automatic approves immediately and unlocks the pass after verified payment.</p><button class="orbit-btn orbit-primary" id="rgApprovalSave" type="button">Save approval mode</button><p id="rgApprovalNote" class="ef-hint" role="status"></p></div></div><p class="ef-hint">Only published, non-ended events accept applications. Pending applications do not reserve capacity. Free approvals issue a pass; paid approvals reserve a seat until verified payment. CSV and manual passes remain free. This setting applies only to new public applications; existing requests keep their current status.</p></section><section class="orbit-panel rg-panel rr-launch"><div><p class="eo-overline">APPLICATION MANAGEMENT</p><h2>Review registrations</h2><p>Search and review applications in a dedicated workspace, with server-side pagination.</p><p id="rgConnection" role="status">Loading counts…</p></div><a class="orbit-btn orbit-primary" href="#/e/'+esc(id)+'/registrations/review">Review registrations ↗</a><div class="rg-metrics" id="rgMetrics"></div><p id="rgError" class="rg-error" role="alert" hidden></p></section><section class="orbit-panel rg-panel"><div class="rg-heading"><div><p class="eo-overline">FORM DESIGNER</p><h2>Custom registration fields</h2><p>Full name is always required. Unique fields are checked in Supabase for this event.</p></div><button class="orbit-btn" id="rgAdd">+ Add field</button></div><p class="ef-hint">Edit your form at any time. Changes apply to future applications; previous answers keep their original field definitions.</p><p id="rgHistoryNotice" class="rg-notice" hidden>Existing applications are preserved. Newly required fields apply only to future submissions. Enabling uniqueness checks all existing nonempty answers; conflicting changes are refused.</p><div class="rg-fixed"><strong>Full name</strong><small>Required · built-in field</small></div><div id="rgFields"></div><p class="ef-hint">Email comparison ignores case; unique phone fields require +country code and ignore punctuation; roll numbers use short text to preserve leading zeros. Unique values remain reserved even after rejection while the rule is enabled. Disabling uniqueness allows future duplicates; enabling it again checks historical answers. These rules apply to public applications, not CSV/manual passes.</p><div class="rg-actions"><button class="orbit-btn orbit-primary" id="rgSave">Save registration form</button><span id="rgSaveStatus" role="status"></span></div></section>';
  const get=k=>root.querySelector("#"+k),fieldHost=get("rgFields"),open=get("rgOpen");
  function renderOverview(){
    const mode=approvalMode.value==="automatic"?"Automatic approval":"Manual approval",fee=Number(settings?.fee_paise||0);
    const price=fee>0?new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(fee/100):"Free registration";
    const cards=[["PUBLIC FORM",settings?.is_open?"Published":"Closed",settings?.is_open?"The public form is enabled.":"The public form is closed."],["APPROVAL FLOW",mode,mode==="Automatic approval"?"New applications are approved automatically.":"Applications wait for organiser review."],["REGISTRATION PRICE",price,fee>0?"Paid applications use the configured checkout flow.":"No registration fee is configured."]];
    get("rgOverview").innerHTML=cards.map(([label,value,note],i)=>'<article class="rg-overview-card rg-overview-'+i+'"><span>'+label+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></article>').join("");
  }
  const approvalMode=get("rgApprovalMode"),approvalSave=get("rgApprovalSave"),approvalNote=get("rgApprovalNote");
  approvalMode.value=settings?.approval_mode==="automatic"?"automatic":"manual";
  approvalMode.addEventListener("change",renderOverview);
  approvalNote.textContent=approvalMode.value==="automatic"?"New applications are approved automatically.":"New applications wait for organiser review.";
  open.checked=!!settings?.is_open;
  open.addEventListener("change",renderOverview);
  const payPanel=document.createElement("section");
  payPanel.className="orbit-panel rg-panel";
  payPanel.innerHTML='<div class="rg-heading"><div><p class="eo-overline">PAYMENT SETTINGS / OWNER &amp; ADMIN</p><h2>Registration pricing</h2><p>Choose Free or Paid independently of the approval mode below. Both registration types work with Manual and Automatic approval. Existing applications retain their original price.</p></div></div><div class="rg-field-grid"><label>Registration type<select class="input" id="rgPayType"><option value="free">Free registration</option><option value="paid">Paid registration</option></select></label><label>Fee (INR)<input class="input" type="number" min="1" max="100000" step="0.01" id="rgPayFee" placeholder="299.00"></label></div><p class="ef-hint">Cashfree checkout is available only after secure gateway configuration. Never collect card or UPI details here. Configure paid registration only when ready to accept payments.</p><div class="rg-actions"><button class="orbit-btn orbit-primary" id="rgPaySave">Save pricing</button><span id="rgPayNote" role="status"></span></div>';
  root.querySelector(".rg-panel").after(payPanel);
  const totalsPanel=document.createElement("section");totalsPanel.className="orbit-panel rg-panel";totalsPanel.innerHTML='<div class="rg-heading"><div><p class="eo-overline">PAYMENTS / GROSS COLLECTION</p><h2>Payment overview</h2><p>Verified collections before fees, taxes or refunds. CSV and manual passes are excluded.</p></div></div><div id="rgPaymentMetrics" class="rg-metrics" role="status">Loading payment totals…</div>';payPanel.after(totalsPanel);
  const payType=get("rgPayType"),payFee=get("rgPayFee"),paySave=get("rgPaySave"),payNote=get("rgPayNote");
  function updatePricing(){const fee=Number(settings?.fee_paise||0);payType.value=fee>0?"paid":"free";payFee.value=fee>0?(fee/100).toFixed(2):"";payType.disabled=!canPrice;payFee.disabled=!canPrice||fee===0;paySave.disabled=!canPrice||!settings||settings.fee_paise===undefined;payNote.textContent=!settings?"Save the registration form first.":settings.fee_paise===undefined?"Apply the payment SQL migration first.":"Saved price: "+(fee>0?new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(fee/100):"Free");renderOverview();}
  payType.onchange=()=>{payFee.disabled=!canPrice||payType.value==="free";};
  paySave.onclick=async()=>{if(!canPrice||busy||paySave.disabled)return;const raw=payFee.value.trim();if(payType.value==="paid"&&(!/^\d+(?:\.\d{1,2})?$/.test(raw)||Number(raw)<1||Number(raw)>100000)){payNote.textContent="Enter INR 1–100,000 with up to two decimal places.";return;}const fee=payType.value==="free"?0:Math.round(Number(raw)*100);paySave.disabled=true;get("rgSave").disabled=true;payType.disabled=true;payFee.disabled=true;busy=true;payNote.textContent="Saving…";try{const r=await sb.rpc("gp_reg_fee_set",{p_event:id,p_fee_paise:fee,p_revision:revision});if(r.error)throw r.error;if(!current())return;settings=r.data;revision=settings.revision;updatePricing();toast("Registration pricing saved");}catch(e){if(current())payNote.textContent=e?.message||"Could not save pricing.";}finally{busy=false;if(current()){payType.disabled=false;payFee.disabled=payType.value==="free";paySave.disabled=false;get("rgSave").disabled=false;dirty=true;refresh();}}};
  updatePricing();
  const current=()=>!disposed&&active()&&root.isConnected;
  function status(){get("rgFormStatus").textContent=settings?.is_open?"Saved form is open (subject to event lifecycle).":"Saved form is closed. Save and enable it to accept applications.";renderOverview();}
  function drawFields(){
    get("rgHistoryNotice").hidden=!hasApplications;get("rgAdd").disabled=busy||fields.length>=20;
    fieldHost.innerHTML=fields.map((f,i)=>'<fieldset class="rg-field" data-field="'+i+'" '+(busy?"disabled":"")+'><legend>Field '+(i+1)+'</legend><div class="rg-field-grid"><label>Field label<input class="input" data-prop="label" maxlength="80" value="'+esc(f.label)+'" placeholder="e.g. Enrollment number"></label><label>Input type<select class="input" data-prop="type">'+TYPES.map(([v,label])=>'<option value="'+v+'" '+(f.type===v?"selected":"")+'>'+label+'</option>').join("")+'</select></label></div>'+(f.type==="select"?'<label>Options (one per line)<textarea class="input" data-prop="options" rows="3">'+esc(Array.isArray(f.options)?f.options.join("\n"):f.options||"")+'</textarea></label>':"")+'<div class="rg-field-flags"><label class="rg-check"><input type="checkbox" data-prop="required" '+(f.required?"checked":"")+' '+(f.unique?"disabled":"")+'> Required</label><label class="rg-check"><input type="checkbox" data-prop="unique" '+(f.unique?"checked":"")+' '+(f.type==="textarea"?"disabled":"")+'> Unique per event</label><button class="orbit-btn" type="button" data-remove="'+i+'">Remove</button></div></fieldset>').join("");
  }
  fieldHost.addEventListener("input",e=>{
    const p=e.target.dataset.prop,i=Number(e.target.closest("[data-field]")?.dataset.field),f=fields[i];if(!f||busy||!p)return;
    if(p==="required"||p==="unique"||p==="type")return;
    f[p]=e.target.value;
  });
  fieldHost.addEventListener("change",e=>{
    const p=e.target.dataset.prop,i=Number(e.target.closest("[data-field]")?.dataset.field),f=fields[i];if(!f||busy)return;
    if(p==="required"||p==="unique"){f[p]=e.target.checked;if(f.unique)f.required=true;drawFields();}
    if(p==="type"){f.type=e.target.value;if(f.type==="textarea")f.unique=false;drawFields();}
  });
  fieldHost.addEventListener("click",e=>{const b=e.target.closest("[data-remove]");if(!b||busy)return;fields.splice(Number(b.dataset.remove),1);drawFields();});
  get("rgAdd").onclick=()=>{if(busy||fields.length>=20)return;fields.push({key:"f_"+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,"0")).join(""),label:"",type:"text",required:true,unique:false,options:[]});drawFields();};
  get("rgCopy").onclick=async()=>{try{await navigator.clipboard.writeText(url);toast("Registration link copied");}catch{get("rgLink").select();toast("Select and copy the registration link.");}};
  function setBusy(v){busy=v;get("rgSave").disabled=v;open.disabled=v;approvalMode.disabled=v;approvalSave.disabled=v||!settings;paySave.disabled=!canPrice||v||!settings||settings.fee_paise===undefined;drawFields();}
  approvalSave.onclick=async()=>{
    if(busy||!settings)return;
    const mode=approvalMode.value==="automatic"?"automatic":"manual";
    if(mode===(settings.approval_mode||"manual")){approvalNote.textContent="No change to save.";return;}
    setBusy(true);approvalNote.textContent="Saving approval mode…";
    try{
      const r=await sb.rpc("gp_reg_approval_mode_set",{p_event:id,p_mode:mode,p_revision:revision});
      if(r.error)throw r.error;
      if(!r.data)throw new Error("Approval setting was not confirmed.");
      if(!current())return;
      settings=r.data;revision=settings.revision;
      approvalMode.value=settings.approval_mode||"manual";
      approvalNote.textContent=mode==="automatic"?"Saved. New applications will be approved automatically.":"Saved. New applications will require manual approval.";
      toast("Registration approval mode updated");dirty=true;
    }catch(e){if(current()){approvalNote.textContent=e?.message||"Could not save approval mode.";}}
    finally{if(current())setBusy(false);}
  };
  get("rgSave").onclick=async()=>{
    if(busy)return;const data=prepareFields(fields),msg=get("rgSaveStatus");
    if(data.some(f=>!f.label||(f.type==="select"&&!f.options.length))){msg.textContent="Enter labels and dropdown options.";return;}
    setBusy(true);msg.textContent="Saving…";
    try{const r=await sb.rpc("gp_reg_configure",{p_event:id,p_open:open.checked,p_fields:data,p_revision:revision});if(r.error)throw r.error;if(!r.data)throw new Error("Save not confirmed.");if(!current())return;settings=r.data;revision=settings.revision;fields=JSON.parse(JSON.stringify(settings.fields));open.checked=settings.is_open;status();updatePricing();msg.textContent="Saved · revision "+revision;toast("Registration form updated");}
    catch(e){if(current())msg.textContent=/fields are locked/i.test(e?.message||"")?"Apply the registration field updates SQL migration in Supabase, then save again.":e?.message||"Save failed.";}finally{if(current()){setBusy(false);dirty=true;refresh();}}
  };
  async function count(status){const r=await sb.from("gp_registrations").select("id",{count:"exact",head:true}).eq("event_id",id).eq("status",status);if(r.error)throw r.error;return r.count||0;}
  async function refresh(){
    if(!current()||busy||polling||document.hidden)return;polling=true;dirty=false;
    try{const [p,a,r,summary]=await Promise.all([count("pending"),count("approved"),count("rejected"),sb.rpc("gp_reg_payment_summary",{p_event:id})]);if(!current())return;const n=p+a+r;hasApplications=n>0;get("rgHistoryNotice").hidden=!hasApplications;
      get("rgMetrics").innerHTML=[["Total",n],["Pending",p],["Approved",a],["Rejected",r]].map(([label,num])=>'<div><small>'+label+'</small><strong>'+num.toLocaleString()+'</strong></div>').join("");
      const metrics=get("rgPaymentMetrics");if(summary.error||!summary.data)metrics.textContent="Payment summary unavailable. Check the payment migration.";else{const m=summary.data,money=x=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(Number(x||0)/100);metrics.innerHTML=[["Verified paid",m.paid_count],["Gross collection",money(m.paid_paise)],["Awaiting payment",m.reserved_count],["Outstanding",money(m.outstanding_paise)],["Free approved",m.free_approved]].map(([k,x])=>'<div><small>'+esc(k)+'</small><strong>'+esc(x)+'</strong></div>').join("");}get("rgError").hidden=true;get("rgConnection").textContent="Counts updated "+new Date().toLocaleTimeString();
    }catch(e){if(current()){get("rgError").textContent=e?.message||"Unable to load counts.";get("rgError").hidden=false;get("rgConnection").textContent="Connection interrupted · retrying";}}
    finally{polling=false;if(dirty&&current()&&!busy&&!document.hidden){dirty=false;queueMicrotask(refresh);}}
  }
  const visibility=()=>{if(!document.hidden){dirty=true;refresh();}};
  document.addEventListener("visibilitychange",visibility);
  status();renderOverview();drawFields();refresh();
  try{channel=sb.channel("gp-reg-"+id+"-"+Math.random().toString(36).slice(2)).on("postgres_changes",{event:"*",schema:"public",table:"gp_registrations",filter:"event_id=eq."+id},()=>{dirty=true;refresh();}).subscribe();}catch{}
  timer=setInterval(()=>{dirty=true;refresh();},5000);
  return ()=>{disposed=true;clearInterval(timer);document.removeEventListener("visibilitychange",visibility);if(channel)sb.removeChannel(channel);};
}
