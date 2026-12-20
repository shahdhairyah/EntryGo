// Event-specific pass type manager. Database RLS is authoritative for edits.
export async function mountPassTypes({root,sb,id,role,esc,toast,active}) {
 const editable=role==='owner'||role==='admin';
 root.innerHTML='<div class="pt-top"><p class="pm-overline">ENTRYGO / CREDENTIAL DESIGN</p><h1>Pass types<span>.</span></h1><p>Design event-specific credentials. Existing QR passes stay valid when a type is disabled.</p></div><div id="ptMessage" role="status"></div><div id="ptMetrics" class="pt-grid" aria-live="polite"></div><div id="ptList" class="pt-grid"></div><form id="ptEditor" class="orbit-panel pt-form" '+(editable?'':'hidden')+'><h2 id="ptFormTitle">Create pass type</h2><input type="hidden" name="id"><div class="pt-fields"><label>Name<input name="name" class="input" maxlength="48" required placeholder="e.g. Speaker"></label><label>Accent colour<input name="color" type="color" value="#38bdf8"></label><label>Maximum passes (blank = unlimited)<input name="capacity" type="number" class="input" min="0" step="1" placeholder="Unlimited"></label><label>Display order<input name="sort_order" class="input" type="number" step="1" value="0"></label><label class="pt-wide">Description<textarea name="description" class="input" maxlength="240" rows="2"></textarea></label><label class="pt-wide">Access / session notes<textarea name="access_notes" class="input" maxlength="240" rows="2" placeholder="e.g. Main stage, workshop rooms"></textarea></label></div><div class="pt-check"><label><input name="gate_allowed" type="checkbox" checked> Allow main event entry</label><label><input name="is_active" type="checkbox" checked> Available for new passes</label><label><input name="is_default" type="checkbox"> Default pass type</label></div><div class="orbit-actions"><button type="submit" class="orbit-btn orbit-primary" id="ptSave">Save pass type</button><button type="button" class="orbit-btn" id="ptReset">Clear form</button></div></form>';
 const list=root.querySelector('#ptList'),metrics=root.querySelector('#ptMetrics'),form=root.querySelector('#ptEditor'),msg=root.querySelector('#ptMessage');
 let rows=[],busy=false;
 const errorText=e=>e?.message||'Request failed. Please retry.';
 const notice=(s,bad=false)=>{msg.textContent=s;msg.className=bad?'pt-error':'pt-ok';};
 const reset=()=>{form.reset();form.elements.id.value='';form.elements.color.value='#38bdf8';form.elements.sort_order.value='0';root.querySelector('#ptFormTitle').textContent='Create pass type';};
 const refresh=async()=>{
   const [types,passes]=await Promise.all([sb.from('gp_pass_types').select('*').eq('event_id',id).order('sort_order').order('name'),sb.from('gp_passes').select('tier').eq('event_id',id)]);
   if(types.error||passes.error)throw types.error||passes.error;
   if(!active())return;
   rows=types.data||[];
   const report=await sb.rpc('gp_pass_type_analytics',{p_event:id});
   if(!report.error&&active())metrics.innerHTML=(report.data||[]).map(m=>{
     const available=m.capacity===null?null:Math.max(0,m.capacity-m.issued-m.reserved);
     const flag=available===0?'full':available!==null&&available<=Math.max(1,Math.ceil(m.capacity*.1))?'low':'ok';
     const warning=flag==='full'?'Automatically flagged: at capacity':flag==='low'?'Automatically flagged: nearing capacity':'';
     return '<article class="orbit-panel pt-card" data-capacity="'+flag+'" style="--pt-color:'+esc(m.color)+'"><strong>'+esc(m.name)+'</strong><p>'+m.issued+' issued · '+m.admitted+' checked in</p><p>'+m.applications+' applications · '+m.reserved+' payment reservations</p><p>'+Math.round(m.issued?100*m.admitted/m.issued:0)+'% attendance · '+(available===null?'Unlimited':available+' available')+'</p>'+(warning?'<p class="pt-alert">'+warning+'</p>':'')+'</article>';
   }).join('');
   const counts=new Map();for(const p of passes.data||[])counts.set(p.tier,(counts.get(p.tier)||0)+1);
   list.innerHTML=rows.map(p=>'<article class="orbit-panel pt-card" style="--pt-color:'+esc(p.color)+'"><div class="pt-card-head"><span class="pt-swatch"></span><strong>'+esc(p.name)+'</strong>'+(p.is_default?'<small>DEFAULT</small>':'')+'</div><p>'+esc(p.description||'Event credential')+'</p><p class="pt-access">'+esc(p.access_notes||'Access defined by event organiser')+'</p><div class="pt-meta"><span>'+((counts.get(p.name)||0).toLocaleString())+' issued'+(p.capacity===null?'':' / '+p.capacity)+'</span><span>'+(p.is_active?'Active':'Inactive')+' · '+(p.gate_allowed?'Entry allowed':'Entry blocked')+'</span></div>'+(editable?'<div class="orbit-actions"><button class="orbit-btn" data-edit="'+esc(p.id)+'" type="button">Edit</button><button class="orbit-btn" data-delete="'+esc(p.id)+'" type="button" '+(counts.get(p.name)?'disabled title="Assigned passes cannot be deleted"':'')+'>Delete</button></div>':'')+'</article>').join('')||'<p>No pass types configured.</p>';
 };
 list.addEventListener('click',async e=>{
   const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');
   if(!editable||busy)return;
   if(edit){const p=rows.find(x=>x.id===edit.dataset.edit);if(!p)return;reset();for(const k of ['id','name','color','description','access_notes','sort_order'])form.elements[k].value=p[k]??'';form.elements.capacity.value=p.capacity??'';form.elements.is_active.checked=p.is_active;form.elements.gate_allowed.checked=p.gate_allowed;form.elements.is_default.checked=p.is_default;root.querySelector('#ptFormTitle').textContent='Edit '+p.name;form.scrollIntoView({behavior:'smooth',block:'nearest'});}
   if(del){const p=rows.find(x=>x.id===del.dataset.delete);if(!p||!confirm('Delete unassigned pass type '+p.name+'?'))return;busy=true;try{const r=await sb.from('gp_pass_types').delete().eq('id',p.id).eq('event_id',id);if(r.error)throw r.error;notice('Pass type deleted');await refresh();}catch(err){notice(errorText(err),true);}finally{busy=false;}}
 });
 form.addEventListener('submit',async e=>{
   e.preventDefault();if(!editable||busy)return;const d=form.elements;
   const name=d.name.value.trim(),capacity=d.capacity.value===''?null:Number(d.capacity.value);
   if(!name||name.length>48||capacity!==null&&(!Number.isSafeInteger(capacity)||capacity<0)){notice('Enter a valid name and capacity.',true);return;}
   const row={event_id:id,name,color:d.color.value,description:d.description.value.trim(),access_notes:d.access_notes.value.trim(),capacity,sort_order:Number(d.sort_order.value)||0,is_active:d.is_active.checked,gate_allowed:d.gate_allowed.checked,is_default:d.is_default.checked};
   busy=true;root.querySelector('#ptSave').disabled=true;
   try{
     // A partial unique index permits one default type per event.
     if(row.is_default){const other=rows.find(x=>x.is_default&&x.id!==d.id.value);if(other){const r=await sb.from('gp_pass_types').update({is_default:false}).eq('id',other.id).eq('event_id',id);if(r.error)throw r.error;}}
     const q=d.id.value?sb.from('gp_pass_types').update(row).eq('id',d.id.value).eq('event_id',id):sb.from('gp_pass_types').insert(row);
     const r=await q.select('id').single();if(r.error)throw r.error;
     notice('Pass type saved successfully');reset();await refresh();
   }catch(err){notice(errorText(err),true);}finally{busy=false;root.querySelector('#ptSave').disabled=false;}
 });
 root.querySelector('#ptReset').onclick=reset;
 try{await refresh();}catch(err){notice(errorText(err),true);}
}
