// EntryGo Pass Type Studio — event-scoped credential catalogue.
export async function mountPassTypes({root,sb,id,role,esc,toast,active}) {
 const editable=role==="owner"||role==="admin";
 const safeColor=v=>/^#[0-9a-f]{6}$/i.test(String(v||""))?String(v):"#38bdf8";
 const num=v=>Math.max(0,Number(v)||0);
 root.innerHTML=
  '<section class="pt-hero"><div class="pt-hero-glow" aria-hidden="true"></div><div class="pt-hero-copy">'+
   '<p class="pt-eyebrow"><i></i> ENTRYGO / CREDENTIAL ARCHITECTURE</p><h1>Pass type <span>studio.</span></h1>'+
   '<p class="pt-hero-sub">Build a clear access system for every audience. Control availability, gate permissions and capacity from one catalogue.</p>'+
   '<div class="pt-hero-meta"><span><b>01</b> DEFINE TYPES</span><span><b>02</b> SET ACCESS</span><span><b>03</b> MANAGE CAPACITY</span></div></div>'+
   '<div class="pt-hero-art" aria-hidden="true"><div class="pt-orbit pt-orbit-one"></div><div class="pt-orbit pt-orbit-two"></div>'+
   '<div class="pt-ticket-art"><span>ENTRYGO / ACCESS</span><strong>PASS</strong><i></i><div><b>EVENT CREDENTIAL</b><small>SECURE · UNIQUE · VERIFIED</small></div></div><span class="pt-art-index">CATALOGUE / 001</span></div></section>'+
  '<section id="ptMetrics" class="pt-overview" aria-label="Pass type overview" aria-live="polite"></section>'+
  '<section class="pt-catalog-panel"><div class="pt-catalog-head"><div><p class="pt-overline">EVENT CATALOGUE</p><h2>Access categories <span id="ptCount"></span></h2><p class="pt-muted">Each type has its own identity, capacity and admission policy.</p></div>'+
   '<div class="pt-catalog-actions">'+(editable?'<button type="button" class="pt-create-btn" id="ptCreate"><span>＋</span> Create pass type</button>':'')+'<button type="button" class="pt-refresh-btn" id="ptRefresh" aria-label="Refresh pass type catalogue">↻</button></div></div>'+
   '<div class="pt-tools"><label class="pt-search"><span aria-hidden="true">⌕</span><input id="ptSearch" type="search" placeholder="Search types, descriptions or access notes" aria-label="Search pass types" autocomplete="off"></label>'+
    '<label class="pt-filter-label"><span>STATUS</span><select id="ptStatus"><option value="all">All types</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>'+
    '<label class="pt-filter-label"><span>SORT BY</span><select id="ptSort"><option value="order">Display order</option><option value="name">Name A–Z</option><option value="issued">Most issued</option><option value="capacity">Capacity usage</option></select></label></div>'+
   '<div id="ptMessage" class="pt-message" role="status" aria-live="polite"></div><div id="ptList" class="pt-card-grid"></div>'+
   '<div id="ptEmpty" class="pt-empty" hidden><span>◇</span><h3>No matching pass types</h3><p>Try another search or status filter.</p><button type="button" id="ptClearFilters">Clear filters</button></div></section>'+
  '<section class="pt-editor-shell" id="ptEditorShell" hidden><div class="pt-editor-heading"><div><p class="pt-overline">CATALOGUE CONFIGURATION</p><h2 id="ptFormTitle">Create a pass type</h2><p class="pt-muted">Give this credential a clear identity and set its admission rules.</p></div><button type="button" class="pt-editor-close" id="ptClose" aria-label="Close editor">×</button></div>'+
   '<div class="pt-editor-layout"><form id="ptEditor" class="pt-editor-form"><input type="hidden" name="id">'+
    '<div class="pt-form-section"><div class="pt-section-heading"><span>01</span><div><h3>Identity</h3><p>Name and visual treatment for this pass.</p></div></div><div class="pt-field-grid">'+
     '<label class="pt-field pt-field-wide"><span>Pass type name <b>*</b></span><input name="name" class="input" maxlength="48" required placeholder="e.g. Student, Speaker, VIP"></label>'+
     '<label class="pt-field"><span>Accent colour</span><div class="pt-color-control"><input name="color" type="color" value="#38bdf8" aria-label="Pass type accent colour"><span id="ptColorValue">#38BDF8</span></div></label>'+
     '<label class="pt-field"><span>Display order</span><input name="sort_order" class="input" type="number" step="1" value="0"></label>'+
     '<label class="pt-field pt-field-wide"><span>Description</span><textarea name="description" class="input" maxlength="240" rows="2" placeholder="Explain who this pass is designed for."></textarea><small>Shown to organisers when managing this catalogue.</small></label></div></div>'+
    '<div class="pt-form-section"><div class="pt-section-heading"><span>02</span><div><h3>Capacity &amp; access</h3><p>Set limits and decide where this pass is accepted.</p></div></div><div class="pt-field-grid">'+
     '<label class="pt-field"><span>Maximum passes</span><input name="capacity" type="number" class="input" min="0" step="1" placeholder="Unlimited"><small id="ptCapacityHint">Leave blank for unlimited capacity.</small></label>'+
     '<label class="pt-field"><span>Access / session notes</span><textarea name="access_notes" class="input" maxlength="240" rows="2" placeholder="e.g. Main stage, workshop rooms"></textarea></label></div>'+
     '<div class="pt-switches"><label class="pt-switch"><input name="is_active" type="checkbox" checked><span class="pt-switch-ui"></span><span><b>Available for new passes</b><small>Allow this type to be issued or selected on registration.</small></span></label>'+
      '<label class="pt-switch"><input name="gate_allowed" type="checkbox" checked><span class="pt-switch-ui"></span><span><b>Main event entry</b><small>Allow this credential through the primary event gate.</small></span></label>'+
      '<label class="pt-switch"><input name="is_default" type="checkbox"><span class="pt-switch-ui"></span><span><b>Default pass type</b><small>Preselect this type when a new pass is created.</small></span></label></div></div>'+
    '<div id="ptFormError" class="pt-form-error" role="alert"></div><div class="pt-form-actions"><button type="submit" class="pt-save-btn" id="ptSave">Save pass type <span>↗</span></button><button type="button" class="pt-cancel-btn" id="ptReset">Discard changes</button></div></form>'+
    '<aside class="pt-live-preview"><div class="pt-preview-top"><span>LIVE PREVIEW</span><span class="pt-preview-dot">●</span></div><div class="pt-preview-ticket" id="ptPreview"><div class="pt-preview-brand"><b>EG</b><span>ENTRYGO / EVENT ACCESS</span></div>'+
     '<p class="pt-preview-kicker">OFFICIAL CREDENTIAL</p><h3 id="ptPreviewName">YOUR PASS TYPE</h3><p id="ptPreviewDescription">A credential for your event audience.</p><div class="pt-preview-divider"></div>'+
     '<div class="pt-preview-bottom"><span>UNIQUE QR ACCESS</span><b id="ptPreviewBadge">STANDARD</b></div></div><p class="pt-preview-note">Visual preview only. Existing QR credentials keep their token and remain valid when a pass type is edited or paused.</p></aside></div></section>'+
  (editable?'':'<p class="pt-readonly-note">Read-only view · Only the event owner or admin can modify pass types.</p>');
 const list=root.querySelector("#ptList"),metrics=root.querySelector("#ptMetrics"),form=root.querySelector("#ptEditor"),shell=root.querySelector("#ptEditorShell"),msg=root.querySelector("#ptMessage");
 let rows=[],analytics=[],busy=false;
 const errorText=e=>e?.message||"Request failed. Please retry.";
 const notice=(text,bad=false)=>{msg.textContent=text;msg.className="pt-message "+(bad?"pt-error":"pt-ok");};
 const statsFor=p=>analytics.find(m=>m.id===p.id)||{issued:0,admitted:0,applications:0,reserved:0};
 const capacityFor=p=>{const m=statsFor(p),used=num(m.issued)+num(m.reserved),cap=p.capacity===null?null:Number(p.capacity);return {used,cap,remaining:cap===null?null:Math.max(0,cap-used),percent:cap===null?0:cap===0?100:Math.min(100,used/cap*100)};};
 const updatePreview=()=>{
  const d=form.elements,color=safeColor(d.color.value),name=d.name.value.trim()||"Your pass type",desc=d.description.value.trim()||"A credential for your event audience.";
  root.querySelector("#ptPreview").style.setProperty("--pt-preview-color",color);
  root.querySelector("#ptPreviewName").textContent=name.toUpperCase().slice(0,48);
  root.querySelector("#ptPreviewDescription").textContent=desc;
  root.querySelector("#ptPreviewBadge").textContent=d.is_default.checked?"DEFAULT":d.is_active.checked?"ACTIVE":"PAUSED";
  root.querySelector("#ptColorValue").textContent=color.toUpperCase();
 };
 const reset=()=>{
  form.reset();form.elements.id.value="";form.elements.color.value="#38bdf8";form.elements.sort_order.value=String(Math.max(0,...rows.map(p=>Number(p.sort_order)||0))+10);
  form.elements.is_active.checked=true;form.elements.gate_allowed.checked=true;form.elements.is_default.checked=false;
  form.elements.name.readOnly=false;form.elements.name.removeAttribute("aria-describedby");
  root.querySelector("#ptFormTitle").textContent="Create a pass type";
  root.querySelector("#ptFormError").textContent="";root.querySelector("#ptCapacityHint").textContent="Leave blank for unlimited capacity.";
  updatePreview();
 };
 const openEditor=p=>{
  if(!editable)return;reset();
  if(p){
   const d=form.elements,m=statsFor(p);
   for(const k of ["id","name","color","description","access_notes","sort_order"])d[k].value=p[k]??"";
   d.capacity.value=p.capacity??"";d.is_active.checked=!!p.is_active;d.gate_allowed.checked=!!p.gate_allowed;d.is_default.checked=!!p.is_default;
   if(num(m.issued)>0){d.name.readOnly=true;d.name.setAttribute("aria-describedby","ptCapacityHint");root.querySelector("#ptCapacityHint").textContent="Name locked: issued passes already use it. Create a new type to rename the category.";}
   root.querySelector("#ptFormTitle").textContent="Edit / "+p.name;
  }
  shell.hidden=false;updatePreview();shell.scrollIntoView({behavior:"smooth",block:"start"});
  if(!p)form.elements.name.focus({preventScroll:true});
 };
 const renderMetrics=()=>{
  const total=rows.length,activeCount=rows.filter(p=>p.is_active).length;
  const issued=analytics.reduce((n,m)=>n+num(m.issued),0),reserved=analytics.reduce((n,m)=>n+num(m.reserved),0);
  const cards=[["PASS TYPES",total,"Configured categories","◈"],["ACTIVE",activeCount,"Available to issue","✓"],["ISSUED PASSES",issued.toLocaleString(),"Unique credentials","▤"],["RESERVED",reserved.toLocaleString(),"Approved · awaiting payment","◷"]];
  metrics.innerHTML=cards.map((x,i)=>'<article class="pt-stat pt-stat-'+i+'"><span class="pt-stat-icon">'+x[3]+'</span><div><small>'+x[0]+'</small><strong>'+x[1]+'</strong><span>'+x[2]+'</span></div></article>').join("");
  root.querySelector("#ptCount").textContent=total?"· "+total+" configured":"";
 };
 const render=()=>{
  const q=root.querySelector("#ptSearch").value.trim().toLowerCase(),status=root.querySelector("#ptStatus").value,sort=root.querySelector("#ptSort").value;
  let shown=rows.filter(p=>{
   if((status==="active"&&!p.is_active)||(status==="inactive"&&p.is_active))return false;
   return !q||[p.name,p.description,p.access_notes].some(v=>String(v||"").toLowerCase().includes(q));
  });
  shown=shown.slice().sort((a,b)=>{
   if(sort==="name")return a.name.localeCompare(b.name);
   if(sort==="issued")return num(statsFor(b).issued)-num(statsFor(a).issued)||a.name.localeCompare(b.name);
   if(sort==="capacity")return capacityFor(b).percent-capacityFor(a).percent||a.name.localeCompare(b.name);
   return Number(a.sort_order)-Number(b.sort_order)||a.name.localeCompare(b.name);
  });
  list.innerHTML=shown.map((p,index)=>{
   const m=statsFor(p),usage=capacityFor(p),color=safeColor(p.color),rate=num(m.issued)?Math.round(num(m.admitted)/num(m.issued)*100):0;
   const full=usage.cap!==null&&usage.used>=usage.cap,low=usage.cap!==null&&!full&&usage.remaining<=Math.max(1,Math.ceil(usage.cap*.1));
   const assigned=num(m.issued)>0||num(m.applications)>0;
   const reason=num(m.issued)>0?"Issued passes use this type":num(m.applications)>0?"Registrations reference this type":"Delete this type";
   const badges=(p.is_default?'<span class="pt-badge pt-badge-default">DEFAULT</span>':"")+(p.is_active?'<span class="pt-badge pt-badge-active">ACTIVE</span>':'<span class="pt-badge pt-badge-paused">PAUSED</span>')+(p.gate_allowed?'<span class="pt-badge pt-badge-gate">GATE ACCESS</span>':'<span class="pt-badge pt-badge-blocked">GATE BLOCKED</span>');
   return '<article class="pt-type-card" style="--pt-color:'+color+';--pt-delay:'+Math.min(index,8)*35+'ms" data-capacity="'+(full?"full":low?"low":"ok")+'"><div class="pt-card-accent"></div><div class="pt-type-card-inner">'+
    '<div class="pt-type-top"><div class="pt-type-mark"><span></span><small>ENTRYGO / PASS</small></div><div class="pt-type-badges">'+badges+'</div></div>'+
    '<div class="pt-type-title"><div><h3>'+esc(p.name)+'</h3><p>'+esc(p.description||"Event credential")+'</p></div><span class="pt-color-orb" aria-label="Accent colour '+color+'"></span></div>'+
    '<div class="pt-access-line"><span class="pt-access-symbol">⌁</span><span>'+esc(p.access_notes||"Access defined by organiser")+'</span></div>'+
    '<div class="pt-type-stats"><div><small>ISSUED</small><strong>'+num(m.issued).toLocaleString()+'</strong></div><div><small>ADMITTED</small><strong>'+num(m.admitted).toLocaleString()+'</strong></div><div><small>RESERVED</small><strong>'+num(m.reserved).toLocaleString()+'</strong></div><div><small>APPLICATIONS</small><strong>'+num(m.applications).toLocaleString()+'</strong></div></div>'+
    '<div class="pt-capacity"><div class="pt-capacity-top"><span>CAPACITY UTILISATION</span><b>'+(usage.cap===null?"UNLIMITED":Math.round(usage.percent)+"%")+'</b></div><div class="pt-capacity-track"><i style="width:'+usage.percent+'%"></i></div><div class="pt-capacity-bottom"><span>'+usage.used.toLocaleString()+' used'+(usage.cap===null?"":" of "+usage.cap.toLocaleString())+'</span><span>'+(usage.remaining===null?"No limit":usage.remaining.toLocaleString()+" remaining")+'</span></div>'+
    (full?'<p class="pt-capacity-alert">Capacity reached · new registrations are blocked</p>':low?'<p class="pt-capacity-alert">Approaching capacity · limited availability</p>':"")+'</div>'+
    '<div class="pt-card-footer"><span class="pt-attendance"><b>'+rate+'%</b> attendance rate</span>'+(editable?'<div class="pt-card-actions"><button type="button" data-edit="'+esc(p.id)+'" class="pt-action-edit">Edit settings</button><button type="button" data-duplicate="'+esc(p.id)+'" class="pt-action-duplicate">Duplicate</button>'+
     (p.is_default?'<span class="pt-default-indicator">✓ Default</span>':'<button type="button" data-default="'+esc(p.id)+'" class="pt-action-default">Set default</button>')+
     '<button type="button" data-toggle="'+esc(p.id)+'" class="pt-action-toggle">'+(p.is_active?"Pause":"Activate")+'</button><button type="button" data-delete="'+esc(p.id)+'" class="pt-action-delete" '+(assigned?'disabled title="'+reason+' · disable it instead"':'')+'>Delete</button></div>':'')+'</div></div></article>';
  }).join("");
  root.querySelector("#ptEmpty").hidden=shown.length>0;list.style.display=shown.length?"":"none";
 };
 const refresh=async()=>{
  const [types,report]=await Promise.all([sb.from("gp_pass_types").select("*").eq("event_id",id).order("sort_order").order("name"),sb.rpc("gp_pass_type_analytics",{p_event:id})]);
  if(types.error||report.error)throw types.error||report.error;
  if(active&&!active())return;
  rows=types.data||[];analytics=Array.isArray(report.data)?report.data:[];
  renderMetrics();render();
 };
 const saveType=async()=>{
  const d=form.elements,name=d.name.value.trim(),capacity=d.capacity.value===""?null:Number(d.capacity.value),order=Number(d.sort_order.value)||0;
  const editing=!!d.id.value,prior=rows.find(p=>p.id===d.id.value),priorStats=prior?statsFor(prior):null;
  const used=priorStats?num(priorStats.issued)+num(priorStats.reserved):0,err=root.querySelector("#ptFormError");err.textContent="";
  if(!name||name.length>48){err.textContent="Enter a pass type name between 1 and 48 characters.";return;}
  if(capacity!==null&&(!Number.isSafeInteger(capacity)||capacity<0)){err.textContent="Capacity must be a whole number of zero or more.";return;}
  if(!Number.isSafeInteger(order)){err.textContent="Display order must be a whole number.";return;}
  if(capacity!==null&&capacity<used){err.textContent="Capacity cannot be lower than "+used+" issued and reserved passes.";return;}
  if(d.is_default.checked&&!d.is_active.checked){err.textContent="Activate this type before setting it as the default.";return;}
  if(editing&&priorStats&&num(priorStats.issued)>0&&name!==prior.name){err.textContent="This name is locked because issued passes use it. Create a new type instead.";return;}
  if(rows.find(p=>p.name.toLowerCase()===name.toLowerCase()&&p.id!==d.id.value)){err.textContent="A pass type with this name already exists for this event.";return;}
  const row={event_id:id,name,color:safeColor(d.color.value),description:d.description.value.trim(),access_notes:d.access_notes.value.trim(),capacity,sort_order:order,is_active:d.is_active.checked,gate_allowed:d.gate_allowed.checked,is_default:d.is_default.checked};
  busy=true;root.querySelector("#ptSave").disabled=true;
  try{
   if(row.is_default){const other=rows.find(x=>x.is_default&&x.id!==d.id.value);if(other){const unset=await sb.from("gp_pass_types").update({is_default:false}).eq("id",other.id).eq("event_id",id);if(unset.error)throw unset.error;}}
   const query=editing?sb.from("gp_pass_types").update(row).eq("id",d.id.value).eq("event_id",id):sb.from("gp_pass_types").insert(row);
   const saved=await query.select("id").single();if(saved.error)throw saved.error;
   await refresh();notice("Pass type saved. The event catalogue is up to date.");reset();shell.hidden=true;
  }catch(error){err.textContent=errorText(error);notice("Could not save pass type.",true);}
  finally{busy=false;root.querySelector("#ptSave").disabled=false;}
 };
 const updateType=async(p,patch,success)=>{
  if(!editable||busy)return;busy=true;
  try{const result=await sb.from("gp_pass_types").update(patch).eq("id",p.id).eq("event_id",id).select("id").single();if(result.error)throw result.error;await refresh();notice(success);}
  catch(error){notice(errorText(error),true);}finally{busy=false;}
 };
 const setDefault=async p=>{
  if(!editable||busy||p.is_default||!p.is_active)return;busy=true;
  try{
   const other=rows.find(x=>x.is_default&&x.id!==p.id);
   if(other){const unset=await sb.from("gp_pass_types").update({is_default:false}).eq("id",other.id).eq("event_id",id);if(unset.error)throw unset.error;}
   const result=await sb.from("gp_pass_types").update({is_default:true}).eq("id",p.id).eq("event_id",id).select("id").single();
   if(result.error)throw result.error;await refresh();notice(p.name+" is now the default pass type.");
  }catch(error){notice(errorText(error),true);}finally{busy=false;}
 };
 const deleteType=async p=>{
  if(!editable||busy)return;const m=statsFor(p);
  if(num(m.issued)||num(m.applications))return notice("This type is referenced by passes or registrations. Pause it instead.",true);
  if(!confirm("Delete the unused pass type “"+p.name+"”? This cannot be undone."))return;
  busy=true;
  try{const result=await sb.from("gp_pass_types").delete().eq("id",p.id).eq("event_id",id).select("id").single();if(result.error)throw result.error;await refresh();notice("Pass type deleted.");}
  catch(error){notice(errorText(error),true);}finally{busy=false;}
 };
 list.addEventListener("click",async e=>{
  const button=e.target.closest("button[data-edit],button[data-delete],button[data-toggle],button[data-duplicate],button[data-default]");
  if(!button||busy)return;
  const p=rows.find(x=>x.id===button.dataset.edit||x.id===button.dataset.delete||x.id===button.dataset.toggle||x.id===button.dataset.duplicate||x.id===button.dataset.default);
  if(!p)return;
  if(button.dataset.edit){openEditor(p);return;}
  if(button.dataset.delete){await deleteType(p);return;}
  if(button.dataset.toggle){const on=!p.is_active;await updateType(p,{is_active:on,is_default:on?p.is_default:false},on?"Pass type activated.":"Pass type paused. Existing QR passes remain valid.");return;}
  if(button.dataset.default){await setDefault(p);return;}
  if(button.dataset.duplicate){
   openEditor();const d=form.elements;d.name.value=(p.name+" Copy").slice(0,48);d.color.value=safeColor(p.color);d.description.value=p.description||"";d.access_notes.value=p.access_notes||"";
   d.capacity.value="";d.sort_order.value=String((Number(p.sort_order)||0)+1);d.is_active.checked=true;d.gate_allowed.checked=!!p.gate_allowed;d.is_default.checked=false;
   updatePreview();root.querySelector("#ptFormTitle").textContent="Duplicate / "+p.name;
  }
 });
 root.querySelector("#ptCreate")?.addEventListener("click",()=>openEditor());
 root.querySelector("#ptRefresh").addEventListener("click",async e=>{
  if(busy)return;const button=e.currentTarget;button.disabled=true;
  try{await refresh();notice("Catalogue refreshed.");}catch(error){notice(errorText(error),true);}finally{button.disabled=false;}
 });
 root.querySelector("#ptSearch").addEventListener("input",render);
 root.querySelector("#ptStatus").addEventListener("change",render);
 root.querySelector("#ptSort").addEventListener("change",render);
 root.querySelector("#ptClearFilters").addEventListener("click",()=>{root.querySelector("#ptSearch").value="";root.querySelector("#ptStatus").value="all";root.querySelector("#ptSort").value="order";render();});
 root.querySelector("#ptClose").addEventListener("click",()=>{shell.hidden=true;});
 root.querySelector("#ptReset").addEventListener("click",()=>{reset();shell.hidden=true;});
 for(const field of ["name","color","description","is_active"])form.elements[field].addEventListener("input",updatePreview);
 form.elements.is_active.addEventListener("change",updatePreview);form.elements.is_default.addEventListener("change",updatePreview);
 form.addEventListener("submit",async e=>{e.preventDefault();if(!editable||busy)return;await saveType();});
 if(!editable)notice("You have read-only access to this pass type catalogue.");
 try{await refresh();}catch(error){notice(errorText(error),true);}
}