// Owner-only registration workspace. All writes go through authenticated RPCs.
export const DEFAULT_FIELDS=[
  {key:"email",label:"Email address",type:"email",required:true,unique:true,options:[]},
  {key:"phone",label:"Phone number",type:"phone",required:false,unique:false,options:[]},
  {key:"roll_number",label:"Roll / enrollment number",type:"text",required:false,unique:false,options:[]}
];
const TYPES=[["text","Short text / roll number"],["email","Email"],["phone","Phone"],["number","Number"],["select","Dropdown"],["textarea","Long text"]];
export function prepareFields(fields){
  return fields.map(f=>({key:f.key,label:String(f.label).trim(),type:f.type,required:!!f.required||!!f.unique,unique:!!f.unique&&f.type!=="textarea",options:f.type==="select"?(Array.isArray(f.options)?f.options:String(f.options||"").split("\n")).map(x=>x.trim()).filter(Boolean):[]}));
}
export async function mountRegistrationAdmin({root,sb,id,active,esc,toast,eventSchedule}){
  let event,settings;
  try{
    const [e,f]=await Promise.all([sb.from("gp_events").select("id,name,starts_at,ends_at,lifecycle_mode,max_attendees").eq("id",id).maybeSingle(),sb.from("gp_registration_forms").select("*").eq("event_id",id).maybeSingle()]);
    if(e.error||f.error)throw e.error||f.error;
    if(!e.data)throw new Error("Event unavailable.");
    event=e.data;settings=f.data;
  }catch(e){if(active())root.innerHTML='<section class="orbit-panel sc-capacity" role="alert"><h2>Registration workspace unavailable</h2><p>'+esc(e?.message||"Could not load registration.")+'</p><p>Check that the public registration SQL migration has been applied.</p><button class="orbit-btn" id="rgRetry">Retry</button></section>';root.querySelector("#rgRetry")?.addEventListener("click",()=>location.reload());return ()=>{};}
  if(!active())return ()=>{};
  document.title="Registration · "+event.name+" · EntryGo";
  let fields=JSON.parse(JSON.stringify(settings?.fields||DEFAULT_FIELDS)),revision=settings?.revision||0,locked=false,busy=false,disposed=false,polling=false,dirty=true,filter="all",query="",page=0,total=0,signature="",rows=[],channel=null,timer=null,searchTimer=null;
  const PAGE=40;
  const url=new URL("register/#"+id,location.href.split("#")[0]).href;
  root.innerHTML='<header class="pm-hero"><div><a class="pm-back" href="#/e/'+esc(id)+'">← Event overview</a><p class="pm-overline">ENTRYGO / REGISTRATION STUDIO</p><h1>Public registration<span>.</span></h1><p>'+esc(event.name)+' · '+esc(eventSchedule(event))+'</p></div><a class="orbit-btn" href="#/e/'+esc(id)+'/passes">Issued passes ↗</a></header><section class="orbit-panel rg-panel"><div class="rg-heading"><div><p class="eo-overline">PUBLIC FORM / ACCESS</p><h2>Registration link</h2><p id="rgFormStatus"></p></div><label class="rg-check"><input type="checkbox" id="rgOpen"> Accept public registrations</label></div><div class="rg-link"><input class="input" id="rgLink" readonly aria-label="Public registration link" value="'+esc(url)+'"><button class="orbit-btn" id="rgCopy">Copy link</button><a class="orbit-btn" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open form ↗</a></div><p class="ef-hint">Only published, non-ended events accept applications. Pending applications do not reserve capacity. Approval creates one Standard pass; rejection creates none.</p></section><section class="orbit-panel rg-panel"><div class="rg-heading"><div><p class="eo-overline">FORM DESIGNER</p><h2>Custom registration fields</h2><p>Full name is always required. Unique fields are checked in Supabase for this event.</p></div><button class="orbit-btn" id="rgAdd">+ Add field</button></div><p id="rgLocked" class="rg-notice" hidden>Fields are locked after the first application to preserve answers and duplicate rules. You can still open or close the form.</p><div class="rg-fixed"><strong>Full name</strong><small>Required · built-in field</small></div><div id="rgFields"></div><p class="ef-hint">Email comparison ignores case; phone comparison ignores punctuation (use a consistent country-code format); roll numbers use short text to preserve leading zeros. Unique values remain reserved even after rejection. These rules apply to public applications, not CSV/manual passes.</p><div class="rg-actions"><button class="orbit-btn orbit-primary" id="rgSave">Save registration form</button><span id="rgSaveStatus" role="status"></span></div></section><section class="orbit-panel rg-panel"><div class="rg-heading"><div><p class="eo-overline">LIVE APPLICATIONS</p><h2>Review registrations</h2><p id="rgConnection" role="status">Connecting…</p></div><button class="orbit-btn" id="rgRefresh">Refresh</button></div><div class="rg-metrics" id="rgMetrics"></div><div class="rg-filters"><label>Filter status<select class="input" id="rgFilter"><option value="all">All applications</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label><label>Search attendee name<input class="input" id="rgSearch" type="search" maxlength="120" placeholder="Search name"></label></div><p id="rgError" role="alert" class="rg-error" hidden></p><div id="rgRows"></div><div class="rg-actions"><button class="orbit-btn" id="rgPrev">Previous</button><span id="rgPage"></span><button class="orbit-btn" id="rgNext">Next</button></div></section>';
  const get=k=>root.querySelector("#"+k),fieldHost=get("rgFields"),rowHost=get("rgRows"),open=get("rgOpen");
  open.checked=!!settings?.is_open;
  const current=()=>!disposed&&active()&&root.isConnected;
  function status(){get("rgFormStatus").textContent=settings?.is_open?"Saved form is open (subject to event lifecycle).":"Saved form is closed. Save and enable it to accept applications.";}
  function drawFields(){
    get("rgLocked").hidden=!locked;get("rgAdd").disabled=locked||busy||fields.length>=20;
    fieldHost.innerHTML=fields.map((f,i)=>'<fieldset class="rg-field" data-field="'+i+'" '+(locked||busy?"disabled":"")+'><legend>Field '+(i+1)+'</legend><div class="rg-field-grid"><label>Field label<input class="input" data-prop="label" maxlength="80" value="'+esc(f.label)+'" placeholder="e.g. Enrollment number"></label><label>Input type<select class="input" data-prop="type">'+TYPES.map(([v,label])=>'<option value="'+v+'" '+(f.type===v?"selected":"")+'>'+label+'</option>').join("")+'</select></label></div>'+(f.type==="select"?'<label>Options (one per line)<textarea class="input" data-prop="options" rows="3">'+esc(Array.isArray(f.options)?f.options.join("\n"):f.options||"")+'</textarea></label>':"")+'<div class="rg-field-flags"><label class="rg-check"><input type="checkbox" data-prop="required" '+(f.required?"checked":"")+' '+(f.unique?"disabled":"")+'> Required</label><label class="rg-check"><input type="checkbox" data-prop="unique" '+(f.unique?"checked":"")+' '+(f.type==="textarea"?"disabled":"")+'> Unique per event</label><button class="orbit-btn" type="button" data-remove="'+i+'">Remove</button></div></fieldset>').join("");
  }
  fieldHost.addEventListener("input",e=>{
    const p=e.target.dataset.prop,i=Number(e.target.closest("[data-field]")?.dataset.field),f=fields[i];if(!f||locked||busy||!p)return;
    if(p==="required"||p==="unique"||p==="type")return;
    f[p]=e.target.value;
  });
  fieldHost.addEventListener("change",e=>{
    const p=e.target.dataset.prop,i=Number(e.target.closest("[data-field]")?.dataset.field),f=fields[i];if(!f||locked||busy)return;
    if(p==="required"||p==="unique"){f[p]=e.target.checked;if(f.unique)f.required=true;drawFields();}
    if(p==="type"){f.type=e.target.value;if(f.type==="textarea")f.unique=false;drawFields();}
  });
  fieldHost.addEventListener("click",e=>{const b=e.target.closest("[data-remove]");if(!b||locked||busy)return;fields.splice(Number(b.dataset.remove),1);drawFields();});
  get("rgAdd").onclick=()=>{if(locked||busy||fields.length>=20)return;fields.push({key:"f_"+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,"0")).join(""),label:"",type:"text",required:true,unique:false,options:[]});drawFields();};
  get("rgCopy").onclick=async()=>{try{await navigator.clipboard.writeText(url);toast("Registration link copied");}catch{get("rgLink").select();toast("Select and copy the registration link.");}};
  function setBusy(v){busy=v;get("rgSave").disabled=v;open.disabled=v;drawFields();rowHost.querySelectorAll("button").forEach(b=>b.disabled=v);get("rgRefresh").disabled=v;}
  get("rgSave").onclick=async()=>{
    if(busy)return;const data=prepareFields(fields),msg=get("rgSaveStatus");
    if(data.some(f=>!f.label||(f.type==="select"&&!f.options.length))){msg.textContent="Enter labels and dropdown options.";return;}
    setBusy(true);msg.textContent="Saving…";
    try{const r=await sb.rpc("gp_reg_configure",{p_event:id,p_open:open.checked,p_fields:data,p_revision:revision});if(r.error)throw r.error;if(!r.data)throw new Error("Save not confirmed.");if(!current())return;settings=r.data;revision=settings.revision;fields=JSON.parse(JSON.stringify(settings.fields));open.checked=settings.is_open;status();msg.textContent="Saved";toast("Registration form saved");}
    catch(e){if(current())msg.textContent=e?.message||"Save failed.";}finally{if(current()){setBusy(false);dirty=true;refresh();}}
  };
  function drawRows(){
    const labels=new Map((settings?.fields||fields).map(f=>[f.key,f.label]));
    rowHost.innerHTML=rows.length?rows.map(r=>'<article class="rg-application"><div class="rg-heading"><div><h3>'+esc(r.name)+'</h3><p>'+esc(new Date(r.created_at).toLocaleString())+'</p></div><span class="rg-status rg-'+esc(r.status)+'">'+esc(r.status)+'</span></div><dl class="rg-answers">'+Object.entries(r.answers||{}).map(([k,v])=>'<div><dt>'+esc(labels.get(k)||k)+'</dt><dd>'+esc(String(v||"—"))+'</dd></div>').join("")+'</dl>'+(r.status==="pending"?'<div class="rg-actions"><button class="orbit-btn orbit-primary" data-decision="approved" data-id="'+esc(r.id)+'">Accept &amp; issue pass</button><button class="orbit-btn rg-reject" data-decision="rejected" data-id="'+esc(r.id)+'">Reject</button></div>':'<p class="ef-hint">'+(r.status==="approved"?(r.pass_id?"Pass issued · available in Pass management":"Approved · pass no longer exists"):"Rejected · no pass issued")+(r.reviewed_at?" · "+esc(new Date(r.reviewed_at).toLocaleString()):"")+'</p>')+'</article>').join(""):'<p class="eo-empty">No applications match this view.</p>';
    get("rgPage").textContent=total?(page*PAGE+1)+"–"+Math.min((page+1)*PAGE,total)+" of "+total:"0 applications";
    get("rgPrev").disabled=page===0;get("rgNext").disabled=(page+1)*PAGE>=total;
  }
  async function count(status){let q=sb.from("gp_registrations").select("id",{count:"exact",head:true}).eq("event_id",id);if(status)q=q.eq("status",status);const r=await q;if(r.error)throw r.error;return r.count||0;}
  async function refresh(){
    if(!current()||busy||polling||document.hidden)return;
    polling=true;dirty=false;const requested={filter,query,page};
    try{
      let q=sb.from("gp_registrations").select("id,name,answers,status,pass_id,created_at,reviewed_at",{count:"exact"}).eq("event_id",id);
      if(filter!=="all")q=q.eq("status",filter);
      if(query)q=q.ilike("name","%"+query.replace(/[%_\\]/g,"\\$&")+"%");
      const [r,pending,approved,rejected]=await Promise.all([q.order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*PAGE,(page+1)*PAGE-1),count("pending"),count("approved"),count("rejected")]);
      if(r.error)throw r.error;
      if(!current()||busy||requested.filter!==filter||requested.query!==query||requested.page!==page){dirty=true;return;}
      total=r.count||0;
      if(page>0&&page*PAGE>=total){page=Math.max(0,Math.ceil(total/PAGE)-1);dirty=true;return;}
      const n=pending+approved+rejected;
      if(n>0&&!locked){locked=true;drawFields();}
      get("rgMetrics").innerHTML=[["Total",n],["Pending",pending],["Approved",approved],["Rejected",rejected]].map(([label,num])=>'<div><small>'+label+'</small><strong>'+num.toLocaleString()+'</strong></div>').join("");
      rows=r.data||[];const next=JSON.stringify([requested,total,rows]);
      if(signature!==next){signature=next;drawRows();}
      get("rgError").hidden=true;get("rgConnection").textContent="Synced "+new Date().toLocaleTimeString()+" · live updates + 5-second refresh";
    }catch(e){if(current()){get("rgError").textContent=e?.message||"Unable to load registrations.";get("rgError").hidden=false;get("rgConnection").textContent="Connection interrupted · retrying";}}
    finally{polling=false;if(dirty&&current()&&!busy&&!document.hidden){dirty=false;queueMicrotask(refresh);}}
  }
  rowHost.addEventListener("click",async e=>{
    const b=e.target.closest("button[data-decision]");if(!b||busy)return;const decision=b.dataset.decision,r=rows.find(x=>x.id===b.dataset.id);if(!r||r.status!=="pending")return;
    if(!confirm(decision==="approved"?"Approve this application and issue one Standard pass?":"Reject this application? No pass will be issued. This decision is final."))return;
    setBusy(true);
    try{const result=await sb.rpc("gp_reg_review",{p_event:id,p_registration:r.id,p_decision:decision});if(result.error)throw result.error;if(!result.data||result.data.status!==decision)throw new Error("Decision not confirmed.");if(current()){toast(decision==="approved"?"Approved — pass issued":"Application rejected");signature="";}}
    catch(e){if(current())toast(e?.message||"Review failed. Refresh before retrying.","x");}finally{if(current()){setBusy(false);dirty=true;refresh();}}
  });
  get("rgFilter").onchange=e=>{filter=e.target.value;page=0;dirty=true;refresh();};
  get("rgSearch").oninput=e=>{clearTimeout(searchTimer);const v=e.target.value.trim();searchTimer=setTimeout(()=>{query=v;page=0;dirty=true;refresh();},250);};
  get("rgPrev").onclick=()=>{page=Math.max(0,page-1);dirty=true;refresh();};
  get("rgNext").onclick=()=>{if((page+1)*PAGE<total){page++;dirty=true;refresh();}};
  get("rgRefresh").onclick=()=>{dirty=true;refresh();};
  const visibility=()=>{if(!document.hidden){dirty=true;refresh();}};
  document.addEventListener("visibilitychange",visibility);
  status();drawFields();refresh();
  try{channel=sb.channel("gp-reg-"+id+"-"+Math.random().toString(36).slice(2)).on("postgres_changes",{event:"*",schema:"public",table:"gp_registrations",filter:"event_id=eq."+id},()=>{dirty=true;refresh();}).subscribe();}catch{}
  timer=setInterval(()=>{dirty=true;refresh();},5000);
  return ()=>{disposed=true;clearInterval(timer);clearTimeout(searchTimer);document.removeEventListener("visibilitychange",visibility);if(channel)sb.removeChannel(channel);};
}
