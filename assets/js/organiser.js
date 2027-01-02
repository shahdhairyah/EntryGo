
// Organiser app: sign in, events, registrations → passes, links, gate code, live counter.
import {
  cfg, configured, ART, artUrl, passUrl, gateUrl, fmtCode, fmtWhen, fmtTime, fmtDay, esc, plural, eventLifecycle, eventSchedule,
  store, copyText, toast, download, qrSvg, I, paintIcons, PAUSED_MSG, escT, typo, localBackend, getTier
} from "./core.js";
import { parseTable, analyse, toPasses, toCsv, isEmail, isPhone } from "./csv.js";
import { observeMilestone, celebrateMilestone } from "./experience.js";
import { mountRegistrationAdmin } from "./registration-admin.js";
import { mountRegistrationReview } from "./registration-review.js";
import { mountSessionsStudio } from "./sessions-studio.js";
import { ROLE_LABELS, hasEventPermission } from "./event-roles.js";
import { mountTeamStudio } from "./team-studio.js";
import { mountPassTypes } from "./pass-types-studio.js";
import { mountSchoolRegistrations } from "./school-registrations.js";
import { passTypeOptions, passHasType } from "./pass-type-options.js";
import { bulkMailCsv, bulkMailRows } from "./bulk-mail-export.js";
let registrationCleanup=null;
let eventAccess=null,accessTimer=null;
const EVENT_COLUMNS="id,owner_id,name,club,starts_at,ends_at,venue,art,created_at,lifecycle_mode,event_template,max_attendees,qr_active,qr_auto_hours";
const invitationRoute = /^#\/invitations(?:\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/i;
const canEvent = (permission, role = eventAccess?.role) => hasEventPermission(role, permission);

const organiserMilestones = new Map();

const view = document.getElementById("view");
const roleEl = document.getElementById("role");
let sb = null;
let session = null;
let live = null;          // realtime channel for the open event
let pollTimer = null;
let routeVersion = 0, liveVersion = 0;
const routeCurrent = (v) => v === routeVersion;

const MAX_ROWS = 5000;

// ─────────────────────────────────────────────── boot

function notConfigured() {
  view.innerHTML = `
    <section class="stack narrow">
      <div class="poster hero-poster" id="art"><h1 class="poster-title ink">Almost there</h1><p class="poster-club">Connect your Supabase project</p></div>
      <ol class="sub" style="padding-left:20px;margin:6px 0 0;display:grid;gap:6px">
        <li>Create a free project at supabase.com.</li>
        <li>Run <b>schema.sql</b> in its SQL editor.</li>
        <li>Put the project URL and anon key in <b>config.js</b>.</li>
      </ol>
      <a class="btn" href="https://github.com/Souradip121/gatepass#host-your-own-copy-free-5-steps" rel="noopener">Read the 5-step guide ${I.open}</a>
    </section>`;
  view.querySelector("#art").style.backgroundImage = `url("${artUrl(0)}")`;
}

async function boot() {
  window.addEventListener("hashchange", route);
  if (localBackend.isDemoSession()) {
    session = { user: { email: "demo@entrygo.io" } };
    return route();
  }
  if (!configured || !window.supabase) {
    // If not configured, provide instant Demo mode access right on the page
    return signInView();
  }
  sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: { flowType: "implicit", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
  });
  const hashErr = new URLSearchParams((location.hash || "").replace(/^#/, "")).get("error_description");
  const { data } = await sb.auth.getSession();
  session = data.session;

  // Clean the hash from auth tokens so the URL stays clean on your site and auto-refresh in 1 second
  if (location.hash && /access_token|refresh_token/.test(location.hash)) {
    history.replaceState(null, "", location.pathname);
    setTimeout(() => { location.reload(); }, 1000);
  }

  sb.auth.onAuthStateChange((evt, s) => {
    const was = !!session;
    session = s;
    if (evt === "SIGNED_OUT" || (!was && s)) route();
  });
  if (hashErr && !session) {
    history.replaceState(null, "", location.pathname);
    return signInView(/expired|invalid/i.test(hashErr) ? "That sign-in link expired or was already used. Send a new one." : hashErr);
  }
  if (session && !location.hash) { try { const pending=sessionStorage.getItem("eg_return_route"); sessionStorage.removeItem("eg_return_route"); if (pending && (invitationRoute.test(pending)||/^#\/e\/[0-9a-f-]{36}(\/edit|\/passes|\/duplicate|\/sessions|\/registrations(?:\/review)?|\/team|\/pass-types|\/schools)?$/i.test(pending))) { history.replaceState(null,"",location.pathname+location.search+pending); } } catch {} }
  route();
}


function organiserProfileData(user,demo){
  let m=user?.user_metadata||{};
  if(demo){try{m=JSON.parse(localStorage.getItem("eg_demo_profile")||"{}")||{};}catch{}}
  const clean=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
  return {name:clean(m.full_name||m.name,80),organisation:clean(m.organisation,100),bio:clean(m.bio,240),email:clean(user?.email,254),website:clean(m.website,200)};
}
function organiserWebsite(v){
  if(!v)return "";
  try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password?u.href:"";}catch{return "";}
}
async function organiserProfile(version=routeVersion){
  if(!session||!routeCurrent(version))return;
  const user=session.user,demo=localBackend.isDemoSession(),p=organiserProfileData(user,demo);
  document.title="Organiser profile · EntryGo";view.dataset.screen="profile";
  const initials=(p.name||p.email||"Organiser").split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
  const field=(label,key,value,max,placeholder)=>'<label class="op-field"><span>'+label+'</span><input class="input" name="'+key+'" maxlength="'+max+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'"></label>';
  view.innerHTML=`<div class="orbit-workspace op-workspace op-v2 op-command-v3 op-compact op-minimal"><aside class="orbit-sidebar"><p class="orbit-kicker">WORKSPACE</p><a href="#">Overview</a><a href="#/new">Create event</a><a href="#/profile" aria-current="page">My profile</a><a href="#/invitations">Team invitations</a><a href="gate/">Gate scanner ↗</a></aside><main class="orbit-work-main op-main"><header class="op-heading"><h1>My profile<span>.</span></h1><p>Your organiser identity, security and workspace activity.</p></header><section class="op-hero"><div class="op-cover op-cover-v3"><span>ENTRYGO / ACCOUNT IDENTITY</span><i aria-hidden="true"></i><i aria-hidden="true"></i></div><div class="op-hero-body"><div class="op-avatar" id="opAvatar">${esc(initials)}</div><div class="op-identity"><p class="orbit-kicker">ORGANISER ACCOUNT ${demo?"· DEMO":""}</p><h2 id="opName">${esc(p.name||"Your organiser profile")}</h2><p>${esc(p.email||"Email unavailable")}</p><span id="opOrg">${esc(p.organisation||"Add your organisation")}</span></div><a href="#" class="orbit-btn">All events ↗</a></div></section><div class="op-grid"><section id="opPersonal" class="orbit-panel op-panel"><div class="op-mini-progress"><span id="opCompletionLabel">Profile setup</span><progress id="opProgress" max="4" value="0" aria-label="Saved profile completeness"></progress><strong id="opPercent">0%</strong><span id="opCompletionHint" class="sr"></span></div><h2>Profile details</h2><p class="op-muted">Edit your organiser information.</p><form id="opForm" novalidate>${field("Display name","full_name",p.name,80,"Your full name")}${field("Organisation / institution","organisation",p.organisation,100,"Your organisation")}${field("Website","website",p.website,200,"https://example.com")}<label class="op-field"><span>About you <small id="opCount">${p.bio.length}/240</small></span><textarea class="input" name="bio" maxlength="240" rows="4" placeholder="Tell us about your work">${esc(p.bio)}</textarea></label><p id="opError" role="alert" class="op-error" hidden></p><p id="opStatus" role="status" class="op-status"></p><div class="op-actions"><span id="opDirty" role="status">No unsaved changes</span><button type="button" class="orbit-btn" id="opReset">Reset changes</button><button type="submit" class="orbit-btn orbit-primary" id="opSave">Save profile</button></div></form></section><aside class="op-side"><section id="opSecurity" class="orbit-panel op-panel"><h2>Account details</h2><dl class="op-details"><dt>Email address</dt><dd>${esc(p.email||"Unavailable")}</dd><dt>Account type</dt><dd>${demo?"Local demo":"Signed-in organiser"}</dd><dt>Sign-in provider</dt><dd>${esc(demo?"Demo":String(user?.app_metadata?.provider||"Account authentication"))}</dd><dt>Email confirmation</dt><dd>${demo?"Not applicable":user?.email_confirmed_at?"Confirmed":"Not confirmed"}</dd></dl><p class="op-muted">Managed by your sign-in provider.</p><button class="orbit-btn op-signout" id="opSignout" type="button">Sign out</button></section><section id="opActivity" class="orbit-panel op-panel"><h2>Event activity</h2><div id="opStats" class="op-stats" aria-live="polite">Loading event activity…</div><a href="#" class="orbit-btn">View all events ↗</a></section></aside></div></main></div>`;
  const form=view.querySelector("#opForm"),btn=view.querySelector("#opSave"),err=view.querySelector("#opError"),status=view.querySelector("#opStatus");
  const active=()=>routeCurrent(version)&&form.isConnected;
  const get=k=>form.elements.namedItem(k);
  let original={full_name:p.name,organisation:p.organisation,website:p.website,bio:p.bio},saving=false;
  const values=()=>Object.fromEntries(Object.keys(original).map(k=>[k,get(k).value.trim()]));
  const refresh=()=>{const v=values();const count=Object.values(original).filter(Boolean).length;view.querySelector("#opProgress").value=count;view.querySelector("#opPercent").textContent=count*25+"%";view.querySelector("#opCompletionLabel").textContent=count===4?"Profile complete":"Complete your profile";view.querySelector("#opCompletionHint").textContent=count+" of 4 optional details saved";view.querySelector("#opDirty").textContent=Object.keys(v).some(k=>v[k]!==original[k])?"Unsaved changes":"All changes saved";view.querySelector("#opCount").textContent=get("bio").value.length+"/240";btn.disabled=saving||Object.keys(v).every(k=>v[k]===original[k]);};
  form.addEventListener("input",()=>{err.hidden=true;status.textContent="";refresh();});
  view.querySelector("#opReset").addEventListener("click",()=>{if(saving)return;for(const k of Object.keys(original))get(k).value=original[k];err.hidden=true;status.textContent="";refresh();});
  view.querySelector("#opSignout").addEventListener("click",()=>roleEl.querySelector("#signout")?.click());
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(saving)return;err.hidden=true;status.textContent="";
    const v=values(),website=organiserWebsite(v.website);
    if(v.website&&!website){err.textContent="Enter a valid HTTPS website URL.";err.hidden=false;get("website").focus();return;}
    if(v.full_name.length>80||v.organisation.length>100||v.bio.length>240||v.website.length>200){err.textContent="One of the fields exceeds its character limit.";err.hidden=false;return;}
    v.website=website;saving=true;btn.disabled=true;btn.textContent="Saving…";
    try{
      if(demo){localStorage.setItem("eg_demo_profile",JSON.stringify(v));}
      else{if(!sb)throw Error("Authentication unavailable");const {data,error}=await sb.auth.updateUser({data:v});if(error)throw error;if(data?.user&&session?.user?.id===data.user.id)session={...session,user:data.user};}
      if(!active())return;original={...v};for(const k of Object.keys(v))get(k).value=v[k];view.querySelector("#opName").textContent=v.full_name||"Your organiser profile";view.querySelector("#opOrg").textContent=v.organisation||"Add your organisation";view.querySelector("#opAvatar").textContent=(v.full_name||p.email||"O").split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();status.textContent=demo?"Profile saved on this device.":"Profile saved.";toast("Profile saved");
    }catch(e){if(active()){err.textContent=e?.message||"Unable to save profile.";err.hidden=false;}}
    finally{saving=false;if(active()){btn.textContent="Save profile";refresh();}}
  });
  view.querySelectorAll("[data-op-target]").forEach(b=>b.addEventListener("click",()=>view.querySelector("#"+b.dataset.opTarget)?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})));
  refresh();
  try{
    let events,passes=0,checked=0;
    if(demo){events=localBackend.getEvents();for(const ev of events){passes+=localBackend.getPasses(ev.id).length;checked+=new Set(localBackend.getScans(ev.id).filter(x=>x.accepted).map(x=>x.pass_id)).size;}}
    else{const {data,error}=await sb.from("gp_events").select("id,gp_passes(count),gp_scans(count)").eq("gp_scans.is_first",true);if(error)throw error;events=data||[];for(const ev of events){passes+=Number(ev.gp_passes?.[0]?.count||0);checked+=Number(ev.gp_scans?.[0]?.count||0);}}
    if(active())view.querySelector("#opStats").innerHTML=[["Events",events.length],["Issued passes",passes],["Checked in",checked]].map(([l,v])=>orbitMetric(l,v)).join("");
  }catch{if(active())view.querySelector("#opStats").textContent="Event activity is unavailable. Your profile can still be edited.";}
}

function route() {
  const version = ++routeVersion;
  stopLive();clearInterval(accessTimer);accessTimer=null;eventAccess=null;
  organiserMilestones.clear();
  delete view.dataset.event;
  delete view.dataset.screen;
  const h = location.hash || "";
  if (/access_token|error_description|refresh_token/.test(h)) return; // the SDK is still reading a sign-in link
  if (route.last !== undefined && route.last !== h) window.scrollTo(0, 0);
  route.last = h;
  if (!session) { if (invitationRoute.test(h)||/^#\/e\/[a-zA-Z0-9-]{1,80}(\/edit|\/passes|\/duplicate|\/sessions|\/registrations(?:\/review)?|\/team|\/pass-types|\/schools)?$/.test(h)) { try { sessionStorage.setItem("eg_return_route",h); } catch {} } return signInView(); }
  document.body.classList.remove("eg-public");
  document.querySelector(".orbit-nav-links a:first-child span").textContent = "Workspace";
  const emailStr = session?.user?.email || "organiser";
  const userInit = (emailStr[0] || "O").toUpperCase();
  const isDemo = localBackend.isDemoSession();
  roleEl.innerHTML = `<details class="orbit-account"><summary aria-label="Account menu"><span class="orbit-avatar">${esc(userInit)}</span><span class="orbit-account-name">Account</span><span aria-hidden="true">⌄</span></summary><div class="orbit-account-menu"><p class="orbit-kicker">SIGNED IN ${isDemo ? "· DEMO" : ""}</p><p class="orbit-email">${esc(emailStr)}</p><a href="#/profile">My profile ↗</a><a href="admin.html">Global admin ↗</a><a href="#/invitations">Team invitations ↗</a><a href="#/new">Create event ↗</a><button type="button" id="signout">Sign out</button></div></details>`;
  roleEl.querySelector("#signout").addEventListener("click", async () => {
    localBackend.setDemoSession(false);
    if (sb) await sb.auth.signOut();
    session = null;
    try { sessionStorage.removeItem("eg_return_route"); } catch {}
    if (location.hash) location.hash = ""; else route();
  });
  const m = h.match(/^#\/e\/([a-zA-Z0-9-]{1,80})(\/edit|\/passes|\/duplicate|\/sessions|\/registrations(?:\/review)?|\/team|\/pass-types|\/schools)?$/);
  const validId = m && (isDemo || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(m[1]));
  const run = async () => {
    if (h === "#/profile") return organiserProfile(version);
    if (h === "#/new") return eventForm(null, version);
    if (invitationRoute.test(h)) return teamView(null,version,h.match(invitationRoute)[1]||null);
    if (validId) {
      if(isDemo)eventAccess={role:"owner"};else{
        view.innerHTML='<section class="orbit-loading" role="status">Checking event permissions…</section>';
        const access=await sb.rpc("gp_team_context",{p_event:m[1]});
        if(!routeCurrent(version))return;
        if(access.error||!Object.hasOwn(ROLE_LABELS,access.data?.role))return fail(access.error||new Error("Event unavailable. Apply the role-based access migration."));
        eventAccess=access.data;
        let checking=false;accessTimer=setInterval(async()=>{if(checking||!routeCurrent(version)||document.hidden)return;checking=true;try{const r=await sb.rpc("gp_team_access_state",{p_event:m[1]});if(!routeCurrent(version))return;if(r.error?.code==="42501"||(!r.error&&r.data?.role!==eventAccess?.role))return route();if(!r.error&&r.data?.gate_code!==eventAccess?.gate_code){if(view.dataset.screen==="event"||view.dataset.screen==="restricted")return route();eventAccess.gate_code=r.data?.gate_code||null;}}catch{}finally{checking=false;}},10000);
      }
      const permission=({"/edit":"settings","/duplicate":"settings","/passes":"passes","/sessions":"programme","/registrations":"registrations","/registrations/review":"registrations","/team":"team","/pass-types":"read","/schools":"registrations"})[m[2]];
      if(permission&&!canEvent(permission))return restrictedEventView(m[1],true);
      if(!m[2]&&!canEvent("passes"))return restrictedEventView(m[1],false);
      if (m[2] === "/edit") return eventForm(m[1], version);
      if (m[2] === "/duplicate") return eventForm(null, version, m[1]);
      if (m[2] === "/passes") return passManagementView(m[1], version);
      if (m[2] === "/sessions") return sessionsView(m[1],version);
      if (m[2] === "/team") return teamView(m[1],version);
      if (m[2] === "/schools") return schoolRegistrationsView(m[1],version);
       if (m[2] === "/pass-types") return passTypesView(m[1],version);
      if (m[2] === "/registrations") return registrationView(m[1],version);
      if (m[2] === "/registrations/review") return registrationView(m[1],version,true);
      return eventView(m[1], version);
    }
    return listView(version);
  };
  return Promise.resolve().then(run).catch(error=>{if(routeCurrent(version))fail(error);});
}

function fail(e) {
  const msg = e?.message || String(e);
  const isOffline = !navigator.onLine || /network|failed to fetch|load failed/i.test(msg);
  const isPaused = /5\d\d|540|paused/i.test(msg);
  
  const title = isOffline ? "No connection" : isPaused ? "Project paused in Supabase" : "Something went wrong";
  const desc = isOffline 
    ? "Check your internet connection and try again." 
    : isPaused 
    ? "The database is asleep (free Supabase projects pause after a week idle). Restore it from your Supabase dashboard." 
    : esc(msg);

  view.innerHTML = `
    <section class="empty" role="alert" style="max-width:480px;margin:32px auto;text-align:center;padding:28px 20px;background:rgba(15,23,42,0.8);border:1px solid rgba(244,63,94,0.3);border-radius:18px">
      <div style="font-size:36px;margin-bottom:12px">${isOffline ? "📡" : isPaused ? "💤" : "⚠️"}</div>
      <h3 style="color:#FDA4AF;font-size:22px;margin:0 0 8px">${title}</h3>
      <p class="sub" style="color:#94A3B8;font-size:14px;line-height:1.5;margin:0 0 18px">${desc}</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
        <button class="btn small" type="button" onclick="location.reload()" style="background:#0284C7;color:#fff">${I.refresh}Try again</button>
        ${isPaused ? `<a class="btn small" href="https://supabase.com/dashboard" target="_blank" rel="noopener" style="background:#1E293B;color:#F8FAFC">Supabase Dashboard ${I.open}</a>` : ""}
      </div>
    </section>`;
}

// ─────────────────────────────────────────────── sign in

function signInView(errMsg = "") {
  document.body.classList.add("eg-public");
  document.querySelector(".orbit-nav-links a:first-child span").textContent = "Home";
  roleEl.innerHTML = '<button type="button" class="eg-nav-cta" id="egNavLogin">Sign in <span aria-hidden="true">↗</span></button>';
  document.title = "EntryGo · Free QR passes for your club event";
  view.innerHTML = `
  <div class="orbit-landing orbit-landing-v2">
    <section class="orbit-hero orbit-hero-v2">
      <div class="orbit-hero-copy"><p class="orbit-kicker"><i></i> EVENT ACCESS, SIMPLIFIED</p><h1>Great events.<br>Seamless <em>entry.</em></h1><p>From registration to the front gate. Issue unique QR passes, manage attendees and verify admission in one connected workspace.</p><div class="orbit-actions"><button type="button" id="egGetStarted" class="orbit-btn orbit-primary">Get started <span>↗</span></button><a href="gate/" class="orbit-btn">Open scanner <span>→</span></a></div><small>No app installation required. Gate staff join with a code.</small></div>
      <div class="orbit-hero-art" aria-label="Illustration of the EntryGo ticket and gate workflow"><div class="orbit-art-grid"></div><div class="orbit-art-ring ring-one"></div><div class="orbit-art-ring ring-two"></div><div class="orbit-art-label"><span>ENTRYGO / EXPERIENCE</span><span>PRODUCT PREVIEW</span></div><div class="orbit-art-ticket"><p>ENTRYGO / ACCESS</p><strong>ALL<br>ACCESS.</strong><div class="orbit-art-perf"></div><small>ILLUSTRATIVE PASS</small><div class="orbit-art-bars"></div></div><div class="orbit-art-result"><span>✓</span><div><b>Entry accepted</b><small>Sample scanner result</small></div></div><div class="orbit-art-caption">One pass. One arrival.</div></div>
    </section>
    <div class="orbit-trust"><span>BUILT FOR</span><b>College festivals</b><b>Hackathons</b><b>Conferences</b><b>Live events</b></div>
    <section class="orbit-flow"><div class="orbit-section-title"><p class="orbit-kicker">HOW IT WORKS</p><h2>Three steps. One workflow.</h2></div><div class="orbit-flow-grid"><article><span>01 / ORGANISE</span><h3>Create your event.</h3><p>Set your schedule and import attendee registrations.</p></article><article><span>02 / ISSUE</span><h3>Send individual passes.</h3><p>Generate unique links and share them with attendees.</p></article><article><span>03 / ADMIT</span><h3>Scan at the entrance.</h3><p>Check admission and identify repeat scans across gates.</p></article></div></section>
    <section class="orbit-auth-section"><div><p class="orbit-kicker">YOUR NEXT EVENT</p><h2>Ready when<br>you are.</h2><p>Start with your guest list. We'll bring the entry workflow together.</p></div><div class="hero-auth-console studio-auth" id="egAuth" tabindex="-1"><p class="studio-eyebrow">ORGANISER WORKSPACE</p><h3>Sign in to EntryGo</h3><p class="studio-muted">${invitationRoute.test(location.hash)?"Sign in with the verified email address that received your team invitation. You can then review and accept it.":"Create events and manage digital passes."}</p><p class="err" id="sErr" role="alert" ${errMsg ? "" : "hidden"}>${esc(errMsg)}</p>
        ${(!sb || cfg.googleSignIn !== false) ? `<button class="google-auth-btn" type="button" id="google"><span class="gdisc">${sb ? I.google : I.arrow}</span><span>${sb ? "Continue with Google" : "Open local demo"}</span></button>` : ""}
        ${sb && cfg.emailSignIn ? `<form id="signin" class="stack" novalidate><label for="email">Email address</label><input class="input" type="email" id="email" placeholder="you@example.com" autocomplete="email" required><button class="btn" type="submit" id="sendBtn"><span class="label">Send sign-in link</span></button></form>` : ""}
        ${sb && cfg.googleSignIn === false && !cfg.emailSignIn ? '<p class="err">Sign-in methods are disabled. Contact your administrator.</p>' : ""}
        <p class="studio-muted">${sb ? "Gate staff can join without an organiser account." : "Local demo only. Do not use demo data for real admission."}</p></div></section>
    <section class="orbit-questions"><h2>Good to know.</h2><div><details><summary>Do gate staff need an account?</summary><p>No. They join using the event's gate code.</p></details><details><summary>Can a pass be used more than once?</summary><p>Production admission is checked at the gate. A pass is accepted once; keep your link private.</p></details><details><summary>Does scanning work offline?</summary><p>Production gate verification requires a server connection.</p></details></div></section>
  </div>`;
  const goAuth = () => { const el = view.querySelector("#egAuth"); el.focus({preventScroll:true}); el.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"}); };
  view.querySelector("#egGetStarted").addEventListener("click",goAuth);
  roleEl.querySelector("#egNavLogin").addEventListener("click",goAuth);
  if(invitationRoute.test(location.hash))goAuth();
  const redirectTarget = location.hostname === "localhost" || location.hostname === "127.0.0.1"
    ? location.origin + location.pathname
    : "https://entrygo.live/";

  const form = view.querySelector("#signin"), err = view.querySelector("#sErr"), btn = view.querySelector("#sendBtn");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = view.querySelector("#email").value.trim();
    if (!isEmail(email)) { err.textContent = "That email doesn't look right."; err.hidden = false; return; }
    store.set("gp.email", email);
    btn.disabled = true; btn.querySelector(".label").textContent = "Sending…";
    if (localBackend.isDemoSession() || !sb) {
      setTimeout(() => {
        btn.disabled = false;
        checkInbox(email);
      }, 500);
      return;
    }
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTarget, shouldCreateUser: true } });
    btn.disabled = false; btn.querySelector(".label").textContent = "Send sign-in link";
    if (error) {
      err.textContent = /rate|too many|seconds/i.test(error.message)
        ? `Too many sign-in emails right now. Use Google, or wait a few minutes and try again.`
        : error.message;
      err.hidden = false;
      return;
    }
    checkInbox(email);
  });
  view.querySelector("#google")?.addEventListener("click", async () => {
    if (localBackend.isDemoSession() || !sb) {
      localBackend.setDemoSession(true);
      session = { user: { email: "demo.organiser@college.edu" } };
      route();
      return;
    }
    const google = view.querySelector("#google");
    google.disabled = true;
    try {
      const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTarget } });
      if (error) throw error;
    } catch (e) { err.textContent = e.message || "Unable to sign in. Try again."; err.hidden = false; }
    finally { google.disabled = false; }
  });
}

function checkInbox(email) {
  view.innerHTML = `
    <section class="stack narrow" style="max-width:440px;margin:30px auto;text-align:center;padding:24px;background:rgba(15,23,42,0.85);border:1px solid rgba(56,189,248,0.3);border-radius:18px">
      <div style="font-size:36px;margin-bottom:12px">✉️</div>
      <h3 style="color:#F8FAFC;font-size:22px;margin:0 0 8px">Check your inbox</h3>
      <p class="sub" style="color:#38BDF8;font-size:14px;margin:0 0 10px">We sent a sign-in link to <b>${esc(email)}</b>.</p>
      <p class="fine" style="color:#94A3B8;line-height:1.45;margin:0 0 20px">Open it on this device to sign in. It works once and expires in an hour.</p>
      <button class="btn small" type="button" id="again" style="background:#1E293B;color:#F8FAFC">${I.back}Use a different email</button>
    </section>`;
  view.querySelector("#again").addEventListener("click", () => signInView());
}

// ─────────────────────────────────────────────── events list

async function listView(version = routeVersion) {
  document.title = "Your events · EntryGo";
  view.innerHTML = `<div class="skeleton" style="height:220px"></div>`;
  let data = [];
  if (localBackend.isDemoSession() || !sb) {
    const evs = localBackend.getEvents();
    data = evs.map(e => {
      const passes = localBackend.getPasses(e.id);
      const scans = localBackend.getScans(e.id).filter(s => s.accepted);
      return {
        ...e,
        gp_passes: [{ count: passes.length }],
        gp_scans: [{ count: new Set(scans.map(s => s.pass_id)).size }]
      };
    });
  } else {
    const res = await sb.from("gp_events")
      .select(EVENT_COLUMNS+",gp_passes(count),gp_scans(count)")
      .eq("gp_scans.is_first", true)
      .order("starts_at", { ascending: false });
    if (!routeCurrent(version)) return;
    if (res.error) return fail(res.error);
    const roles=await sb.rpc("gp_team_my_roles");
    if(!routeCurrent(version))return;
    if(roles.error)return fail(roles.error);
    data=(res.data||[]).map(e=>({...e,team_role:roles.data?.[e.id]})).filter(e=>Object.hasOwn(ROLE_LABELS,e.team_role));
  }
  if (!routeCurrent(version)) return;
  const counts = e => ({total:Number(e.gp_passes?.[0]?.count || 0),checked:Number(e.gp_scans?.[0]?.count || 0)});
  const total = data.reduce((n,e)=>n+counts(e).total,0), checked = data.reduce((n,e)=>n+counts(e).checked,0);
  const stats = [["Events",data.length],["Accessible passes",total],["Accessible check-ins",checked],["Admission rate",total?Math.round(100*checked/total)+"%":"—"]];
  view.innerHTML = `<div class="orbit-workspace orbit-home-workspace home-command-v3"><aside class="orbit-sidebar"><p class="orbit-kicker">WORKSPACE</p><a href="#" aria-current="page">Overview</a><a href="#/new">Create event</a><a href="#/profile">My profile</a><a href="#/invitations">Team invitations</a><a href="gate/">Gate scanner ↗</a><a href="mailto:entrygo@shahdhairyah.in">Support ↗</a></aside><div class="orbit-work-main orbit-home-main home-main-v3"><div class="orbit-page-head orbit-home-head"><div><p class="orbit-kicker">ENTRYGO / ORGANISER COMMAND CENTRE</p><h1>Your command centre<span>.</span></h1><p>One clear view of every event, credential and admission.</p></div><a class="orbit-btn orbit-primary" href="#/new">+ Create event</a></div><nav class="orbit-home-quick" aria-label="Quick workspace actions"><a class="orbit-home-action orbit-home-action-primary" href="#/new"><span>01 / CREATE</span><strong>New event</strong><small>Build a new event workspace</small><b aria-hidden="true">↗</b></a><a class="orbit-home-action" href="#/invitations"><span>02 / COLLABORATE</span><strong>Invitations</strong><small>Review team access requests</small><b aria-hidden="true">↗</b></a><a class="orbit-home-action" href="#/profile"><span>03 / ACCOUNT</span><strong>My profile</strong><small>Manage organiser details</small><b aria-hidden="true">↗</b></a><a class="orbit-home-action" href="gate/"><span>04 / ADMISSION</span><strong>Gate scanner</strong><small>Open the check-in workspace</small><b aria-hidden="true">↗</b></a></nav><div class="orbit-kpis">${stats.map(([label,value])=>orbitMetric(label,value)).join("")}</div><section class="orbit-panel"><div class="orbit-panel-title"><div><p class="orbit-kicker">EVENT LIBRARY</p><h2>All events <span id="orbitEventCount" aria-live="polite" aria-atomic="true">${data.length}</span></h2></div><div class="orbit-event-filters"><input id="orbitEventSearch" type="search" placeholder="Search events" aria-label="Search events"><select id="orbitEventStatus" aria-label="Filter event lifecycle"><option value="all">All statuses</option>${["draft","upcoming","ongoing","completed","archived"].map(x=>`<option value="${x}">${x[0].toUpperCase()+x.slice(1)}</option>`).join("")}</select><select id="orbitEventSort" aria-label="Sort events"><option value="recent">Latest event date</option><option value="old">Earliest event date</option><option value="name">Name A–Z</option></select><button type="button" class="orbit-btn" id="orbitEventReset">Reset filters</button></div></div><div id="orbitEventGrid" class="orbit-event-grid"></div></section></div></div>`;
  const render = () => {
    const q=view.querySelector("#orbitEventSearch").value.trim().toLowerCase(), sort=view.querySelector("#orbitEventSort").value;
    const status=view.querySelector("#orbitEventStatus").value;
    const items=data.filter(e=>(status==="all"||eventLifecycle(e)===status)&&[e.name,e.club,e.venue].some(v=>String(v||"").toLowerCase().includes(q))).sort((a,b)=>sort==="name"?String(a.name).localeCompare(String(b.name)):sort==="old"?new Date(a.starts_at)-new Date(b.starts_at):new Date(b.starts_at)-new Date(a.starts_at));
    view.querySelector("#orbitEventCount").textContent=items.length;
    view.querySelector("#orbitEventReset").disabled=!q&&status==="all"&&sort==="recent";
    view.querySelector("#orbitEventGrid").innerHTML=items.map(e=>{const {total,checked}=counts(e);const pct=total?Math.min(100,Math.round(100*checked/total)):0;return `<a class="orbit-event-card" href="#/e/${esc(e.id)}"><div class="orbit-card-art" style="background-image:url('${artUrl(e.art,true)}')"><span class="lc-status lc-${eventLifecycle(e)}">${esc(eventLifecycle(e))}</span></div><div class="orbit-card-body"><p class="orbit-kicker">${esc(e.club||"EVENT WORKSPACE")} · ${esc((ROLE_LABELS[e.team_role]||"Owner").toUpperCase())}</p><h3>${esc(e.name)}</h3><p>${esc(eventSchedule(e))}${e.venue?" · "+esc(e.venue):""}</p>${localBackend.isDemoSession()||canEvent("passes",e.team_role)?`<div class="orbit-card-progress"><span>Checked in</span><b>${checked} / ${total}</b></div><progress max="100" value="${pct}" aria-label="Admission progress"></progress>`:`<p class="orbit-kicker">Scoped access · Open workspace</p>`}<div class="orbit-card-bottom">Open dashboard <span>↗</span></div></div></a>`;}).join("") || `<div class="orbit-empty"><h3>${data.length?"No matching events":"Create your first event."}</h3><p>${data.length?"Try another search.":"Create an event, then issue your first digital pass."}</p>${data.length?"":'<a class="orbit-btn orbit-primary" href="#/new">Create event ↗</a>'}</div>`;
  };
  view.querySelector("#orbitEventSearch").addEventListener("input",render);
  view.querySelector("#orbitEventSort").addEventListener("change",render);
  view.querySelector("#orbitEventStatus").addEventListener("change",render);
  view.querySelector("#orbitEventReset").addEventListener("click",()=>{view.querySelector("#orbitEventSearch").value="";view.querySelector("#orbitEventStatus").value="all";view.querySelector("#orbitEventSort").value="recent";render();view.querySelector("#orbitEventSearch").focus();});
  render();
}
function orbitMetric(label,value,id="") { return `<div class="orbit-metric"><span>${esc(label)}</span><strong ${id?'id="'+id+'"':""}>${esc(String(value))}</strong></div>`; }
function orbitEventNav(id,screen) {
  const links=[["event","","Overview",null],["passes","/passes","Passes & attendees","passes"],["pass-types","/pass-types","Pass type studio","read"],["sessions","/sessions","Sessions & agenda","programme"],["registrations","/registrations","Public registration","registrations"],["team","/team","Team & access","team"],["schools","/schools","School registrations","registrations"],["edit","/edit","Event settings","settings"]];
  return '<aside class="orbit-sidebar"><p class="orbit-kicker">EVENT WORKSPACE · '+esc(ROLE_LABELS[eventAccess?.role]||"Owner")+'</p><a href="#">← All events</a>'+links.filter(x=>!x[3]||canEvent(x[3])).map(([key,path,label])=>'<a href="#/e/'+esc(id)+path+'" '+((screen===key||key==="registrations"&&screen==="registration-review")?'aria-current="page"':'')+'>'+esc(label)+'</a>').join("")+'<a href="mailto:entrygo@shahdhairyah.in">Support ↗</a></aside>';
}
function restrictedEventView(id,denied){
  const ctx=eventAccess||{},counts=ctx.counts||{};
  view.dataset.event=id;view.dataset.screen="restricted";
  document.title=(ctx.name||"Event")+" · EntryGo";
  view.innerHTML='<div class="orbit-workspace">'+orbitEventNav(id,"event")+'<main class="orbit-work-main tm-studio"><header class="tm-hero"><div><a class="pm-back" href="#">← All events</a><p class="tm-kicker">'+esc(ROLE_LABELS[ctx.role]||"Restricted access")+'</p><h1>'+esc(ctx.name||"Event")+'<span>.</span></h1><p>'+esc(eventSchedule(ctx))+' · '+esc(ctx.venue||"Venue not specified")+'</p></div><button class="orbit-btn" id="scopedRefresh">Refresh</button></header>'+(denied?'<p class="tm-error" role="alert">Your assigned role cannot open that page.</p>':"")+'<div class="orbit-kpis">'+[["Issued passes",counts.total??"—"],["Checked in",counts.checked??"—"],["Duplicate scans",counts.bounced??"—"]].map(([k,v])=>orbitMetric(k,v)).join("")+'</div><section class="orbit-panel tm-panel"><p class="tm-kicker">YOUR PERMISSIONS</p><h2>'+esc(ROLE_LABELS[ctx.role]||"Restricted role")+'</h2><p>'+(ctx.role==="viewer"?"Read-only event summary and aggregate attendance. Individual attendee data and gate credentials are not available.":ctx.role==="programme-manager"?"Manage the programme and session schedules. Registration and pass data are restricted.":ctx.role==="gate-operator"?"Open the gate scanner to admit attendees. Full registration and pass records are restricted.":"Use the permitted sections in the event navigation.")+'</p><div class="tm-actions">'+(canEvent("programme")?'<a class="orbit-btn orbit-primary" href="#/e/'+esc(id)+'/sessions">Manage sessions ↗</a>':"")+(canEvent("registrations")?'<a class="orbit-btn orbit-primary" href="#/e/'+esc(id)+'/registrations">Manage registrations ↗</a>':"")+(canEvent("gate")&&ctx.gate_code?'<a class="orbit-btn orbit-primary" href="'+esc(gateUrl(ctx.gate_code))+'" target="_blank" rel="noopener noreferrer">Open gate scanner ↗</a>':"")+'</div></section></main></div>';
  view.querySelector("#scopedRefresh").onclick=()=>route();
}
function orbitCounts(state) { const t=state.passes.length,c=state.passes.filter(p=>state.first.has(p.id)).length; return [t,c,Math.max(0,t-c),t?Math.round(100*c/t)+"%":"—"]; }
function updateOrbitMetrics(state) {
  if (view.dataset.event!==state.ev.id) return;
  renderCapacity(state);
  const milestone = observeMilestone(organiserMilestones, state.ev.id, state.first.size);
  if (milestone) celebrateMilestone(view.querySelector("#organiserMilestone"), milestone);
  orbitCounts(state).forEach((v,i)=>{const e=view.querySelector("#orbitMetric"+i);if(e)e.textContent=v;});
  const count=view.querySelector("#pcount");if(count)count.textContent=plural(state.passes.length,"pass","passes");
  const gate=view.querySelector("#orbitOpenGate");if(gate){if(state.ev.gate_code){gate.href=gateUrl(state.ev.gate_code);gate.removeAttribute("aria-disabled");}else{gate.removeAttribute("href");gate.setAttribute("aria-disabled","true");}}
  const bar=view.querySelector("#eoProgress");if(bar)bar.style.width=(state.passes.length?100*state.passes.filter(p=>state.first.has(p.id)).length/state.passes.length:0)+"%";
}
// ─────────────────────────────────────────────── create / edit event

async function teamView(id,version=routeVersion,inviteId=null){
  const active=()=>routeCurrent(version);
  if(id)view.dataset.event=id;view.dataset.screen=id?"team":"invitations";
  view.innerHTML='<div class="orbit-workspace">'+(id?orbitEventNav(id,"team"):'<aside class="orbit-sidebar"><p class="orbit-kicker">WORKSPACE</p><a href="#">← All events</a><a href="#/invitations" aria-current="page">Team invitations</a></aside>')+'<main class="orbit-work-main" id="teamStudio"><section class="orbit-panel" role="status">Loading team workspace…</section></main></div>';
  const root=view.querySelector("#teamStudio");
  if(localBackend.isDemoSession()||!sb){root.innerHTML='<section class="orbit-panel"><h2>Collaboration requires a real account</h2><p>Sign in with a verified email to invite or join organisers.</p></section>';return;}
  const cleanup=await mountTeamStudio({root,sb,id,active,esc,toast,copyText,inviteId});
  if(active())registrationCleanup=cleanup;else cleanup?.();
}

async function schoolRegistrationsView(id,version=routeVersion){
 const active=()=>routeCurrent(version);view.dataset.event=id;view.dataset.screen="schools";
 view.innerHTML='<div class="orbit-workspace">'+orbitEventNav(id,"schools")+'<main class="orbit-work-main" id="schoolRegistrations"><section class="orbit-panel">Loading private school registrations…</section></main></div>';
 const root=view.querySelector("#schoolRegistrations");
 if(localBackend.isDemoSession()||!sb){root.innerHTML='<section class="orbit-panel"><h2>Private school registrations require a real event account</h2><p>Only authorised event team accounts can manage confidential student information.</p></section>';return;}
 const cleanup=await mountSchoolRegistrations({root,sb,id,active,toast,copyText});
 if(active())registrationCleanup=cleanup;else cleanup?.();
}

async function registrationView(id,version=routeVersion,review=false){
  const active=()=>routeCurrent(version);
  view.dataset.event=id;view.dataset.screen=review?"registration-review":"registrations";
  view.innerHTML='<div class="orbit-workspace">'+orbitEventNav(id,"registrations")+'<main class="orbit-work-main" id="registrationAdmin"><section class="orbit-panel sc-capacity" role="status">Loading registration workspace…</section></main></div>';
  const root=view.querySelector("#registrationAdmin");
  if(localBackend.isDemoSession()||!sb){root.innerHTML='<section class="orbit-panel sc-capacity"><h2>Public registration requires Supabase</h2><p>Sign in to a real organiser account to publish forms and review live registrations. Demo mode never creates public applications.</p></section>';return;}
  const cleanup=await (review?mountRegistrationReview:mountRegistrationAdmin)({root,sb,id,active,esc,toast,eventSchedule,canPrice:canEvent("administer")});
  if(active())registrationCleanup=cleanup;else cleanup?.();
}
function parseEventCapacity(raw){
  if(String(raw).trim()==="")return null;
  const n=Number(raw);return Number.isInteger(n)&&n>=1&&n<=1000000?n:NaN;
}
function capacityRemaining(state){return state.ev.max_attendees==null?Infinity:Math.max(0,Number(state.ev.max_attendees)-state.passes.length-Number(state.paymentSummary?.reserved_count||0));}
function renderCapacity(state){
  const el=view.querySelector("#eventCapacity");if(!el)return;
  if(state.ev.max_attendees===undefined&&sb&&!localBackend.isDemoSession()){el.innerHTML='<p class="eo-overline">REGISTRATION CAPACITY</p><h3>Database upgrade required</h3><p>Apply the sessions and capacity SQL migration to configure limits.</p>';return;}
  const max=state.ev.max_attendees,reserved=Number(state.paymentSummary?.reserved_count||0),used=state.passes.length+reserved,left=capacityRemaining(state);
  el.innerHTML='<div class="sc-cap-head"><div><p class="eo-overline">REGISTRATION CAPACITY</p><h3>'+ (max==null?"Unlimited":used.toLocaleString()+" / "+Number(max).toLocaleString())+'</h3><p>'+state.passes.length.toLocaleString()+' issued · '+reserved.toLocaleString()+' reserved · '+(max==null?"No limit":left.toLocaleString()+" remaining")+'</p></div>'+(canEvent("settings")?'<a class="orbit-btn" href="#/e/'+esc(state.ev.id)+'/edit">Edit limit</a>':"")+'</div>'+(max==null?"":'<div class="sc-track" role="progressbar" aria-label="Issued and reserved seat capacity" aria-valuemin="0" aria-valuemax="'+Number(max)+'" aria-valuenow="'+Math.min(used,Number(max))+'"><i style="width:'+Math.min(100,100*used/Number(max))+'%"></i></div><p class="ef-hint">'+(left===0?"Capacity reached. New pass issuance is blocked.":"Capacity counts issued passes and approved unpaid reservations, not gate occupancy.")+'</p>');
}
function validateSession(ev,row){
  const start=Date.parse(row.starts_at),end=Date.parse(row.ends_at);
  if(!row.title||row.title.length>120)return "Enter a session title (1–120 characters).";
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return "Choose a valid start and end time.";
  if(start<Date.parse(ev.starts_at)||(ev.ends_at&&end>Date.parse(ev.ends_at)))return "Session must be within the event schedule.";
  if(row.venue.length>120||row.speaker.length>120||row.notes.length>1000)return "A session field is too long.";
  return "";
}
async function sessionsView(id,version=routeVersion){
  const demo=localBackend.isDemoSession();
  const active=()=>routeCurrent(version);
  view.dataset.event=id;view.dataset.screen="sessions";
  view.innerHTML='<div class="orbit-workspace">'+orbitEventNav(id,"sessions")+'<main class="orbit-work-main" id="sessionsStudio"><section class="orbit-panel" role="status">Loading event agenda…</section></main></div>';
  const root=view.querySelector("#sessionsStudio");
  if(!demo&&!sb){root.innerHTML='<section class="orbit-panel"><h2>Session service unavailable</h2><p>Sign in to Supabase or use explicit demo mode.</p></section>';return;}
  const cleanup=await mountSessionsStudio({root,id,demo,sb,localBackend,fetchAll,active,esc,toast,eventSchedule,validateSession,ymd,hm});
  if(active())registrationCleanup=cleanup;else cleanup?.();
}

function nextSaturday() {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return d;
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

function setupDate(date,time){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return null;
  const d=new Date(date+"T"+time);
  return Number.isFinite(d.getTime())&&ymd(d)===date&&hm(d)===time?d:null;
}
function setupLogo(value){
  const raw=String(value||"").trim();
  if(!raw)return "";
  if(/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(raw)&&raw.length<=180000)return raw;
  try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password?u.href:"";}catch{return "";}
}
function setupAccent(v,fallback){return /^#[0-9a-f]{6}$/i.test(v||"")?v:fallback;}
async function eventForm(id=null,version=routeVersion,sourceId=null){
  let ev={name:"",club:"",venue:"",art:0,starts_at:null};
  const loadId=id||sourceId;
  if(loadId){
    if(localBackend.isDemoSession()||!sb){ev=localBackend.getEvent(loadId);if(!ev){if(routeCurrent(version))fail(new Error("Event not found"));return;}}
    else{const {data,error}=await sb.from("gp_events").select(EVENT_COLUMNS).eq("id",loadId).maybeSingle();if(!routeCurrent(version))return;if(error||!data)return fail(error||new Error("Event not found"));ev=data;}
  }
  if(!routeCurrent(version))return;
  if(sourceId)ev={...ev,name:String(ev.name||"Event").slice(0,73)+" (copy)",lifecycle_mode:"draft"};
  const stored=ev.starts_at?new Date(ev.starts_at):null;
  const when=stored&&Number.isFinite(stored.getTime())?stored:(()=>{const d=nextSaturday();d.setHours(18,0,0,0);return d;})();
  const storedEnd=ev.ends_at?new Date(ev.ends_at):null;
  const ending=storedEnd&&Number.isFinite(storedEnd.getTime())?storedEnd:id?null:new Date(when.getTime()+3*3600000);
  let brand={};try{brand=loadId?JSON.parse(localStorage.getItem("gp_brand_"+loadId)||"{}")||{}:{}}catch{}
  const accent=setupAccent(brand.accent||ev.brand_accent,"#25efd1"),accent2=setupAccent(brand.accent2,"#818cf8");
  const selectedArt=ART[Number(ev.art)]?Number(ev.art):0;
  document.title=(id?"Edit event":"Create event")+" · EntryGo";
  view.dataset.screen="setup";if(id)view.dataset.event=id;
  const back=loadId?"#/e/"+esc(loadId):"#";
  const heading=(n,title,desc)=>'<header class="ef-section"><span class="ef-num">'+n+'</span><div><h2>'+title+'</h2><p>'+desc+'</p></div></header>';
  const field=(label,key,placeholder,value,max,required=false)=>'<label class="ef-field"><span>'+label+(required?' <b>*</b>':' <small>Optional</small>')+(key==="name"?'<small id="nameLen"></small>':'')+'</span><input class="input" name="'+key+'" id="in'+key[0].toUpperCase()+key.slice(1)+'" maxlength="'+max+'" '+(required?'required':'')+' placeholder="'+esc(placeholder)+'" value="'+esc(value||"")+'"></label>';
  const templates={hackathon:{name:"Hackathon",art:5,hours:24,a1:"#25efd1",a2:"#818cf8"},conference:{name:"Technology Conference",art:2,hours:8,a1:"#60a5fa",a2:"#818cf8"},college_fest:{name:"College Fest",art:0,hours:48,a1:"#fbbf24",a2:"#fb7185"}};
  const templateKey=Object.hasOwn(templates,ev.event_template)?ev.event_template:"custom";
  const mode=["draft","published","archived"].includes(ev.lifecycle_mode)?ev.lifecycle_mode:(id?"published":"draft");
  const palettes=[["Aurora","#25efd1","#818cf8"],["Royal gold","#fbbf24","#f59e0b"],["Sunset","#fb7185","#f43f5e"],["Emerald","#34d399","#10b981"],["Mono","#e2e8f0","#94a3b8"]];
  view.innerHTML=`<div class="ef-studio ef-studio-v2 orbit-form-shell"><header class="ef-hero ef-hero-v2"><div><a class="ef-back" href="${back}">← ${id?"Event overview":"All events"}</a><p class="ef-kicker">ENTRYGO / EVENT SETUP STUDIO</p><h1>${sourceId?"Duplicate event":id?"Edit event":"Create an event"}<span>.</span></h1><p>${sourceId?"Review copied settings and schedule. Attendees, scans and gate credentials are not copied.":id?"Refine your event details and visual identity.":"Choose a template, schedule your event and publish when ready."}</p></div><div class="ef-hero-mark"><img src="assets/img/logo.png?v=qr-2026" alt="" width="48" height="48"><span>SCAN · CHECK IN · DONE</span></div></header>
  <div class="ef-layout"><form id="evForm" novalidate class="ef-form"><div class="ef-progress"><span id="efReady">0 / 3 required fields</span><div class="ef-track"><i id="efProgress"></i></div><span id="efReadyLabel">In progress</span></div>
  <section class="ef-panel">${heading("01","Event essentials","Tell attendees what they are joining.")}${field("Event name","name","e.g. Annual Technology Summit",ev.name,80,true)}<div class="ef-field"><span>Event template</span><select class="input" id="eventTemplate"><option value="custom">Custom event</option>${Object.entries(templates).map(([key,t])=>`<option value="${key}" ${key===templateKey?"selected":""}>${esc(t.name)}</option>`).join("")}</select><button type="button" class="orbit-btn" id="applyEventTemplate">Apply template defaults</button><small class="ef-hint">Replaces the name, artwork, colours and end time. All fields remain editable.</small></div><label class="ef-field"><span>Lifecycle</span><select id="eventMode" class="input" ${sourceId?"disabled":""}><option value="draft" ${mode==="draft"?"selected":""}>Draft — admission disabled</option><option value="published" ${mode==="published"?"selected":""}>Published — schedule-based status</option>${id?`<option value="archived" ${mode==="archived"?"selected":""}>Archived — admission disabled</option>`:""}</select></label>${field("Host / organisation","club","e.g. Engineering Department",ev.club,80)}</section>
  <section class="ef-panel">${heading("02","Schedule & location","Set the event date, local time and venue.")}<div class="ef-two"><label class="ef-field"><span>Start date <b>*</b></span><input class="input" id="inDate" name="date" type="date" required value="${ymd(when)}"></label><label class="ef-field"><span>Start time <b>*</b></span><input class="input" id="inTime" name="time" type="time" required value="${hm(when)}"></label></div><div class="ef-two"><label class="ef-field"><span>End date</span><input class="input" id="inEndDate" type="date" value="${ending?ymd(ending):""}"></label><label class="ef-field"><span>End time</span><input class="input" id="inEndTime" type="time" value="${ending?hm(ending):""}"></label></div><p class="ef-hint" id="efDuration"></p><p class="ef-hint" id="efTimezone"></p>${field("Venue","venue","e.g. Main Auditorium, Campus A",ev.venue,120)}<label class="ef-field"><span>Maximum attendees <small>Optional</small></span><input class="input" id="inCapacity" type="number" min="1" max="1000000" step="1" value="${esc(String(ev.max_attendees??""))}" placeholder="Unlimited"><small class="ef-hint">Limits issued passes, not simultaneous occupancy. Leave blank for unlimited. Duplicates copy this limit, not the session agenda.</small></label></section>
  <section class="ef-panel">${heading("03","Event artwork","Select a visual theme for your event.")}<fieldset class="ef-art-field"><legend class="ef-hint">Choose an artwork</legend><div class="ef-art" id="artPick">${ART.map((art,i)=>'<label><input type="radio" name="art" value="'+i+'" '+(i===selectedArt?'checked':'')+' aria-label="'+esc(art.name)+'"><img src="'+esc(artUrl(i,true))+'" alt="" loading="lazy" width="240" height="240"><span>'+esc(art.name)+'</span><i aria-hidden="true">✓</i></label>').join("")}</div></fieldset></section>
  <section class="ef-panel">${heading("04","Branding studio","Personalise your local design preview.")}<div class="ef-presets ef-palettes" id="brandPresets">${palettes.map(([l,c1,c2])=>'<button type="button" class="brand-preset-chip" data-a1="'+c1+'" data-a2="'+c2+'" aria-pressed="false"><i style="background:linear-gradient(135deg,'+c1+','+c2+')"></i>'+l+'</button>').join("")}</div><div class="ef-two"><label class="ef-field"><span>Primary colour <small id="efHex1"></small></span><input class="input" type="color" id="brandAccent" name="brandAccent" value="${accent}"></label><label class="ef-field"><span>Secondary colour <small id="efHex2"></small></span><input class="input" type="color" id="brandAccent2" name="brandAccent2" value="${accent2}"></label></div><label class="ef-field"><span>Event logo URL <small>HTTPS</small></span><input class="input" id="brandLogo" name="brandLogo" placeholder="https://example.com/logo.png" autocomplete="off" value="${esc(setupLogo(brand.logo))}"></label><div class="ef-upload"><label class="orbit-btn">Upload logo<input class="sr" type="file" id="brandLogoFile" accept="image/png,image/jpeg,image/webp"></label><button type="button" class="orbit-btn" id="efClearLogo">Remove logo</button><span class="ef-hint" id="efLogoStatus"></span></div><label class="ef-field"><span>Pass tagline <small>Optional</small></span><input class="input" id="brandTagline" name="brandTagline" maxlength="80" value="${esc(String(brand.tagline||ev.brand_tagline||"").slice(0,80))}" placeholder="e.g. Carry your college ID"></label><p class="ef-hint">Brand colours, logo and tagline use the existing browser-local storage. They are not guaranteed to appear on other devices.</p></section>
  ${!id && !localBackend.isDemoSession() && cfg.eventAdminEmail ? `<section class="ef-panel ef-admin-notice"><p class="ef-kicker">TEAM ACCESS</p><p>You stay the owner. EntryGo automatically adds <strong>${esc(cfg.eventAdminEmail)}</strong> as a protected admin with full access, including attendee data, pricing and event deletion. You cannot remove or replace this admin.</p></section>` : ""}
  <footer class="ef-save"><p id="fErr" class="ef-error" role="alert" hidden></p><div><p>Review your event before saving.</p><a href="${back}" class="orbit-btn">Cancel</a><button class="orbit-btn orbit-primary" type="submit" id="saveBtn">${id?"Save changes":"Create event"} →</button></div></footer></form>
  <aside class="ef-preview"><section class="ef-panel"><div class="ef-preview-head"><div><p class="ef-kicker">LIVE DESIGN PREVIEW</p><h2>Attendee experience</h2></div><span class="ef-preview-dot">Preview</span></div><div id="previewCard" class="ef-ticket"><div id="prevArt" class="ef-ticket-art"><div class="ef-ticket-top"><img id="efLogo" src="assets/img/logo.png?v=qr-2026" alt="" referrerpolicy="no-referrer"><span>EVENT ACCESS</span></div><p id="prevClub"></p><h3 id="prevName"></h3><small id="efPrevTag"></small></div><div class="ef-ticket-body"><div><span>DATE &amp; TIME</span><strong id="prevWhen"></strong></div><div><span>VENUE</span><strong id="prevVenue"></strong></div><div class="ef-perf"></div><div class="ef-ticket-entry"><div class="ef-qr-placeholder" aria-label="Non-scannable sample QR"><svg viewBox="0 0 80 80" aria-hidden="true"><g fill="#101925"><path d="M6 6h23v23H6zm45 0h23v23H51zM6 51h23v23H6z"/><path d="M35 7h7v14h-7zm0 28h14v7H35zm16 0h23v7H51zM35 49h7v25h-7zm16 0h7v14h-7zm14 7h9v18h-9z"/></g><g fill="white"><path d="M11 11h13v13H11zm45 0h13v13H56zM11 56h13v13H11z"/></g><g fill="#101925"><path d="M15 15h5v5h-5zm45 0h5v5h-5zM15 60h5v5h-5z"/></g></svg><span>SAMPLE</span></div><div><strong>Scan to enter.</strong><small>Real passes are issued after saving your event.</small></div></div></div></div><p class="ef-hint">Illustrative preview, not a valid credential or an exact attendee-device rendering.</p></section><section class="ef-panel ef-next"><p class="ef-kicker">AFTER YOU SAVE</p><h2>Ready for your next step</h2><div><span>01</span><p><strong>Issue credentials</strong><small>Import a CSV or add a single attendee.</small></p></div><div><span>02</span><p><strong>Prepare gate access</strong><small>Share gate access with authorised staff.</small></p></div><div><span>03</span><p><strong>Track admission</strong><small>Monitor event records in the dashboard.</small></p></div></section></aside></div></div>`;
  const get=x=>view.querySelector("#"+x),form=get("evForm"),err=get("fErr"),btn=get("saveBtn");
  const name=get("inName"),club=get("inClub"),venue=get("inVenue"),date=get("inDate"),time=get("inTime"),c1=get("brandAccent"),c2=get("brandAccent2"),logo=get("brandLogo"),tag=get("brandTagline"),fileInput=get("brandLogoFile"),preview=get("previewCard"),logoImg=get("efLogo");
  const endDate=get("inEndDate"),endTime=get("inEndTime"),template=get("eventTemplate"),modeInput=get("eventMode");
  const defaultLogo="assets/img/logo.png?v=qr-2026";
  let logoSource="",uploading=false,saving=false,uploadVersion=0;
  const active=()=>routeCurrent(version)&&form.isConnected;
  const setError=(message,field)=>{err.textContent=message;err.hidden=!message;if(field){field.setAttribute("aria-invalid","true");field.focus();}};
  get("efTimezone").textContent="Time zone: "+(Intl.DateTimeFormat().resolvedOptions().timeZone||"device local time");
  function sync(){
    const n=name.value.trim(),starts=setupDate(date.value,time.value),count=Number(!!n)+Number(!!date.value)+Number(!!time.value);
    get("prevName").textContent=n||"Your event name";get("prevClub").textContent=club.value.trim()||"Hosted event";get("prevVenue").textContent=venue.value.trim()||"Venue not set";const ends=setupDate(endDate.value,endTime.value);get("prevWhen").textContent=starts?eventSchedule({starts_at:starts.toISOString(),ends_at:ends?.toISOString()}):"Choose date and time";
    get("efDuration").textContent=starts&&ends&&ends>starts?`${Math.floor((ends-starts)/3600000)}h ${Math.floor((ends-starts)/60000)%60}m`:"Choose an end after the start. Legacy events without an end remain ongoing.";
    get("nameLen").textContent=name.value.length+"/80";get("efReady").textContent=count+" / 3 required fields";get("efProgress").style.width=100*count/3+"%";get("efReadyLabel").textContent=n&&starts?"Ready to save":"In progress";
    const art=Number(form.querySelector('input[name="art"]:checked')?.value||0);get("prevArt").style.backgroundImage="linear-gradient(145deg,#08101960,#081019ed),url("+JSON.stringify(artUrl(ART[art]?art:0))+")";
    preview.style.setProperty("--ef-a1",setupAccent(c1.value,"#25efd1"));preview.style.setProperty("--ef-a2",setupAccent(c2.value,"#818cf8"));get("efHex1").textContent=c1.value.toUpperCase();get("efHex2").textContent=c2.value.toUpperCase();get("efPrevTag").textContent=tag.value.trim();
    const validLogo=setupLogo(logo.value);if(validLogo!==logoSource){logoSource=validLogo;logoImg.src=validLogo||defaultLogo;}
    get("efLogoStatus").textContent=uploading?"Preparing logo…":logo.value.trim()&&!validLogo?"Use HTTPS or upload a supported file.":validLogo?"Logo selected":"PNG, JPEG or WebP · up to 5 MB";
    get("brandPresets").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.a1===c1.value&&b.dataset.a2===c2.value)));
  }
  logoImg.onerror=()=>{if(logoImg.getAttribute("src")!==defaultLogo){logoImg.src=defaultLogo;get("efLogoStatus").textContent="Logo could not be loaded; check its URL.";}};
  form.addEventListener("input",e=>{if(e.target===logo){uploadVersion++;uploading=false;btn.disabled=saving;}e.target.removeAttribute("aria-invalid");err.hidden=true;sync();});
  form.addEventListener("change",sync);
  get("applyEventTemplate").addEventListener("click",()=>{
    const t=templates[template.value];if(!t){toast("Custom event selected.");return;}
    const starts=setupDate(date.value,time.value);if(!starts)return setError("Choose the start date and time first.");
    name.value=t.name;c1.value=t.a1;c2.value=t.a2;
    const artInput=form.querySelector('input[name="art"][value="'+t.art+'"]');if(artInput)artInput.checked=true;
    const end=new Date(starts.getTime()+t.hours*3600000);endDate.value=ymd(end);endTime.value=hm(end);sync();toast("Template applied. Review and save.");
  });
  get("brandPresets").addEventListener("click",e=>{const b=e.target.closest("[data-a1]");if(b){c1.value=b.dataset.a1;c2.value=b.dataset.a2;sync();}});
  get("efClearLogo").addEventListener("click",()=>{uploadVersion++;uploading=false;logo.value="";fileInput.value="";btn.disabled=saving;sync();});
  fileInput.addEventListener("change",async()=>{
    const file=fileInput.files?.[0];if(!file)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5e6){fileInput.value="";setError("Choose a PNG, JPEG or WebP image under 5 MB.");return;}
    const revision=++uploadVersion;uploading=true;btn.disabled=true;sync();let bitmap;
    try{bitmap=await createImageBitmap(file);const c=document.createElement("canvas");c.width=c.height=128;const ctx=c.getContext("2d");if(!ctx)throw new Error("Image processing unavailable");const scale=Math.min(128/bitmap.width,128/bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;ctx.drawImage(bitmap,(128-w)/2,(128-h)/2,w,h);if(active()&&revision===uploadVersion){logo.value=c.toDataURL("image/png");toast("Logo ready");}}
    catch(e){if(active()&&revision===uploadVersion)setError("Could not read that logo. Try another image.");}
    finally{bitmap?.close();if(active()&&revision===uploadVersion){uploading=false;btn.disabled=saving;fileInput.value="";sync();}}
  });
  sync();
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(saving||uploading)return;err.hidden=true;
    const n=name.value.trim(),starts=setupDate(date.value,time.value);
    if(!n||n.length>80)return setError("Enter an event name of 1–80 characters.",name);
    if(!starts)return setError("Choose a valid event date and time.",!date.value?date:time);
    const ends=setupDate(endDate.value,endTime.value);
    if((!id||endDate.value||endTime.value)&&(!ends||ends<=starts))return setError("End date and time must be after the start.",endDate);
    if(!["draft","published","archived"].includes(modeInput.value))return setError("Choose a valid lifecycle.");
    if(club.value.trim().length>80||venue.value.trim().length>120||tag.value.trim().length>80)return setError("One of the text fields exceeds its character limit.");
    const validLogo=setupLogo(logo.value);if(logo.value.trim()&&!validLogo)return setError("Use an HTTPS logo URL or upload a supported image.",logo);
    const art=Number(form.querySelector('input[name="art"]:checked')?.value||0);
    const capacityInput=get("inCapacity"),capacity=parseEventCapacity(capacityInput.value);
    if(Number.isNaN(capacity))return setError("Capacity must be a whole number from 1 to 1,000,000, or blank.",capacityInput);
    const row={name:n,club:club.value.trim(),venue:venue.value.trim(),art:ART[art]?art:0,starts_at:starts.toISOString(),ends_at:ends?ends.toISOString():null,lifecycle_mode:sourceId?"draft":modeInput.value,event_template:Object.hasOwn(templates,template.value)?template.value:"custom",max_attendees:capacity};
    const brandData={accent:setupAccent(c1.value,"#25efd1"),accent2:setupAccent(c2.value,"#818cf8"),logo:validLogo,tagline:tag.value.trim()};
    saving=true;btn.disabled=true;btn.textContent=id?"Saving changes…":"Creating event…";
    try{
      let savedId;
      if(localBackend.isDemoSession()||!sb){if(id)row.id=id;savedId=localBackend.saveEvent(row)?.id;}
      else{const q=id?sb.from("gp_events").update(row).eq("id",id).select("id").single():sb.from("gp_events").insert(row).select("id").single();const {data,error}=await q;if(error)throw error;savedId=data?.id;}
      if(!savedId)throw new Error("The event was not returned by the database.");
      if(sourceId && sb && !localBackend.isDemoSession()){
        const copied=await sb.rpc("gp_clone_pass_types",{p_source:sourceId,p_destination:savedId});
        if(copied.error)throw new Error("Event draft created, but copying pass types failed: "+copied.error.message);
      }
      try{localStorage.setItem("gp_brand_"+savedId,JSON.stringify(brandData));}catch{toast("Event saved, but local branding could not be stored.","x");}
      if(active()){toast(sourceId?"Event duplicated as a new draft":id?"Event updated":"Event created");location.hash="#/e/"+savedId;}
    }catch(e){if(active()){const message=e?.message||"";const creationRls=!id&&(e?.code==="42501"||/row.level security.*gp_events/i.test(message));setError(creationRls?"Event creation was blocked by database permissions. Sign in with your organiser account. If the error persists, ask the administrator to apply 20261215_event_creation_rls_fix.sql in Supabase. Your form details are retained.":/column.*(?:max_attendees|ends_at|lifecycle_mode|event_template)|schema cache/i.test(message)?"Database upgrade required. Apply the manual admission and sessions/capacity migrations in Supabase.":message||"Unable to save event. Try again.");}}
    finally{saving=false;if(active()){btn.disabled=false;btn.textContent=id?"Save changes →":"Create event →";}}
  });
}

// ─────────────────────────────────────────────── one event

async function fetchAll(table, cols, eventId, extra = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await extra(sb.from(table).select(cols).eq("event_id", eventId)).order("id").range(from, from + 999);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Unexpected response while loading "+table);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

async function loadEventState(id) {
  let ev, passes = [], scans = [],paymentSummary=null;
  if (localBackend.isDemoSession() || !sb) {
    ev = localBackend.getEvent(id);
    if (!ev) return null;
    passes = localBackend.getPasses(id);
    scans = localBackend.getScans(id).map(s => ({ ...s, is_first: s.accepted }));
  } else {
    const r = await sb.from("gp_events").select(EVENT_COLUMNS).eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return null;
    ev = {...r.data,gate_code:canEvent("gate")?eventAccess?.gate_code||"":"",team_role:eventAccess?.role};
    const [loadedPasses,loadedScans,payment] = await Promise.all([
      fetchAll("gp_passes", "id,name,contact,tier,token,created_at", id),
      fetchAll("gp_scans", "id,pass_id,is_first,gate,scanned_at", id),
      sb.rpc("gp_reg_payment_summary",{p_event:id}),
    ]);passes=loadedPasses;scans=loadedScans;paymentSummary=payment.error?null:payment.data;
  }
  passes = (passes || []).filter(Boolean).map(p=>({...p,name:String(p.name??"Unnamed attendee"),contact:String(p.contact??""),created_at:String(p.created_at??"")}));
  scans = (scans || []).filter(Boolean);
  ev = {...ev,name:String(ev.name??"Untitled event"),club:String(ev.club??""),venue:String(ev.venue??""),gate_code:String(ev.gate_code??"")};
  passes.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.name.localeCompare(b.name));
  let passTypes=[];
  if(sb&&!localBackend.isDemoSession()){
    const catalog=await sb.from("gp_pass_types").select("name,color,is_active,is_default,access_notes,capacity,gate_allowed").eq("event_id",id).order("sort_order").order("name");
    if(catalog.error)throw new Error("Unable to load pass types for this event: "+catalog.error.message);
    passTypes=catalog.data||[];
  }
  const state = { ev, passes, scans, paymentSummary, passTypes, first: new Map(), bounced: 0, upload: null, filter: "", filterStatus: "all", filterTier: "all", pageSize: 10, shown: 10 };
  for (const s of scans) s.is_first ? state.first.set(s.pass_id, s) : state.bounced++;
  return state;
}

async function openEventState(id, version, screen) {
  if (!routeCurrent(version)) return null;
  view.innerHTML = '<section class="orbit-loading" role="status"><span class="orbit-loader" aria-hidden="true"></span><h2>Opening ' + (screen==="passes"?"pass management":"event dashboard") + '…</h2><p>Retrieving event details and admission records.</p></section>';
  try {
    const state = await loadEventState(id);
    if (!routeCurrent(version)) return null;
    if (!state) {
      view.innerHTML='<section class="orbit-empty orbit-route-error" role="alert"><h2>Event unavailable</h2><p>This event may have been deleted or belongs to another organiser account.</p><a class="orbit-btn orbit-primary" href="#">Back to your events</a></section>';
      return null;
    }
    return state;
  } catch(error) {
    if (!routeCurrent(version)) return null;
    console.error("EntryGo event load failed",error);
    view.innerHTML='<section class="orbit-empty orbit-route-error" role="alert"><h2>Unable to load event data</h2><p>'+esc(error?.message || "Check your connection and try again.")+'</p><div class="orbit-actions"><button class="orbit-btn orbit-primary" id="orbitRetryEvent" type="button">Try again</button><a class="orbit-btn" href="#">All events</a></div></section>';
    view.querySelector("#orbitRetryEvent")?.addEventListener("click",()=>route());
    return null;
  }
}
async function eventView(id, version = routeVersion) {
  const state = await openEventState(id, version, "event");
  if (!state) return;
  const {ev} = state;
  document.title = ev.name + " · EntryGo";
  view.dataset.event=id; view.dataset.screen="event";
  const date=eventSchedule(ev);
  const lifecycle=eventLifecycle(ev);
  view.innerHTML=`<div id="organiserMilestone" class="experience-milestone-host" role="status" aria-live="polite"></div><div class="orbit-workspace eo-workspace">${orbitEventNav(id,"event")}<main class="orbit-work-main eo-main">
  <header class="eo-hero"><div class="eo-hero-art" id="poster" aria-hidden="true"></div><div class="eo-hero-content"><a href="#" class="eo-back">← All events</a><p class="eo-overline">ENTRYGO / EVENT COMMAND CENTRE</p><h1>${esc(ev.name)}<span>.</span></h1><p class="eo-host">${esc(ev.club||"Your event workspace")}</p><div class="eo-hero-meta"><span>${pmIcon("clock")} ${esc(date)}</span><span>${esc(ev.venue||"Venue not specified")}</span></div><div class="eo-hero-actions"><a class="orbit-btn orbit-primary" id="orbitOpenGate" ${ev.gate_code?`href="${esc(gateUrl(ev.gate_code))}" target="_blank" rel="noopener noreferrer"`:'aria-disabled="true"'}>Open gate scanner ↗</a><a class="orbit-btn" href="#/e/${esc(id)}/passes">Manage passes ↗</a><a class="orbit-btn" href="#/e/${esc(id)}/pass-types">Pass types ↗</a><a class="eo-link" href="#/e/${esc(id)}/edit">Edit event</a><a class="orbit-btn" href="#/e/${esc(id)}/duplicate">Duplicate event ↗</a></div></div><div class="eo-hero-side"><img src="assets/img/logo.png?v=qr-2026" alt="" width="40" height="40"><span>EVENT OPERATIONS</span><strong class="lc-status lc-${lifecycle}">${esc(lifecycle)}</strong><small>${localBackend.isDemoSession()?"Local demo workspace":esc(ROLE_LABELS[eventAccess?.role]||"Authenticated workspace")}</small></div></header>
  <section class="orbit-panel lc-panel"><div class="lc-heading"><div><p class="eo-overline">EVENT LIFECYCLE / SCHEDULE</p><h2>${esc(lifecycle[0].toUpperCase()+lifecycle.slice(1))}</h2><p>${esc(date)} · ${esc(ev.event_template?ev.event_template.replaceAll("_"," "):"custom event")}</p></div><div class="orbit-actions">${(ev.lifecycle_mode!==undefined||localBackend.isDemoSession())?`<button id="lcToggle" class="orbit-btn orbit-primary" type="button">${(ev.lifecycle_mode||"published")==="published"?"Move to draft":"Publish event"}</button><button id="lcArchive" class="orbit-btn" type="button">${ev.lifecycle_mode==="archived"?"Restore as draft":"Archive event"}</button>`:'<a class="orbit-btn" href="#/e/'+esc(id)+'/edit">Configure schedule</a>'}</div></div><p class="ef-hint">${ev.ends_at?"Admissions close at the scheduled end.":"No end date is set for this existing event."} Draft and archived events cannot admit attendees. Published events allow early admission.</p><div id="lcDaily"></div></section><section class="eo-metrics" aria-label="Event statistics">${[["Issued passes","Total credentials","ticket"],["Checked in","Recorded admissions","check"],["Awaiting entry","Not yet admitted","clock"],["Admission rate","Share checked in","chart"]].map(([label,sub,ico],i)=>`<article class="eo-metric"><span class="eo-metric-icon">${pmIcon(ico)}</span><p>${label}</p><strong id="orbitMetric${i}">${esc(String(orbitCounts(state)[i]))}</strong><small>${sub}</small>${i===3?'<div class="eo-mini-track"><i id="eoProgress"></i></div>':""}</article>`).join("")}</section>
  <section id="eventCapacity" class="orbit-panel sc-capacity" aria-live="polite"></section><section class="orbit-panel sc-agenda-link"><div><p class="eo-overline">REGISTRATION / APPLICATIONS</p><h3>Public registration</h3><p>Publish a custom form, review applications and issue passes after approval and verified payment when required.</p></div><a class="orbit-btn orbit-primary" href="#/e/${esc(id)}/registrations">Manage registrations ↗</a></section><section class="orbit-panel sc-agenda-link"><div><p class="eo-overline">PROGRAMME / AGENDA</p><h3>Session management</h3><p>Plan talks, workshops and parallel tracks within this event.</p></div><a class="orbit-btn orbit-primary" href="#/e/${esc(id)}/sessions">Manage sessions ↗</a></section><div class="eo-section-head"><div><p class="eo-overline">01 / EVENT OPERATIONS</p><h2>Run your event</h2></div><button id="eoRefresh" class="orbit-btn" type="button">${pmIcon("refresh")} Refresh data</button></div>
  <div class="eo-operations"><section class="orbit-panel eo-panel eo-registration"><div class="eo-panel-head"><span class="eo-panel-icon">${pmIcon("ticket")}</span><div><h3>Issue digital passes</h3><p>Import registrations or add attendees individually.</p></div></div><div id="regSlot" class="stack"></div><div class="eo-directory-link"><div><strong id="pcount">${esc(plural(state.passes.length,"pass","passes"))}</strong><small>Manage, filter and print your credentials.</small></div><a class="orbit-btn" href="#/e/${esc(id)}/passes">Pass management ↗</a></div></section>
  <section class="orbit-panel eo-panel eo-gate"><div class="eo-panel-head"><span class="eo-panel-icon">${pmIcon("shield")}</span><div><h3>Staff gate access</h3><p>Share only with authorised gate staff.</p></div></div><div class="gatebox" id="gatebox"></div></section></div>
  <div class="eo-section-head"><div><p class="eo-overline">02 / ADMISSION INTELLIGENCE</p><h2>Attendance &amp; activity</h2></div><span class="eo-context" id="egScanSync" role="status">${localBackend.isDemoSession()?"Demo records":"Recorded scan data"}</span></div>
  <section class="orbit-panel eo-panel"><div id="stat"></div></section>
  <section class="orbit-panel eo-panel"><div id="analyticsSlot"></div></section>
  <details class="orbit-panel eo-panel eo-details"><summary><div><p class="eo-overline">03 / CONFIGURATION</p><h3>Event information</h3><p>Host, schedule, location and identifier</p></div><span class="eo-link">View details</span></summary><dl class="orbit-details-grid"><div><dt>Event name</dt><dd>${esc(ev.name)}</dd></div><div><dt>Organiser / host</dt><dd>${esc(ev.club||"Not specified")}</dd></div><div><dt>Date &amp; time</dt><dd>${esc(date)}</dd></div><div><dt>Venue</dt><dd>${esc(ev.venue||"Not specified")}</dd></div><div><dt>Event ID</dt><dd class="orbit-id">${esc(id)}</dd></div><div><dt>Gate setup</dt><dd>${!canEvent("gate")?"Restricted to gate-authorised roles":ev.gate_code?"Gate code configured":"No gate code configured"}</dd></div></dl><a class="orbit-btn" href="#/e/${esc(id)}/edit">Edit event details ↗</a></details>
  <section class="eo-danger" ${canEvent("administer")?"":"hidden"}><div><strong>Delete event</strong><p>Permanent removal of the event and its associated data.</p></div><button class="orbit-btn orbit-danger-btn" type="button" id="del">${I.trash}Delete event</button></section></main></div>`;
  if(!canEvent("settings")){view.querySelectorAll(".eo-hero-actions a[href$=\"/edit\"],.eo-hero-actions a[href$=\"/duplicate\"],.eo-details a[href$=\"/edit\"],#lcToggle,#lcArchive").forEach(e=>e.remove());}
  if(!canEvent("programme"))view.querySelectorAll(".sc-agenda-link a[href$=\"/sessions\"]").forEach(e=>e.closest("section")?.remove());
  if(!canEvent("gate")){view.querySelector("#orbitOpenGate")?.remove();view.querySelector(".eo-gate")?.remove();const ops=view.querySelector(".eo-operations");if(ops)ops.style.gridTemplateColumns="minmax(0,1fr)";}
  view.querySelector("#poster").style.backgroundImage="url("+JSON.stringify(artUrl(ev.art))+")";
  view.querySelector("#eoRefresh").addEventListener("click",()=>route());
  renderDailySchedule(state);
  renderCapacity(state);
  const changeMode=async(mode)=>{const buttons=[view.querySelector("#lcToggle"),view.querySelector("#lcArchive")].filter(Boolean);buttons.forEach(b=>b.disabled=true);try{if(localBackend.isDemoSession()||!sb)localBackend.saveEvent({id,lifecycle_mode:mode});else{const {data,error}=await sb.from("gp_events").update({lifecycle_mode:mode}).eq("id",id).select("id").single();if(error||!data)throw error||new Error("Event not found");}if(routeCurrent(version)){toast("Lifecycle updated");route();}}catch(e){if(routeCurrent(version))toast(e?.message||"Could not update lifecycle","x");}finally{buttons.forEach(b=>b.disabled=false);}};
  view.querySelector("#lcToggle")?.addEventListener("click",()=>changeMode((ev.lifecycle_mode||"published")==="published"?"draft":"published"));
  view.querySelector("#lcArchive")?.addEventListener("click",()=>changeMode(ev.lifecycle_mode==="archived"?"draft":"archived"));
  renderEventPanels(state);

  const del = view.querySelector("#del");
  let armed = 0;
  del.addEventListener("click", async () => {
    if(!canEvent("administer"))return toast("Only the owner or admin can delete the event","x");
    if (Date.now() - armed > 4000) { armed = Date.now(); del.innerHTML = `${I.trash}Tap again to delete ${plural(state.passes.length, "pass", "passes")}`; setTimeout(() => { if (del.isConnected) del.innerHTML = `${I.trash}Delete event`; }, 4000); return; }
    del.disabled = true;
    if (localBackend.isDemoSession() || !sb) {
      localBackend.deleteEvent(id);
      toast("Event deleted");
      location.hash = "";
      return;
    }
    const { data,error } = await sb.from("gp_events").delete().eq("id", id).select("id").single();
    if (error||!data) { del.disabled = false; return toast(error?.message||"Event deletion not confirmed", "x"); }
    toast("Event deleted");
    location.hash = "";
  });

  if (sb && !localBackend.isDemoSession()) startLive(state);
}

function dailySchedule(ev,scans){
  const start=new Date(ev.starts_at),end=ev.ends_at?new Date(ev.ends_at):null,counts=new Map();
  for(const scan of scans||[]){const d=new Date(scan.scanned_at);if(Number.isFinite(d.getTime())&&scan.is_first){const k=ymd(d);counts.set(k,(counts.get(k)||0)+1);}}
  if(end&&Number.isFinite(start.getTime())&&Number.isFinite(end.getTime())&&end>start){const d=new Date(start);d.setHours(0,0,0,0);for(let i=0;i<366&&d<end;i++,d.setDate(d.getDate()+1)){const k=ymd(d);if(!counts.has(k))counts.set(k,0);}}
  return [...counts.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
}
function renderDailySchedule(state){
  const el=view.querySelector("#lcDaily");if(!el)return;
  const rows=dailySchedule(state.ev,state.scans);
  el.innerHTML=rows.length?'<details class="lc-days" '+(rows.length>1?"open":"")+'><summary>Daily admission activity · '+rows.length+' day(s)</summary><p class="ef-hint">First admissions by device time zone. One admission per pass across the event. Up to 366 scheduled dates, plus actual recorded dates.</p><div class="lc-day-grid">'+rows.map(([day,count])=>'<div><span>'+esc(day)+'</span><strong>'+count+'</strong><small>first admissions</small></div>').join("")+'</div></details>':"";
}
function renderEventPanels(state) {
  const panels=[["#regSlot",renderReg],["#stat",renderStat],["#analyticsSlot",renderAnalytics],["#gatebox",renderGate]];
  for (const [selector,render] of panels) {
    if(!view.querySelector(selector))continue;
    try { render(state); }
    catch(error) {
      console.error("EntryGo panel failed:",selector,error);
      const el=view.querySelector(selector);
      if(el){el.innerHTML='<p class="orbit-panel-error" role="alert">This section could not be displayed. <button class="orbit-btn" type="button">Retry section</button></p>';el.querySelector("button").addEventListener("click",()=>{try{render(state);}catch(e){console.error("Panel retry failed",e);toast("Section could not be loaded. Refresh the event.","x");}});}
    }
  }
}
async function passTypesView(id,version=routeVersion){
 const state=await openEventState(id,version,"pass-types");if(!state)return;
 document.title="Pass types · "+state.ev.name+" · EntryGo";view.dataset.event=id;view.dataset.screen="pass-types";
 view.innerHTML='<div class="orbit-workspace pm-studio">'+orbitEventNav(id,"pass-types")+'<main class="orbit-work-main pm-main"><div id="passTypeStudio"></div></main></div>';
 if(!sb||localBackend.isDemoSession()){view.querySelector("#passTypeStudio").innerHTML='<section class="orbit-panel" style="padding:24px"><h2>Live database required</h2><p>Sign in to manage persistent event pass types.</p></section>';return;}
 await mountPassTypes({root:view.querySelector("#passTypeStudio"),sb,id,role:eventAccess?.role,esc,toast,active:()=>routeCurrent(version)});
}
async function passManagementView(id, version = routeVersion) {
  const state=await openEventState(id,version,"passes");
  if(!state)return;
  const {ev}=state;
  Object.assign(state,{pageSize:20,page:1,sort:"recent",selected:new Set(),scope:"filtered"});
  document.title="Pass management · "+ev.name+" · EntryGo";
  view.dataset.event=id;view.dataset.screen="passes";
  view.innerHTML=`<div id="organiserMilestone" class="experience-milestone-host" role="status" aria-live="polite"></div><div class="orbit-workspace pm-studio pm-command-v3">${orbitEventNav(id,"passes")}<main class="orbit-work-main pm-main"><header class="pm-hero pm-hero-v2"><div><a class="pm-back" href="#/e/${esc(id)}">← Event overview</a><p class="pm-overline">ENTRYGO / ATTENDEE OPERATIONS</p><h1>Pass management<span>.</span></h1><p class="pm-event-name">${esc(ev.name)}</p><p class="pm-subtitle">Issue, track and secure every credential from one operating view.</p><div class="pm-hero-meta"><span>${esc(eventSchedule(ev))}</span><span>${esc(eventLifecycle(ev))}</span><span>${state.passes.length.toLocaleString()} credentials</span></div></div><div class="pm-hero-actions"><a class="orbit-btn" href="#/e/${esc(id)}">Event dashboard ↗</a><a class="orbit-btn orbit-primary" href="#/e/${esc(id)}">+ Issue passes</a><a class="orbit-btn" href="#/e/${esc(id)}/pass-types">Manage pass types</a></div></header><div class="pm-ops-ribbon"><span class="pm-ops-spark" aria-hidden="true"></span><span class="pm-ops-code">PASS OPERATIONS</span><span class="pm-ops-copy">SECURE CREDENTIALS <i>/</i> ADMISSION LEDGER</span><a href="#/e/${esc(id)}/registrations/review">Review applications ↗</a></div>
  <section id="eventCapacity" class="orbit-panel sc-capacity" aria-live="polite"></section><section class="pm-metrics pm-metrics-v2" aria-label="Admission summary">${[["Issued passes","All event credentials","ticket"],["Checked in","Admission recorded","check"],["Awaiting entry","Not yet admitted","clock"],["Admission rate","Event attendance","chart"]].map(([label,sub,ico],i)=>`<article class="pm-metric"><span class="pm-metric-icon">${pmIcon(ico)}</span><p>${label}</p><strong id="orbitMetric${i}">${esc(String(orbitCounts(state)[i]))}</strong><small>${sub}</small>${i===3?'<div class="pm-progress"><i id="pmProgress"></i></div>':""}</article>`).join("")}</section>
  <section class="pm-directory pm-directory-v2 orbit-panel"><div class="pm-directory-head"><div><p class="pm-overline">ATTENDEE DIRECTORY</p><h2>All credentials <span id="pcount"></span></h2><p>Search, organise and manage your passes.</p><p id="egScanSync" class="eo-context" role="status">${localBackend.isDemoSession()?"Demo records":"Recorded scan data"}</p></div><button class="orbit-btn" type="button" id="pmRefresh">${pmIcon("refresh")} Refresh</button></div><div id="passTools"></div><div class="pm-table-wrap"><div class="pm-table-heading"><label class="pm-check"><input type="checkbox" id="pmSelectPage" aria-label="Select all attendees on this page"></label><span>Attendee</span><span>Pass type</span><span>Admission</span><span>Actions</span></div><ul class="passlist pm-passlist orbit-passlist pm-directory-list" id="plist"></ul></div><div class="pm-pagination" id="more"></div></section><p class="pm-note">${pmIcon("shield")} Pass links are private access credentials. Share each link only with its intended attendee.</p></main></div>`;
  // Issue passes lives on the existing registration workspace.
  view.querySelector("#pmRefresh").addEventListener("click",()=>route());
  view.querySelector("#pmSelectPage").addEventListener("change",e=>{for(const p of state.visible||[])e.target.checked?state.selected.add(p.id):state.selected.delete(p.id);renderList(state);});
  renderCapacity(state);renderPassTools(state);renderList(state);
  if(sb&&!localBackend.isDemoSession())startLive(state);
}

function pmIcon(name){
  const paths={ticket:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M15 5v14M7 9h4M7 13h4"/>',check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',chart:'<path d="M4 19h16M7 15v-4m5 4V7m5 8V4"/>',refresh:'<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>',shield:'<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="m9 12 2 2 4-4"/>'};
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||"")+'</svg>';
}
function pmActionList(state){
  if(state.scope==="selected")return state.passes.filter(p=>state.selected.has(p.id));
  if(state.scope==="all")return state.passes.slice();
  return filteredPasses(state);
}
function pmSync(state){
  if(view.dataset.event!==state.ev.id||view.dataset.screen!=="passes")return;
  const total=state.passes.length,checked=state.first.size;
  const progress=view.querySelector("#pmProgress");if(progress)progress.style.width=(total?Math.min(100,100*checked/total):0)+"%";
  const selection=view.querySelector("#pmSelection");if(selection)selection.textContent=state.selected.size+" selected";
  const summary=view.querySelector("#pmActionCount");if(summary)summary.textContent=plural(pmActionList(state).length,"pass","passes");
  const buttons=view.querySelectorAll("#cpAll,#csv,#csvBulk,#printBadgesBtn,#pmDelete");buttons.forEach(b=>b.disabled=state.deleting||!pmActionList(state).length);
  const select=view.querySelector("#pmSelectPage");if(select){const visible=state.visible||[],n=visible.filter(p=>state.selected.has(p.id)).length;select.checked=!!visible.length&&n===visible.length;select.indeterminate=n>0&&n<visible.length;select.disabled=!visible.length;}
}

async function deletePassesFromDirectory(state,passIds){
  if(state.deleting)return;
  if(!sb||localBackend.isDemoSession())return toast("Pass deletion is available for live organiser events only.","x");
  const requested=Array.from(new Set((passIds||[]).map(String))).filter(id=>state.passes.some(p=>p.id===id));
  if(!requested.length)return toast("Choose at least one pass to delete.","x");
  const checked=requested.filter(id=>state.first.has(id)).length;
  const countLabel=plural(requested.length,"pass","passes");
  const warning="Permanently delete "+countLabel+" from "+String(state.ev.name||"this event")+"?"+(checked?" "+checked+" checked-in admission record(s) will also be removed.":"")+"\n\nPaid passes are protected and will be skipped. This action cannot be undone.";
  if(!window.confirm(warning))return;
  state.deleting=true;pmSync(state);
  const trigger=view.querySelector("#pmDelete");
  if(trigger){trigger.disabled=true;trigger.setAttribute("aria-busy","true");}
  try{
    const {data,error}=await sb.rpc("gp_passes_delete",{p_event:state.ev.id,p_pass_ids:requested});
    if(error)throw error;
    const result=Array.isArray(data)?data[0]:data;
    const deletedIds=Array.isArray(result?.deleted_ids)?result.deleted_ids.map(String):[];
    const deletedSet=new Set(deletedIds);
    if(deletedSet.size){
      state.passes=state.passes.filter(p=>!deletedSet.has(p.id));
      state.scans=state.scans.filter(scan=>!deletedSet.has(scan.pass_id));
      state.first=new Map(Array.from(state.first.entries()).filter(([passId])=>!deletedSet.has(passId)));
      state.bounced=state.scans.filter(scan=>!scan.is_first).length;
      for(const id of deletedSet)state.selected.delete(id);
      state.page=1;
      renderCapacity(state);
      renderPassTools(state);
      renderList(state);
    }
    const deleted=Number(result?.deleted??deletedSet.size)||0;
    const protectedPaid=Number(result?.protected_paid)||0;
    const notFound=Number(result?.not_found)||0;
    if(deleted){
      const extras=[];
      if(protectedPaid)extras.push(protectedPaid+" paid protected");
      if(notFound)extras.push(notFound+" unavailable");
      toast("Deleted "+plural(deleted,"pass","passes")+(extras.length?" · "+extras.join(" · "):""));
    }else if(protectedPaid){
      toast("No passes deleted · "+plural(protectedPaid,"paid pass","paid passes")+" are protected.","x");
    }else{
      toast("No matching passes were deleted.","x");
    }
  }catch(error){
    toast(error?.message||"Could not delete passes. Refresh and try again.","x");
  }finally{
    state.deleting=false;
    const current=view.querySelector("#pmDelete");
    if(current){current.disabled=!pmActionList(state).length;current.removeAttribute("aria-busy");}
    pmSync(state);
  }
}

// ── registrations: file / paste → preview → generate ──
function activePassTypes(state){return (state.passTypes||[]).filter(p=>p.is_active);}
function defaultActivePassType(state){
  const active=activePassTypes(state);
  return active.find(p=>p.is_default)?.name||active[0]?.name||"";
}
function quickPassTypeOptions(state){
  const all=state.passTypes||[];
  if(!all.length)return '<option value="" selected disabled>No pass types configured</option>';
  const available=all.filter(p=>p.is_active&&p.gate_allowed!==false&&!(p.capacity!=null&&state.passes.filter(x=>x.tier===p.name).length>=Number(p.capacity)));
  const preferred=available.find(p=>p.is_default)?.name||available[0]?.name||"";
  const placeholder=preferred?"":'<option value="" selected disabled>No active pass type available</option>';
  return placeholder+all.map(p=>{
    const issued=state.passes.filter(x=>x.tier===p.name).length;
    const full=p.capacity!=null&&issued>=Number(p.capacity);
    const selectable=!!p.is_active&&p.gate_allowed!==false&&!full;
    const note=!p.is_active?" — Inactive":p.gate_allowed===false?" — Event entry disabled":full?" — Capacity full":"";
    return '<option value="'+esc(p.name)+'" '+(selectable?"":"disabled ")+(p.name===preferred?"selected":"")+'>'+esc(p.name+note)+'</option>';
  }).join("");
}
function renderReg(state) {
  const slot = view.querySelector("#regSlot");
  if (!slot) return;
  const has = state.passes.length;
  const up = state.upload;
  if (!up) {
    slot.innerHTML = `
      <label class="row" id="pick">
        <input type="file" id="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" class="sr">
        <span style="width:30px;height:36px;display:block">${I.doc}</span>
        <span class="grow">${has ? "Add more registrations" : "Upload registrations.csv"}<small>Google Form export, or any sheet with a name column</small></span>
        <span class="chev">${I.chev}</span>
      </label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn small" type="button" id="pasteBtn">${I.copy}Paste rows</button>
        <button class="btn small btn-glow-cyan" type="button" id="quickAddBtn" style="border-color:#38BDF8;color:#38BDF8">${I.plus}Generate Single Pass</button>
      </div>

      <!-- Quick Add Single Pass Form Modal / Drawer -->
      <div id="quickAddBox" class="stack" style="background:rgba(15,23,42,0.85);border:1px solid rgba(56,189,248,0.3);padding:14px;border-radius:12px;margin-top:4px" hidden>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="color:#38BDF8;font-size:13px;letter-spacing:0.04em">⚡ QUICK PASS GENERATOR</strong>
          <button class="icon-btn" type="button" id="closeQuickAdd" style="width:24px;height:24px">${I.x}</button>
        </div>
        <div class="two">
          <label class="field">
            <span>Attendee Name</span>
            <input class="input" id="qaName" placeholder="e.g. Rahul Sharma" autocomplete="off">
          </label>
          <label class="field">
            <span>Pass Tier / Category</span>
            <select class="select" id="qaTier">
              ${quickPassTypeOptions(state)}
            </select>
          </label>
        </div>
        <label class="field">
          <span>Attendee Email (Required)</span>
          <input class="input" id="qaContact" type="email" placeholder="student@example.com" autocomplete="email" maxlength="160" required>
        </label>
        <button class="btn-primary compact" type="button" id="qaSubmit">
          <span class="tix">${I.ticket}</span>
          <span class="label">Create Pass &amp; Send Email</span>
        </button>
        <p id="qaHint" style="font-size:11px;color:#94A3B8;margin:0">All event pass types are listed. Inactive, full, or event-disabled types cannot be issued. The digital pass email is sent automatically after creation.</p>
        <div id="qaResult" role="status" aria-live="polite" hidden style="font-size:12px;padding:10px;border-radius:8px;background:rgba(15,23,42,.7)"></div>
      </div>

      <div id="pasteBox" class="stack" hidden>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:12px;color:#94A3B8">Paste cells from sheet (Name, Phone/Email):</span>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="font-size:11px;color:#94A3B8">Tier:</span>
            <select class="select" id="pasteTier" style="padding:2px 8px;font-size:11px">
              ${activePassTypes(state).map(p=>`<option value="${esc(p.name)}" ${p.name===defaultActivePassType(state)?"selected":""}>${esc(p.name)}</option>`).join("")}
            </select>
          </div>
        </div>
        <textarea class="textarea" id="pasteTa" placeholder="Copy cells in Google Sheets and paste here.&#10;Amit Shah, 9876543210&#10;Rahul Patel, rahul@gmail.com"></textarea>
        <button class="btn" type="button" id="pasteUse">Use these rows</button>
      </div>`;

    slot.querySelector("#file").addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (f.size > 4e6) return toast("That file is over 4 MB. Export just the responses sheet.", "x");
      loadRows(state, await f.text(), f.name);
    });

    slot.querySelector("#pasteBtn").addEventListener("click", () => {
      const box = slot.querySelector("#pasteBox");
      box.hidden = !box.hidden;
      if (!box.hidden) {
        slot.querySelector("#quickAddBox").hidden = true;
        slot.querySelector("#pasteTa").focus();
      }
    });

    slot.querySelector("#quickAddBtn").addEventListener("click", () => {
      const box = slot.querySelector("#quickAddBox");
      box.hidden = !box.hidden;
      if (!box.hidden) {
        slot.querySelector("#pasteBox").hidden = true;
        slot.querySelector("#qaName").focus();
      }
    });

    slot.querySelector("#closeQuickAdd").addEventListener("click", () => {
      slot.querySelector("#quickAddBox").hidden = true;
    });

    let lastQuickPassId=null;
    let quickMailBusy=false;
    const qaResult=slot.querySelector("#qaResult");
    const qaSubmit=slot.querySelector("#qaSubmit");
    const setQuickMailStatus=(message,kind="info",retry=false)=>{
      if(!qaResult)return;
      qaResult.hidden=false;qaResult.replaceChildren();
      qaResult.style.border="1px solid "+(kind==="success"?"rgba(16,185,129,.45)":kind==="error"?"rgba(248,113,113,.45)":"rgba(148,163,184,.25)");
      qaResult.style.color=kind==="success"?"#6EE7B7":kind==="error"?"#FCA5A5":"#CBD5E1";
      const text=document.createElement("span");text.textContent=message;qaResult.append(text);
      if(retry&&lastQuickPassId){
        const button=document.createElement("button");button.type="button";button.className="btn small";button.textContent="Retry email";
        button.style.marginLeft="8px";button.addEventListener("click",()=>deliverQuickPassEmail(lastQuickPassId));qaResult.append(button);
      }
    };
    const deliverQuickPassEmail=async passId=>{
      if(quickMailBusy)return;
      quickMailBusy=true;qaSubmit.disabled=true;qaSubmit.querySelector(".label").textContent="Sending pass email…";
      setQuickMailStatus("Pass created. Sending the digital pass email…");
      try{
        const result=await sendQuickPassEmail(state.ev.id,passId);
        lastQuickPassId=null;
        setQuickMailStatus(result.already?"This pass email has already been sent or is already being processed.":"Pass created. Email accepted by the delivery provider.", "success");
        toast(result.already?"Pass email already sent or processing.":"Pass created and email sent.");
      }catch(error){
        setQuickMailStatus("Pass created, but email was not sent: "+(error?.message||"Email delivery failed."), "error", true);
        toast("Pass created, but email delivery failed. Use Retry email after fixing the mail settings.", "x");
      }finally{
        quickMailBusy=false;state.issuing=false;
        if(slot.isConnected){qaSubmit.disabled=false;qaSubmit.querySelector(".label").textContent="Create Pass & Send Email";}
      }
    };
    qaSubmit.addEventListener("click", async () => {
      const nameIn=slot.querySelector("#qaName").value.trim();
      const tierIn=slot.querySelector("#qaTier").value;
      const emailIn=slot.querySelector("#qaContact").value.trim();
      if(!nameIn)return toast("Enter attendee name","x");
      if(!emailIn||!isEmail(emailIn))return toast("Enter a valid attendee email address","x");
      const chosen=(state.passTypes||[]).find(p=>p.name===tierIn);
      if(!chosen||!chosen.is_active||chosen.gate_allowed===false)return toast("Select an active pass type that allows event entry.","x");
      const issued=state.passes.filter(p=>p.tier===tierIn).length;
      if(chosen.capacity!=null&&issued>=Number(chosen.capacity))return toast("The selected pass type has reached capacity.","x");
      if(state.issuing)return;
      if(capacityRemaining(state)<1)return toast("Event capacity reached.","x");
      state.issuing=true;qaSubmit.disabled=true;qaSubmit.querySelector(".label").textContent="Generating pass…";
      const res=await insertPassesWithFallback(state.ev.id,[{event_id:state.ev.id,name:nameIn,contact:emailIn,tier:tierIn}]);
      if(!slot.isConnected||view.dataset.event!==state.ev.id){state.issuing=false;return;}
      if(res.error){state.issuing=false;qaSubmit.disabled=false;qaSubmit.querySelector(".label").textContent="Create Pass & Send Email";return toast(res.error.message,"x");}
      const issuedPass=res.data?.[0];
      if(issuedPass)state.passes.push(issuedPass);
      slot.querySelector("#qaName").value="";
      slot.querySelector("#qaContact").value="";
      if(issuedPass?.id&&!localBackend.isDemoSession()){
        lastQuickPassId=issuedPass.id;
        const count=view.querySelector("#pcount");if(count)count.textContent=plural(state.passes.length,"pass","passes");
        renderStat(state);renderAnalytics(state);renderPassTools(state);renderList(state);
        await deliverQuickPassEmail(issuedPass.id);
      }else{
        state.issuing=false;qaSubmit.disabled=false;qaSubmit.querySelector(".label").textContent="Create Pass & Send Email";
        setQuickMailStatus("Demo pass created locally. Automatic email delivery is available in a live, connected event.", "info");
      }
    });

    slot.querySelector("#pasteUse").addEventListener("click", () => {
      const tierSel = slot.querySelector("#pasteTier")?.value || "Standard";
      loadRows(state, slot.querySelector("#pasteTa").value, "pasted rows", tierSel);
    });
    return;
  }

  const { a, fileName, nameCol, contactCol, tierCol, defaultTier, open } = up;
  const res = toPasses(a, nameCol, contactCol, state.passes, tierCol, defaultTier);
  up.res = res;
  const n = res.passes.length;
  const skipped = [res.blank && `${plural(res.blank, "row")} without a name`, res.dup && `${plural(res.dup, "duplicate")}`].filter(Boolean).join(", ");
  const opt = (sel, none) => `${none ? `<option value="-1" ${sel === -1 ? "selected" : ""}>None</option>` : ""}${a.cols.map((c) => `<option value="${c.i}" ${c.i === sel ? "selected" : ""}>${esc(c.label)}</option>`).join("")}`;

  slot.innerHTML = `
    <!-- Step Flow Header -->
    <div style="display:flex;gap:4px;margin-bottom:8px">
      <div style="flex:1;background:rgba(16,185,129,0.2);border:1px solid #10B981;border-radius:6px;padding:4px 8px;font-size:11px;color:#34D399;font-weight:700">✓ 1. Upload</div>
      <div style="flex:1;background:rgba(56,189,248,0.2);border:1px solid #38BDF8;border-radius:6px;padding:4px 8px;font-size:11px;color:#38BDF8;font-weight:700">2. Map Columns</div>
      <div style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:6px;padding:4px 8px;font-size:11px;color:#94A3B8;font-weight:600">3. Generate Passes</div>
    </div>

    <button class="row" type="button" id="toggle" aria-expanded="${open ? "true" : "false"}">
      <span style="width:30px;height:36px;display:block">${I.doc}</span>
      <span class="grow"><span class="fname">${esc(fileName)} · ${plural(a.body.length, "row")}</span>${skipped ? `<small style="color:#FBBF24">⚠️ ${n} new · skipping ${skipped}</small>` : `<small style="color:#34D399">${n} ready to generate</small>`}</span>
      <span class="chev" style="transition:rotate .2s;${open ? "rotate:90deg" : ""}">${I.chev}</span>
    </button>
    <div class="upload-preview" ${open ? "" : "hidden"}>
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:10px">
        <label class="field"><span>Name column *</span><select class="select" id="nameCol">${opt(nameCol)}</select></label>
        <label class="field"><span>Email / contact column</span><select class="select" id="contactCol">${opt(contactCol, true)}</select></label>
        <label class="field"><span>Tier column</span><select class="select" id="tierCol">${opt(tierCol, true)}</select></label>
        <label class="field">
          <span>Default Tier (for rows without tier)</span>
          <select class="select" id="batchTier">
            ${activePassTypes(state).map(p=>`<option value="${esc(p.name)}" ${defaultTier===p.name?"selected":""}>${esc(p.name)}</option>`).join("")}
          </select>
        </label>
      </div>

      <div style="margin:10px 0 4px;font-size:12px;font-weight:700;color:#94A3B8">Preview of first 5 rows:</div>
      <table class="preview-table">
        <thead><tr><th>Name</th><th>Contact</th><th>Tier Tag</th></tr></thead>
        <tbody>${res.passes.slice(0, 5).map((p) => {
          const tier = getTier(p);
          return `<tr><td>${esc(p.name)}</td><td>${esc(p.contact || "—")}</td><td><span class="mini-tier ${tier.cssClass}">${tier.icon} ${tier.shortLabel}</span></td></tr>`;
        }).join("") || `<tr><td colspan="3">No usable rows. Pick the column that has names.</td></tr>`}</tbody>
      </table>
      ${n > 5 ? `<p class="fine" style="margin:4px 0 8px">…and ${n - 5} more rows parsed.</p>` : ""}

      <!-- Step 3 Summary Box -->
      <div style="background:rgba(56,189,248,0.1);border:1px solid rgba(56,189,248,0.3);border-radius:10px;padding:12px;margin:10px 0;display:flex;justify-content:space-between;align-items:center">
        <div>
          <strong style="color:#F8FAFC;font-size:14px">Step 3 Summary:</strong>
          <div style="color:#38BDF8;font-size:13px;margin-top:2px"><strong>${n}</strong> passes will be created</div>
          ${skipped ? `<div style="color:#FBBF24;font-size:11px;margin-top:2px">⚠️ Warnings: ${skipped}</div>` : ""}
        </div>
        <button class="btn small pinkline" type="button" id="cancelUp" style="align-self:center">${I.x}Cancel</button>
      </div>
      <p class="fine" style="margin:8px 0 2px">After pass creation, EntryGo emails each attendee with a valid email address in the selected Email / contact column. Phone numbers, blank values and invalid email addresses still receive a pass, but are skipped for email delivery.</p>
    </div>
    <button class="btn-primary" type="button" id="gen" ${n && n<=capacityRemaining(state) ? "" : "disabled"}>
      <span class="tix">${I.ticket}</span>
      <span class="label">${n>capacityRemaining(state)?"Exceeds remaining capacity":`Generate ${n} ${n===1?"pass":"passes"}`}</span>
      <span class="arrow">${I.arrow}</span>
    </button>`;

  slot.querySelector("#toggle").addEventListener("click", () => { up.open = !up.open; renderReg(state); });
  slot.querySelector("#nameCol")?.addEventListener("change", (e) => { up.nameCol = +e.target.value; renderReg(state); });
  slot.querySelector("#contactCol")?.addEventListener("change", (e) => { up.contactCol = +e.target.value; renderReg(state); });
  slot.querySelector("#tierCol")?.addEventListener("change", (e) => { up.tierCol = +e.target.value; renderReg(state); });
  slot.querySelector("#batchTier")?.addEventListener("change", (e) => { up.defaultTier = e.target.value; renderReg(state); });
  slot.querySelector("#cancelUp")?.addEventListener("click", () => { state.upload = null; renderReg(state); });
  slot.querySelector("#gen").addEventListener("click", () => generate(state));
}

function loadRows(state, text, fileName, defaultTier = defaultActivePassType(state)) {
  const rows = parseTable(text);
  if (!rows.length) return toast("That sheet is empty", "x");
  const a = analyse(rows);
  if (a.body.length > MAX_ROWS) return toast(`That's ${a.body.length} rows. EntryGo takes up to ${MAX_ROWS} at a time.`, "x");
  state.upload = {
    a,
    fileName,
    nameCol: a.name,
    contactCol: a.contact,
    tierCol: a.tier ?? -1,
    defaultTier,
    open: !a.hasHeader || a.tier >= 0
  };
  renderReg(state);
}


async function sendQuickPassEmail(eventId,passId){
  if(localBackend.isDemoSession()||!sb)throw new Error("Automatic email delivery requires a live, signed-in organiser account.");
  const {data,error}=await sb.functions.invoke("entrygo-email",{body:{action:"manual_pass",event_id:eventId,pass_id:passId}});
  if(error){
    let message=error.message||"Email notification failed.";
    try{const payload=await error.context?.clone?.().json();if(payload?.error)message=payload.error;}catch{}
    throw new Error(message);
  }
  if(data?.sent===true)return {sent:true};
  if(data?.reason==="already_sent_or_in_progress")return {sent:false,already:true};
  if(data?.reason==="no_email")throw new Error("No valid attendee email is saved on this pass.");
  throw new Error(data?.error||"Email service did not confirm the send.");
}

async function sendGeneratedPassEmails(eventId,passes,onProgress){
  const rows=Array.isArray(passes)?passes:[];
  const targets=rows.filter(pass=>pass?.id&&isEmail(String(pass.contact||"").trim()));
  const summary={eligible:targets.length,sent:0,already:0,skipped:rows.length-targets.length,failed:[],completed:0};
  let cursor=0;
  const worker=async()=>{
    while(cursor<targets.length){
      const pass=targets[cursor++];
      try{
        const result=await sendQuickPassEmail(eventId,pass.id);
        if(result?.already)summary.already++;
        else if(result?.sent)summary.sent++;
        else throw new Error("Email provider did not confirm acceptance.");
      }catch(error){
        summary.failed.push({id:pass.id,name:pass.name,contact:pass.contact,message:error?.message||"Email delivery failed."});
      }finally{
        summary.completed++;
        try{onProgress?.(summary);}catch{}
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(5,targets.length)},()=>worker()));
  return summary;
}

function appendBulkPassEmailSummary(eventId,summary){
  const host=view.querySelector("#regSlot");
  if(!host)return;
  const panel=document.createElement("div");
  panel.setAttribute("role","status");
  panel.setAttribute("aria-live","polite");
  panel.style.cssText="margin-top:10px;padding:12px;border:1px solid rgba(56,189,248,.28);border-radius:10px;background:rgba(15,23,42,.55);font-size:12px;color:#CBD5E1";
  const line=document.createElement("p");
  line.style.cssText="margin:0;line-height:1.6";
  panel.append(line);
  const retry=document.createElement("button");
  retry.type="button";
  retry.className="btn small";
  retry.style.marginTop="8px";
  retry.hidden=true;
  const refresh=()=>{
    if(summary.demo){
      line.textContent="Demo mode: passes were created locally. Email delivery is available only for live, signed-in organiser accounts.";
      retry.hidden=true;
      return;
    }
    if(summary.eligible===0){
      line.textContent="Passes created. No valid email addresses were found in the selected contact column, so no emails were sent.";
    }else{
      line.textContent="Bulk pass email results — provider accepted: "+summary.sent+"; already sent / processing: "+summary.already+"; failed: "+summary.failed.length+"; skipped (missing or invalid email): "+summary.skipped+".";
    }
    retry.hidden=summary.failed.length===0;
    retry.textContent=summary.failed.length?"Retry "+summary.failed.length+" failed email"+(summary.failed.length===1?"":"s"):"";
  };
  retry.addEventListener("click",async()=>{
    if(retry.disabled||!summary.failed.length)return;
    const pending=summary.failed.slice();
    retry.disabled=true;
    retry.textContent="Retrying email…";
    try{
      const again=await sendGeneratedPassEmails(eventId,pending,progress=>{
        retry.textContent="Retrying email… "+progress.completed+"/"+progress.eligible;
      });
      summary.sent+=again.sent;
      summary.already+=again.already;
      summary.failed=again.failed;
    }finally{
      retry.disabled=false;
      refresh();
    }
  });
  panel.append(retry);
  refresh();
  host.append(panel);
}

// Helper: Insert passes with smart fallback (tier column omission & localBackend cache fallback)
async function insertPassesWithFallback(eventId,passList){
  const batch=passList.map(p=>({event_id:eventId,name:p.name,contact:p.contact||"",tier:p.tier||"Standard"}));
  try{
    if(localBackend.isDemoSession()||!sb){localBackend.addPasses(batch);return {data:batch,error:null};}
    // Never fabricate local passes after a production permission/capacity/network failure.
    const {data,error}=await sb.from("gp_passes").insert(batch).select("id,name,contact,tier,token,created_at");
    if(error)throw error;
    if(!Array.isArray(data)||data.length!==batch.length)throw new Error("Pass issuance not confirmed. Refresh before retrying.");
    return {data,error:null};
  }catch(error){return {data:null,error:{message:error?.message||"Pass issuance failed. Refresh before retrying."}};}
}

async function generate(state) {
  const up = state.upload;
  const list = up.res.passes;
  const slot = view.querySelector("#regSlot");
  const total = list.length;
  if(state.issuing)return;
  const activeNames=new Set(activePassTypes(state).map(p=>p.name));
  if(!activeNames.size)return toast("This event has no active pass types. Open Pass Types, activate or create a pass type, then retry the CSV import.","x");
  const invalidTier=list.find(p=>!activeNames.has(p.tier));
  if(invalidTier)return toast("Pass type '"+invalidTier.tier+"' is not active for this event. Select an active event pass type in the CSV import preview.","x");
  if(total>capacityRemaining(state))return toast("Import exceeds available capacity. Increase the limit or reduce the roster.","x");
  state.issuing=true;
  slot.innerHTML = `
    <div class="row" style="min-height:60px"><span style="width:30px;height:36px;display:block">${I.doc}</span><span class="grow">${esc(up.fileName)} · ${plural(total, "pass", "passes")}</span></div>
    <div class="btn-primary" aria-live="polite" style="cursor:progress">
      <span class="tix">${I.ticket}</span>
      <span class="label"><span class="gen-count" id="gc" style="color:#fff;font-size:inherit">0</span> / ${total} passes<small>Making unguessable links…</small></span>
      <span class="spinner"></span>
    </div>`;
  const gc = slot.querySelector("#gc");
  let done = 0, shown = 0, failed = null;
  const createdPasses = [];
  const tick = () => {
    if (shown < done) { shown += Math.max(1, Math.ceil((done - shown) / 6)); gc.textContent = Math.min(shown, done); }
    if (shown < total && !failed) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  for (let i = 0; i < total; i += 100) {
    const batch = list.slice(i, i + 100).map((p) => ({
      event_id: state.ev.id,
      name: p.name,
      contact: p.contact,
      tier: p.tier || "Standard"
    }));
    const res = await insertPassesWithFallback(state.ev.id, batch);
    if (res.error) {
      failed = res.error;
      break;
    }
    if (res.data) {
      state.passes.push(...res.data);
      createdPasses.push(...res.data);
      done += res.data.length;
    }
  }
  await new Promise((r) => setTimeout(r, 450));
  gc.textContent = done;
  let emailSummary=null;
  if(createdPasses.length){
    if(localBackend.isDemoSession()||!sb){
      emailSummary={eligible:0,sent:0,already:0,skipped:createdPasses.length,failed:[],completed:0,demo:true};
    }else{
      const progressLabel=slot.querySelector(".label small");
      emailSummary=await sendGeneratedPassEmails(state.ev.id,createdPasses,progress=>{
        if(progressLabel)progressLabel.textContent="Sending digital passes by email: "+progress.completed+"/"+progress.eligible;
      });
    }
  }
  state.upload = null;
  state.issuing=false;
  if(view.dataset.event!==state.ev.id||!slot.isConnected)return;
  if (failed) toast(`Stopped after ${done}: ${failed.message}`, "x");
  else if(emailSummary)toast(`${plural(done, "pass", "passes")} ready · ${emailSummary.sent} email(s) accepted · ${emailSummary.failed.length} failed`);
  else toast(`${plural(done, "pass", "passes")} ready`);
  renderReg(state); renderStat(state); renderAnalytics(state); renderPassTools(state); renderList(state);
  if(emailSummary)appendBulkPassEmailSummary(state.ev.id,emailSummary);
}

function detectFraudAlerts(state) {
  const allScans = state.scans || [];
  if (!allScans.length) return [];
  const byPass = new Map();
  for (const s of allScans) {
    if (!byPass.has(s.pass_id)) byPass.set(s.pass_id, []);
    byPass.get(s.pass_id).push(s);
  }
  const passMap = new Map(state.passes.map(p => [p.id, p]));
  const alerts = [];
  for (const [passId, list] of byPass.entries()) {
    if (list.length < 2) continue;
    list.sort((a, b) => new Date(a.scanned_at) - new Date(b.scanned_at));
    const gates = [...new Set(list.map(s => s.gate || "Gate 1"))];
    const p = passMap.get(passId);
    const name = p ? p.name : "Unknown Pass";
    let rapid = false;
    for (let i = 1; i < list.length; i++) {
      const diffSec = (new Date(list[i].scanned_at) - new Date(list[i - 1].scanned_at)) / 1000;
      if (diffSec <= 60) { rapid = true; break; }
    }
    if (gates.length > 1 || rapid) {
      alerts.push({
        name,
        gates,
        count: list.length,
        rapid,
        crossGate: gates.length > 1,
        lastAt: list[list.length - 1].scanned_at
      });
    }
  }
  return alerts.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt)).slice(0, 6);
}

// ── gate analytics & peak rush charts ──
function renderAnalytics(state){
  const slot=view.querySelector("#analyticsSlot");if(!slot)return;
  const now=Date.now(),scans=[...state.first.values()],gates=new Map(),buckets=[0,0,0,0,0];
  for(const scan of scans){const g=scan.gate||"Gate 1";gates.set(g,(gates.get(g)||0)+1);const age=now-new Date(scan.scanned_at).getTime();if(age>=0&&age<3000000)buckets[4-Math.floor(age/600000)]++;}
  const peak=Math.max(...buckets),max=Math.max(peak,1),velocity=(buckets[4]/10).toFixed(1);
  const names=new Map(state.passes.map(p=>[p.id,p.name]));
  const recent=state.scans.slice().filter(x=>Number.isFinite(new Date(x.scanned_at).getTime())).sort((a,b)=>new Date(b.scanned_at)-new Date(a.scanned_at)).slice(0,8);
  const alerts=detectFraudAlerts(state);
  slot.innerHTML=`<div class="eo-analytics-head"><div><p class="eo-overline">SCAN TELEMETRY</p><h3>Gate activity</h3><p>Recorded admissions, recent activity and repeat-scan patterns.</p></div><span class="eo-context">Last 50 minutes</span></div><div class="eo-analytics-kpis"><div><span>Admissions / min</span><strong>${velocity}</strong><small>Last 10 minutes</small></div><div><span>Gates with admissions</span><strong>${gates.size}</strong><small>Recorded, not online status</small></div><div><span>Repeat scans</span><strong>${state.bounced||0}</strong><small>Not unique attendees</small></div></div><div class="eo-analytics-grid"><div class="eo-chart-card"><div class="eo-chart-title"><h4>Admission volume</h4><span>Peak ${peak}</span></div><div class="eo-chart" role="img" aria-label="Admissions over five ten-minute intervals: ${buckets.join(", ")}">${buckets.map((n,i)=>`<div class="eo-chart-col"><strong>${n}</strong><div class="eo-bar-space"><i style="height:${100*n/max}%"></i></div><span>${["50–40m","40–30m","30–20m","20–10m","0–10m"][i]}</span></div>`).join("")}</div></div><div class="eo-chart-card"><div class="eo-chart-title"><h4>Gate distribution</h4><span>${scans.length} admissions</span></div>${gates.size?[...gates.entries()].sort((a,b)=>b[1]-a[1]).map(([g,n])=>`<div class="eo-gate-row"><div><strong>${esc(g)}</strong><span>${n}</span></div><div class="eo-track"><i style="width:${100*n/scans.length}%"></i></div></div>`).join(""):'<p class="eo-empty">No admissions recorded yet.</p>'}</div></div><div class="eo-activity-grid"><section class="eo-chart-card"><div class="eo-chart-title"><h4>Recent scan activity</h4><span>Latest ${recent.length}</span></div>${recent.length?`<ul class="eo-activity">${recent.map(r=>`<li><span class="eo-scan-icon ${r.is_first?"accepted":"repeat"}">${pmIcon(r.is_first?"check":"clock")}</span><div><strong>${esc(names.get(r.pass_id)||"Unknown attendee")}</strong><small>${esc(r.gate||"Gate 1")} · ${esc(fmtTime(r.scanned_at))}</small></div><span class="${r.is_first?"eo-accepted":"eo-repeated"}">${r.is_first?"Admitted":"Repeat"}</span></li>`).join("")}</ul>`:'<p class="eo-empty">Scan activity appears here after the first recorded check-in.</p>'}</section><section class="eo-chart-card"><div class="eo-chart-title"><h4>Admission audit</h4><span class="${alerts.length?"eo-repeated":"eo-accepted"}">${alerts.length?alerts.length+" flagged":"No patterns flagged"}</span></div><p class="eo-audit-note">Potential cross-gate or rapid repeat patterns. These are signals for review, not proof of fraud.</p>${alerts.length?`<ul class="eo-activity">${alerts.map(r=>`<li><div><strong>${esc(r.name)}</strong><small>${esc(r.gates.join(" → "))} · ${esc(fmtTime(r.lastAt))}</small></div><span class="eo-repeated">${r.crossGate?"Cross-gate":"Rapid repeat"} · ${r.count}×</span></li>`).join("")}</ul>`:'<p class="eo-empty">No suspicious patterns identified in the current records.</p>'}</section></div>`;
}

// ── checked-in counter & live event statistics ──
function renderStat(state,bump=false){
  updateOrbitMetrics(state);
  const el=view.querySelector("#stat");if(!el)return;
  const total=state.passes.length,checked=state.passes.filter(p=>state.first.has(p.id)).length,pending=total-checked,pct=total?Math.round(checked/total*100):0;
  const categories=new Map();
  for(const p of state.passes){const tier=getTier(p),key=tier.id||"standard";const row=categories.get(key)||{label:tier.shortLabel||"Standard",total:0,checked:0};row.total++;if(state.first.has(p.id))row.checked++;categories.set(key,row);}
  el.innerHTML=`<div class="eo-attendance"><div class="eo-attendance-primary"><p class="eo-overline">ADMISSION PROGRESS</p><h3>Check-in performance</h3><div class="eo-ring" role="img" aria-label="${pct}% checked in" style="--eo-pct:${pct}%"><div><strong id="snum">${pct}%</strong><small>admitted</small></div></div><p><strong>${checked.toLocaleString()}</strong> of ${total.toLocaleString()} passes checked in</p><div class="eo-ring-legend"><span><i></i> Admitted · ${checked}</span><span><i></i> Pending · ${pending}</span></div></div><div class="eo-tier-breakdown"><p class="eo-overline">CATEGORY BREAKDOWN</p><h3>Attendance by pass type</h3>${categories.size?[...categories.entries()].map(([key,row])=>`<div class="eo-tier-row"><div><span class="eo-tier-dot eo-tier-${esc(key)}"></span><strong>${esc(row.label)}</strong><span>${row.checked} / ${row.total}</span></div><div class="eo-track"><i class="eo-tier-${esc(key)}" style="width:${row.total?100*row.checked/row.total:0}%"></i></div></div>`).join(""):'<p class="eo-empty">Issue passes to see the category breakdown.</p>'}<div class="eo-repeat"><span>${pmIcon("shield")} Repeat scans recorded</span><strong>${state.bounced||0}</strong></div></div></div>`;
  el.setAttribute("aria-label","Checked in "+checked+" of "+total);
  if(bump&&!matchMedia("(prefers-reduced-motion: reduce)").matches)el.querySelector("#snum")?.animate?.([{opacity:.65},{opacity:1}],{duration:350});
}

// ── gate code & links ──
function renderGate(state, showQr = false) {
  const ev = state.ev, el = view.querySelector("#gatebox");
  if (!el) return;
  if (!ev.gate_code) { el.innerHTML = '<p class="orbit-panel-error">No gate code is configured for this event. Check event settings.</p>'; return; }
  const fullGateUrl = gateUrl(ev.gate_code);
  el.innerHTML = `
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <p class="kicker-free" style="margin:0">Gate Passcode</p>
        <a href="${esc(fullGateUrl)}" target="_blank" rel="noopener" style="font-size:12px;color:#38BDF8;font-weight:700;display:inline-flex;align-items:center;gap:4px">
          Open Gate Scanner ${I.open}
        </a>
      </div>
      <p class="gate-code ink" aria-label="Gate code ${fmtCode(ev.gate_code).split("").join(" ")}" style="font-size:38px;letter-spacing:0.08em;margin:8px 0">${fmtCode(ev.gate_code)}</p>
    </div>
    <p class="fine">Gate staff open <b>${esc(gateUrl("").replace(/#$/, "").replace(/^https?:\/\//, ""))}</b> and type this 8-character code to scan attendees. The first scan admits the attendee.</p>
    <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn small" type="button" id="cpGate">${I.copy}Copy code</button>
      <button class="btn small" type="button" id="shareGate">${I.chat}Share code</button>
      <button class="btn small" type="button" id="qrGate" aria-expanded="${showQr}">${I.qr}${showQr ? "Hide Gate QR" : "Show Gate QR"}</button>
      <button class="btn small danger" type="button" id="rot" ${canEvent("administer")?"":"hidden disabled"} style="border-color:rgba(244,63,94,0.3)">${I.refresh}New code</button>
    </div>
    ${showQr ? `<div class="gate-qr">${qrSvg(fullGateUrl, { label: "QR to join the gate", fg:"#101418",margin:4 })}<p class="fine" style="color:var(--blue);margin:0">Staff scan this with their phone camera to open the scanner with the code filled in.</p></div>` : ""}`;

  el.querySelector("#cpGate").addEventListener("click", async () => {
    (await copyText(ev.gate_code)) ? toast(`Gate code ${ev.gate_code} copied!`) : toast("Couldn't copy", "x");
  });

  el.querySelector("#shareGate").addEventListener("click", async () => {
    const shareText = `EntryGo Gate Code for ${ev.name}:
Code: ${fmtCode(ev.gate_code)}
Direct Link: ${fullGateUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Gate Access - ${ev.name}`, text: shareText, url: fullGateUrl });
        return;
      } catch {}
    }
    (await copyText(shareText)) ? toast("Gate access instructions copied to clipboard!") : toast("Couldn't copy", "x");
  });

  el.querySelector("#qrGate").addEventListener("click", () => renderGate(state, !showQr));

  let armed = 0;
  el.querySelector("#rot").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if(!canEvent("administer"))return;
    if (Date.now() - armed > 4500) {
      armed = Date.now();
      b.innerHTML = `${I.refresh}⚠️ Tap again: old code stops working immediately!`;
      b.style.borderColor = "#F43F5E";
      b.style.color = "#FDA4AF";
      setTimeout(() => { if (b.isConnected) { b.innerHTML = `${I.refresh}New code`; b.style.borderColor = ""; b.style.color = ""; } }, 4500);
      return;
    }
    b.disabled = true;
    let data;
    if (localBackend.isDemoSession() || !sb) {
      data = Math.random().toString(36).substring(2, 10).toUpperCase();
      localBackend.saveEvent({ id: ev.id, gate_code: data });
    } else {
      const res = await sb.rpc("gp_rotate_code", { p_event: ev.id });
      if (res.error || !res.data) { b.disabled = false; return toast(res.error?.message || "Couldn't change the code", "x"); }
      data = res.data;
    }
    ev.gate_code = data;
    if(eventAccess&&view.dataset.event===ev.id)eventAccess.gate_code=data;
    if(view.dataset.event===ev.id){renderGate(state, showQr);updateOrbitMetrics(state);}
    toast("New gate code active. Previous code has been revoked.");
  });
}

// ── passes: tools + list ──

function maskContact(contact) {
  if (!contact) return "no contact";
  const c = contact.trim();
  if (isEmail(c)) {
    const parts = c.split("@");
    if (parts[0].length <= 2) return `${parts[0][0]}***@${parts[1]}`;
    return `${parts[0].slice(0, 2)}***${parts[0].slice(-1)}@${parts[1]}`;
  }
  if (isPhone(c)) {
    const d = c.replace(/\D/g, "");
    if (d.length >= 10) {
      return `${d.slice(0, 2)}••••••${d.slice(-2)}`;
    }
  }
  return c;
}

function renderPassTools(state) {
  const el=view.querySelector("#passTools");
  updateOrbitMetrics(state);
  if(!el)return;
  const total=state.passes.length,checked=state.first.size;
  const opts=(items,value)=>items.map(([v,l])=>`<option value="${esc(v)}" ${String(value)===String(v)?"selected":""}>${esc(l)}</option>`).join("");
  const typeOptions=passTypeOptions(state.passTypes,state.passes);
  const typeFilterOptions=[["all","All pass types"],...typeOptions.map(t=>[t.name,t.name+(t.archived?" (legacy)":t.active?"":" (inactive)")])];
  el.innerHTML=`<div class="pm-command"><div class="pm-action-scope"><label for="pmScope">Action scope</label><select id="pmScope" class="pm-select">${opts([["filtered","Filtered results"],["selected","Selected passes"],["all","All event passes"]],state.scope)}</select><span id="pmActionCount" class="pm-count"></span></div><div class="pm-command-buttons"><button class="orbit-btn orbit-primary" type="button" id="cpAll">${I.copy} Copy links</button><button class="orbit-btn" type="button" id="csv">${I.download} Export existing CSV</button><button class="orbit-btn orbit-primary" type="button" id="csvBulk" title="Email, phone, pass link, event name, local schedule and venue for external bulk-mail tools">${I.download} Export Bulk-Mail CSV</button><button class="orbit-btn" type="button" id="printBadgesBtn">${I.ticket} Design &amp; print badges</button><button class="orbit-btn" type="button" id="pmDelete" style="border-color:#8a3f52;color:#ff9caf;background:rgba(125,32,54,.13)" title="Delete passes in the selected action scope">${I.trash} Delete passes</button></div></div>
  <div class="pm-filterbar"><div class="pm-tabs" id="statusPills" role="group" aria-label="Admission filter">${[["all","All",total],["in","Checked in",checked],["out","Pending",Math.max(0,total-checked)]].map(([v,l,n])=>`<button type="button" data-status="${v}" class="pm-tab ${state.filterStatus===v?"active":""}" aria-pressed="${state.filterStatus===v}">${l} <span class="pill-badge">${n}</span></button>`).join("")}</div><span class="pm-selection" id="pmSelection"></span><button class="pm-text-btn" id="pmClearSelection" type="button">Clear selection</button></div>
  <div class="pm-filters"><label class="pm-search"><span>${I.search}</span><input id="filter" type="search" placeholder="Search name, contact or tier" aria-label="Search attendees" value="${esc(state.filter)}" autocomplete="off"></label><label><span class="pm-label">Pass type</span><select id="pmTier" class="pm-select">${opts(typeFilterOptions,state.filterTier)}</select></label><label><span class="pm-label">Sort by</span><select id="pmSort" class="pm-select">${opts([["recent","Newest first"],["old","Oldest first"],["name","Name A–Z"],["nameDesc","Name Z–A"]],state.sort)}</select></label><button class="pm-text-btn" type="button" id="pmReset">Reset filters</button></div>`;
  const bind=(id,fn,event="click")=>el.querySelector("#"+id).addEventListener(event,fn);
  const resetPage=()=>{state.page=1;renderList(state);};
  bind("pmScope",e=>{state.scope=e.target.value;pmSync(state);},"change");
  bind("cpAll",async()=>{const list=pmActionList(state).filter(p=>p.token);if(!list.length)return toast("No valid links in this selection.","x");(await copyText(list.map(p=>p.name+": "+passUrl(p.token)).join("\n")))?toast(plural(list.length,"link")+" copied"):toast("Couldn't copy links.","x");});
  bind("csv",()=>{const list=pmActionList(state);if(!list.length)return;const safe=v=>/^[=+@\-\t\r]/.test(String(v??""))?"'"+v:String(v??"");const rows=[["name","contact","tier","pass_link","checked_in_at","gate"],...list.map(p=>{const scan=state.first.get(p.id);return [safe(p.name),safe(p.contact),safe(p.tier),p.token?passUrl(p.token):"",scan?.scanned_at||"",safe(scan?.gate)];})];const slug=state.ev.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"event";download(slug+"-passes.csv",toCsv(rows));});
  bind("csvBulk",async()=>{
    const list=pmActionList(state);
    if(!list.length)return toast("No passes match the selected scope.","x");
    const button=el.querySelector("#csvBulk");button.disabled=true;button.setAttribute("aria-busy","true");
    const registrations=new Map();
    let enrichmentUnavailable=false;
    try{
      // Only organisers with registration-review access can read private answers.
      // Other staff export the email OR phone present in the issued pass contact field.
      if(sb&&!localBackend.isDemoSession()&&canEvent("registrations")){
        for(let start=0;start<list.length;start+=150){
          const ids=list.slice(start,start+150).map(p=>p.id);
          const {data,error}=await sb.from("gp_registrations")
            .select("pass_id,contact,answers").eq("event_id",state.ev.id).in("pass_id",ids);
          if(error){enrichmentUnavailable=true;break;}
          for(const r of data||[])if(r.pass_id)registrations.set(r.pass_id,r);
        }
      }
      const options={passes:list,event:state.ev,scans:state.first,registrations,passLink:passUrl};
      const rows=bulkMailRows(options);
      const csv=bulkMailCsv(options);
      const slug=state.ev.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"event";
      download(slug+"-bulk-mail.csv",csv);
      const missing=rows.slice(1).filter(row=>!row[1]).length;
      toast("Bulk-Mail CSV exported · "+list.length+" passes"+(missing?" · "+missing+" missing email":"")+(enrichmentUnavailable?" · extra registration fields unavailable":""));
    }catch(error){toast(error?.message||"Could not export Bulk-Mail CSV.","x");}
    finally{if(button.isConnected){button.disabled=false;button.removeAttribute("aria-busy");}}
  });
  bind("printBadgesBtn",()=>printBadges(state,pmActionList(state)));
  bind("pmDelete",()=>deletePassesFromDirectory(state,pmActionList(state).map(p=>p.id)));
  bind("filter",e=>{state.filter=e.target.value;resetPage();},"input");
  bind("statusPills",e=>{const b=e.target.closest("[data-status]");if(!b)return;state.filterStatus=b.dataset.status;el.querySelectorAll("[data-status]").forEach(x=>{const active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-pressed",String(active));});resetPage();});
  bind("pmTier",e=>{state.filterTier=e.target.value;resetPage();},"change");
  bind("pmSort",e=>{state.sort=e.target.value;resetPage();},"change");
  bind("pmReset",()=>{Object.assign(state,{filter:"",filterStatus:"all",filterTier:"all",sort:"recent",page:1});renderPassTools(state);renderList(state);});
  bind("pmClearSelection",()=>{state.selected.clear();renderList(state);});
  pmSync(state);
}

function rowHtml(state,p){
  const scan=state.first.get(p.id),tier=getTier(p);
  const cur=String(p.tier||"Standard").trim()||"Standard";
  const initials=(p.name||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
  return `<li data-id="${esc(p.id)}" class="${state.selected.has(p.id)?"pm-row-selected":""}"><label class="pm-check"><input type="checkbox" data-pm-select="${esc(p.id)}" ${state.selected.has(p.id)?"checked":""} aria-label="Select ${esc(p.name)}"></label><div class="pm-person"><span class="pm-avatar" aria-hidden="true">${esc(initials||"?")}</span><div><strong>${esc(p.name)}</strong><small>${esc(maskContact(p.contact))}</small></div></div><div class="pm-tier-cell"><span class="pm-mobile-label">Pass type</span><select class="pm-tier pm-tier-${esc(tier.id)}" data-change-tier="${esc(p.id)}" aria-label="Change tier for ${esc(p.name)}">${([...new Set([cur,...passTypeOptions(state.passTypes,state.passes).filter(t=>t.active).map(t=>t.name)])]).map(v=>`<option value="${esc(v)}" ${v===cur?"selected":""}>${esc(v)}</option>`).join("")}</select></div><div class="pm-admission"><span class="pm-mobile-label">Admission</span><span class="pm-state ${scan?"pm-in":"pm-out"}"><i></i>${scan?"Checked in":"Pending"}</span>${scan?`<small>${esc(fmtTime(scan.scanned_at))} · ${esc(scan.gate||"Gate 1")}</small>`:""}</div><div class="pm-row-actions">${p.token?`<button class="pm-icon-btn" type="button" data-copy="${esc(p.token)}" title="Copy pass link" aria-label="Copy pass link">${I.copy}</button><a class="pm-icon-btn" href="${esc(passUrl(p.token))}" target="_blank" rel="noopener noreferrer" title="Open digital pass" aria-label="Open digital pass">${I.open}</a>`:"<span class='pm-muted'>No QR</span>"}<button class="pm-icon-btn" type="button" data-delete-pass="${esc(p.id)}" title="Delete this pass" aria-label="Delete pass for ${esc(p.name)}" style="border-color:#713b4c;color:#ff9caf;background:rgba(125,32,54,.14)">${I.trash}</button></div></li>`;
}

function filteredPasses(state){
  const q=String(state.filter||"").toLowerCase().trim(),status=state.filterStatus||"all",tier=state.filterTier||"all";
  return state.passes.filter(p=>{
    const checked=state.first.has(p.id),t=getTier(p);
    if(["in","checked"].includes(status)&&!checked)return false;
    if(["out","pending"].includes(status)&&checked)return false;
    if(!passHasType(p,tier))return false;
    return !q||[p.name,p.contact,p.tier,t.shortLabel].some(v=>String(v||"").toLowerCase().includes(q));
  }).sort((a,b)=>state.sort==="name"?String(a.name).localeCompare(String(b.name)):state.sort==="nameDesc"?String(b.name).localeCompare(String(a.name)):state.sort==="old"?String(a.created_at||"").localeCompare(String(b.created_at||"")):String(b.created_at||"").localeCompare(String(a.created_at||"")));
}

function printBadges(state, list) {
  if (!Array.isArray(list) || !list.length) return toast("No passes match the current filter.", "x");
  const { ev } = state;
  let brand = {};
  try { brand = JSON.parse(localStorage.getItem("gp_brand_" + ev.id) || "{}") || {}; } catch {}
  const hex = value => /^#[0-9a-f]{6}$/i.test(value || "") ? value : "";
  const accent = hex(ev.brand_accent) || hex(brand.accent) || "#345b45";
  const tagline = String(ev.brand_tagline || brand.tagline || "").trim();
  const designKey = "gp_badge_design_" + ev.id;
  const themes = ["signature","midnight","festival","minimal","executive","summit","studio","monograph"];
  const patterns = ["rings","grid","diagonal","contour","dots","none"];
  const defaults = { theme:"signature", primary:accent, secondary:hex(brand.accent2)||"#b8f579", pattern:"rings", heading:"EVENT / ADMISSION PASS", tagline:tagline||"Great events. Seamless entry.", logo:true, ink:false, format:"classic", typography:"theme", guides:false, tierStyle:"chip" };
  let saved={}; try { saved=JSON.parse(localStorage.getItem(designKey)||"{}")||{}; } catch {}
  const clean = v => ({theme:themes.includes(v.theme)?v.theme:defaults.theme,primary:hex(v.primary)||defaults.primary,secondary:hex(v.secondary)||defaults.secondary,pattern:patterns.includes(v.pattern)?v.pattern:defaults.pattern,heading:typeof v.heading==="string"?v.heading.slice(0,36):defaults.heading,tagline:typeof v.tagline==="string"?v.tagline.slice(0,80):defaults.tagline,logo:typeof v.logo==="boolean"?v.logo:defaults.logo,ink:v.ink===true,format:["classic","ticket","large","compact","economy"].includes(v.format)?v.format:"classic",typography:["theme","modern","editorial","mono"].includes(v.typography)?v.typography:"theme",guides:v.guides===true,tierStyle:["chip","band"].includes(v.tierStyle)?v.tierStyle:"chip"});
  let design=clean(saved);
  const eventLogo=/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(brand.logo||"")&&brand.logo.length<=180000?brand.logo:"";
  const title = String(ev.name || "Event");
  const date = ev.starts_at && Number.isFinite(new Date(ev.starts_at).getTime()) ? eventSchedule(ev) : "Date to be announced";
  const pageCount = Math.ceil(list.length / 4);
  const formats={classic:{count:4,label:"Classic · 93 × 136 mm"},ticket:{count:2,label:"Wide ticket · 190 × 105 mm"},large:{count:1,label:"Large credential · 130 × 190 mm"},compact:{count:6,label:"Compact badge · 93 × 89 mm"},economy:{count:8,label:"Economy ticket · 93 × 66 mm"}};
  const palettes = {
    vip: ["#765115","#ead19a","VIP"],
    standard: ["#345b45","#c9e8c3","STANDARD"],
    volunteer: ["#255783","#c5ddf4","VOLUNTEER"],
    backstage: ["#5c4385","#ded0f5","BACKSTAGE"],
    custom: ["#5c4385","#ded0f5","ACCESS"]
  };
  const card = (p, index) => {
    const tier = getTier(p);
    const name = String(p.name || "Unnamed attendee");
    const used = state.first.has(p.id);
    const token = String(p.token || "");
    const ref = token ? token.slice(0,6) + "…" + token.slice(-4) : "Unavailable";
    let qr = ""; if(token){try{qr=qrSvg(passUrl(token), {fg:"#101418",margin:4,label:"Entry QR for " + name});}catch{ /* Preflight flags an unrenderable credential. */ }}
    const nameSize = name.length > 72 ? "longest" : name.length > 36 ? "long" : "";
    const catalog=state.passTypes.find(t=>t.name===p.tier);
    const [presetColor,tierTint,tierMark] = palettes[tier.id] || palettes.custom;
    const tierColor=hex(catalog?.color)||presetColor;
    const eventSize = title.length > 75 ? "longest" : title.length > 42 ? "long" : "";
    return `<article class="print-badge" data-qr-ready="${qr?"yes":"no"}" style="--event-accent:${accent};--tier-color:${tierColor};--tier-tint:${tierTint}">
      <header class="badge-mast">
        <div class="mast-art" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="badge-top"><span class="print-brand"><span class="print-brand-mark" aria-hidden="true"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAAASFBMVEV6798g+skO1NRGjuwKkNo3XN2DPPVELMcSHFADCRcBFSABChcDBhcCBREBBhUABhMCBBUBBBMAAxMBBQ4BBA4BAwwAAgwAAQdTt0NvAAAO7klEQVR42q1bh2LbuBJkJEoCO0i0///Ttw2NRcX34NiJcrFmMDtbAPoaO12tZVqWGVc3d1034OffVrdbYzfm1UzXBCI+Exiu8XtZnxiMiUCm0NgJP87xl3nB7V9B9/yrXt+oUEoABMzV/pHAgltnAl215z3wexolehUBJDAZay4iAAKcav8OeVmGEwrdUFLA1UUCp+jiv+7ceZfwZuiVUn1vSaJrGdL+u7ExEANzQGcHdu89t9/80qvbP1y3tl8OInSVCh3Dd11jIrzZG3CeT313uX/V/surHSYy6BsrSAiMuUiAE/XfhD5uPq1bH/aOLDQYowRYB8xJAermpTum34X1h6HafFwq/vO8/31RokJ0VGAh+33vvf3mkwhqPuRkt4/CWQhO9f8q8kcR9l4sitElATDA8G34rzafneBLBhF9ztVwTwAy8CwAv28+ieD7MwopDZqTIvCNAMPHzaeEPCUwlmloyyqwYArsGPwHeApDwSARmHcKVATeb3/4TvuCwdYfWwKCz0LAGFvW4wODOud/2Xz0Qeh3CoyRwNxYDAE2BBEBLXCpAPy5/RkeVu5MqSV3MxHQQMBgO45NEfvQFTw0m/aG62cCioPQpQjM8zgjgxkI4DJIg6Kw7BWoel1cvxK41QrM3UgM9DjNDeMjAXLBsqfA8NMgm/8bg1tfdSNEhy8z4NFAIhoUo1hNADprDf87gSoNedJmAhOHgIMQJ5EafzEH+B8Z3NSuDqD8RAB+NZiDJhKQUaDov244Qf+JAMD7Eh93LwRAAkxDwxIkC+RJaLGw+fbWtn9n0KrFDuVEQNoLA1IgReDgADcBOq+/EoDZcC47wUwEcBKKEszRAxgBExlgEHyf4Nu/BQG0t8NxHmD/zaj0BHN/QcCYeB5bBmML+HMCt4/w03EeGhI4+B3WjB6wpQfoOALWa+v1K4NWDfPhkDSn3c/MYCECRRZGDyz9N/i3N6Gfzg6sXAFEg4UlGHMptkUzar8icLvSfhnOTonzkOA5ACtmXeNI/sICyxBU2/5Vgpsalosz6jwXAqyET5XQxWIcBTgY4HsJIOuH80NylzZPDljXOH3EEFgjI8mpAN8RaDnt8uR0sn8OPn4kAoZKoYlnRCDQfk3gdsz6E2zGH0SAwoGigOGRxFxa8AsGN7X44e0dyRxLQKoBQsAUZZDrUP8LgRuH3krBP4fvSgsuJTx7wMg4Qv0YylD7AwO6DPDT9d1QbELSf+jap2TQGEnCfC0z7DDfJiKEPkzvL+mkCo5jVGBap0MIrMmtsD8BuyKgBn8OSxdMBE4TGC6JAm2/SEMZB2gawghADb8O+I6V8uGAS1/khgXeDHDxYxiTB9ZlrT1gZBqLdfBbAm0fcPdLQl6qxWgDbR0ZDHQM0ciACKwVgTQO4yTQfwMPobdxryV2uuJCBrD3keihDtEDEAOisBaV0EzlQN5/of1QwMfihr9MKqiyfQmNECAOS4kvaZgV+IJAq0Kwsk0Bl9JqOJ3RUsucwIXCyKdBjsFa14E8i30mAKEPBGci6fReVE9RUeyw0w6fKbANae0JSNw+EIDd+2XBb5CTHHywg7mQxPkK1zrGg40oID6AXpiTwDYxC/OR4JpA+1ABZnU+yaXqNUVB6A2LNc31PV2SYMkWEAVSDN4RaB+APyV0qd9LJrFU8NZuK4iQKYyRQBGAOA98DkHbvh4PqPomds94kGEGVMTgy5Y1mOwKDNYx9ciKwHpCYL1WADb/aB9ggMkVM3S8baEiOseDPz4AobfckAAmox7HisC8JwBpCP6NSTD3R3jcPSwm4BxOcSakBWV/cumVF3woNyvkog+9uqtRMwWE35YdgTgQiweAwL+i293aF8AnAtaxBsbhkwFecN4yXXrVg8k3jMW6DuPm+/aOS/W6MGGRiI3Nbt4TwF5fwCcFqHSGJq3X1od7enUPHQRzs9s8h1W199udl9pyOUb0SIDG8qnIQyLwj361L0Xwgg8EUH9YZulcJnD3vW1KApDpG0Tf48n+ntZL90RARxescR4wxUy+CIEbw1f4EgImgAqQ5AjZ+/JVp2fED22BThroqMHCQUAKjZOZGPOWj6YUgn83hC/1LwggX4dQcxcCQdJX0838ihqxVzv8+8NjM9AShG2lwwmFQArotNFIxgqoI342IRNoAO5FkJa+Ns1jSgTGsb3vVxdtqPW2sQtt4/LJBDIXGNgBw0/4jxqfCDCDJRJA2Lu6v1TziK8Cjn/j1h/w733uiBAjTgQiQJlt08kM9X+d4AOBRQhICCDoAYPfNJCUnl/dPd5Ed5u6IkD3k6kcNVRZqIHCu9JzXAhBe4qPBLjSmmk2DaL2CE4E+IEhmnBDpYdTAnpM5XDBQrkRAReLC4VhWaESqjN4UWCSESonHhGYUiUI1wREAY0KcDFaG05sGykQgZbhTwjMU2wFRSFSPaCmUvQKeA/9NgQj4bMPhYDLTdz1t8fp/pmAdDsTcilWgH1/xBeTpXsw/c4Do17BhpSJjQhAItCAHvr2fP9EYMOiSVmDfWcYsNeIDgEglfcT5eAwvlOA0mBdWAGbGPA4lwi0FwTYr7MHBvNgvUoE6IvfxmsFognBBNvMiRhDIARcJnByQFVeCDhMltj9SALYfIcpoF5KowfGEw88kwl1TMOlJCA6+P4CngisG9cNl0wIQzrWQPiDDqqRSogE4F0q+GcmwMWYOkJFgGTwwxU+hmCdeOwuCXSOROh9JKBXDa2QdCzggUAKASWieMB5j8g+hWG4gBcPUB5wL+j7ru9fAOmlG77gtwfMA5mAUHhWBDACepmlEtLynmlgVRrfEtjYhOOUS3Fzx1qguCT0PdT6TXMIZD2fFYFUh6aSQNLAz+8JbFivV+4F3JBw9UFFQ0B6az3qSwI8k3An2CQEngngn94SABOunIUm9T6EvYP+D6yCvYKzAxyKKgWeFYFZV5NxwxYgEhSJNwRuyo8bpUHshtCNoARDl45VmChNcCSZrwjQNKD1koZSMQBv3/kPCowbm2Cb0kimMA+KtoRDKUQhqAP+s9vQf4i/8jyCHpDgE7yjEIxvCawsQZGGYMSpl2BQGo7wL84IvALkp6YqlOfyJmYg2wA/3xJYJQ1yN7z3HbgSge9CYLLerv5IQAGBFR24xpVCEBORPPBegW2lkSCXYrXhtTuUZM1/0+O/OCPwmjQqUMKvUYGSge/aNwS0KAAI8Sy2oum832b+m43fnQm8MoFXZ0eoUDrjpxBwBqZ1qcCdCdAObf4JPHqhR1SGjjtADoA8TdW4BH/0iL3t8BMB94kAnSyQgLjAyxfC33YXA1CKbEngBenq12qlw6lPFuTPCw/cEwERoIDb3UtIhFTCf6kxwPaRVt7+WhDIVejShPF8SSFgCfidNrwIifsmLeArvMsa+gQ/hU0DZKm+wNsyBFIKPhHQCIomg4nM45bwfYkV/2aJzpY8gNprBo0WKK6KrY2FKHngLQGPwwxA+eDxQmCEFBg1w/P+WB7QevSIrroA38LAMoRWBpisid0wFWQkcJhI7oUCWtswxgBTdLXmCkc0mMwWFP5HGBDhOwTdbgcH0tnQ5YmgIPC4IACzVoYnCsqGjec8IqHJbXhM2zaZ/3Rp/hIfc6ip8IFBJFBSSAf8rdNbX8Izhx5yN42bGr+MoMyYaWXwqdo+MGjYAsFnDSKBx5GAH9UBHpxOauvxuHRaufpWDgATigUThaxAZpAInMHHZFN2G8c3JPYEDJePygOuCkGkUNzyXK4nl7tNv6Gwt6AtCcg4IKW4JtB+JpAantJvZKgTsCIQw78LAXP4rMCzWCRDv4MvGJQ5gGdMIBDgI2aBOxJ4fCTwrBeE4sKQWBK5AKcrZdfEibSshL8ReB4XZAXeDx+ikATg22w8YzUhYBYGB9VVln5cMfiaAIUC76gvCUQFfBOkDGQJwusXAs/LBTLoWoJkgdy2XRMo8mn7YIKgriT4Cf/AQQTATl4woBCADb0PcSgJ0/+NAIZCaX1gMJUKUBYUIXDXEvwBn2ToqECRB6AS2pwCRCD4QgM+Hl654G8EiMOWBCgHOEchgCDwo47kAuvOGfyZAA7FmiaT+rkapyFiE4liNA/q9Q2B5/eLjiVch2oP0O6dBCGl4hSc+r8qAG6Ec50UwlKDJj1rShZAAuAarwsV/nsIevag3T3cdI0I4MuFYy1edMFoXRF4/NmEHYxtmg9DCdpxFrABi4bs0IUwWGp55va4/1cCMJpTP6zwyYGwcwmBo2SM1YAIEAOQASnc/4MLKQU5CSt8w4+fGsdVQGSg6UzwNTEYRhgEYyF4/Ezg1W+pDO4fblMUkgKOKhKFgJ47A4WZf/ylpPAjAZiQ4v9JUQngpAxal0zoiqsaPuiRBvzNw7DBSetnBih+vh5eqwSke2ErCjgpx5KHfF/KLpjn1Ms2ovD4oRuXzVhXJYAf0rAHsAqSB5ykI37K0/8N77Ty/xYG58HH/fklA1VOyOzA/IAwsrAupWHggwGnYpJgo1tdPUpX12iG51fzkNa7cXAtrxWMTU8pmmL7Pt0ZxnuOja0ogz2+l/fqM4HdcK53KWhIBzmPNLkMUD7GOzN6kCoU6Mip8aeA8MNb9Z6A0v4Mfop7Z3i2YSpEhQ+8HFVsigMc9ykWKAU9iwAzXBKAU2J1ItBFE6wngVKBwPunP8ilnXPxKmzjqw1Neck3rb44otfwLuj6WJpOIodrpEQg//RFUQ/Tk7wtXitwQGa6ioETRsAriGdNQHV4G6TrM3F1EuQHUzsPuJoD1UMuyU4eqkMXYTes4gpw9GqZwvOVxaeWt67CobgMnCp0k9CNi4XIFUbwwadbKxfvJGHfaAj62Zh4EwcqQCTSAB68Lm6i0kk4zaCOiy92IWMQmxg04bhiTxA75AtBSz+dkm4pPT695B9m6UMATTzXL171+J+jDvD8M1BIwZgzAsghPkRJ+SA/nCTFFM+QcpSUb4h/ReeO1dqD6cT3uPlyXRDgtIhPE339Vvksf7IOqDn4LPpuXRIIEgJfPdIT/IReirYn4HPfkdbrrDE/EMgHBX6YFJOzvFwPRwbIIRZ6lwuOO93/GwI+yyCPNvNtUpY/HBnY+Ogl2v4dvDH/A9n02gEjLNNzAAAAAElFTkSuQmCC" alt=""></span>EntryGo<span>.</span></span><span class="serial"><span>PASS /</span> ${String(index+1).padStart(4,"0")}</span></div>
        <div class="badge-event" data-fit-group><p class="eyebrow badge-custom-heading">EVENT / ADMISSION PASS</p><h2 class="${eventSize}">${esc(title)}</h2><p class="event-host">${esc(ev.club || "Official event admission")}</p></div>
      </header>
      <div class="badge-body">
        <div class="tier-line" data-fit-group><span class="tier-label"><span aria-hidden="true">◆</span> ${esc(p.tier || tier.shortLabel || "Standard")}</span><span class="tier-mark" aria-hidden="true">${tierMark}</span></div>
        <div class="badge-holder" data-fit-group><p class="eyebrow">ATTENDEE</p><h3 class="${nameSize}">${esc(name)}</h3></div>
        <dl class="badge-details" data-fit-group><div><dt>DATE &amp; TIME</dt><dd>${esc(date)}</dd></div><div><dt>VENUE</dt><dd>${esc(ev.venue || "Ask your organiser")}</dd></div></dl>
      </div>
      <section class="badge-stub" aria-label="Admission QR">
        <div class="stub-perf" aria-hidden="true"></div>
        <div class="badge-scan"><div class="badge-qr">${qr || '<span class="no-qr">QR unavailable</span>'}</div><div class="scan-copy" data-fit-group><p class="eyebrow">ADMISSION</p><strong>${!qr?"QR unavailable":used?"Checked in":"Ready to scan"}</strong><span class="scan-instruction">${!qr?"Contact organiser":used?"Entry recorded":"Present QR at gate"}</span><span class="ref-label">PASS REF</span><span class="ref-value">${esc(ref)}</span></div></div>
        <footer class="badge-bottom" data-fit-group><span class="badge-security">SINGLE ENTRY</span><span class="badge-tagline">${esc(tagline || "Great events. Seamless entry.")}</span></footer>
      </section>
    </article>`;
  };
  const win = window.open("", "_blank", "width=1000,height=850");
  if (!win) return toast("Allow popups to print badges.", "x");
  try {
    const sheets = [];
    for (let i=0;i<list.length;i+=4) {
      const group=list.slice(i,i+4);
      sheets.push(`<section class="badge-sheet" aria-label="Sheet ${i/4+1} of ${pageCount}">${group.map((p,j)=>card(p,i+j)).join("")}</section>`);
    }
    win.document.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>EntryGo · Print badges · ${esc(title)}</title>
<style>
*{box-sizing:border-box}
:root{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#101925;background:#080d14}
body{margin:0}
.toolbar{position:sticky;top:0;z-index:2;background:#101925;color:#f4f7fb;border-bottom:1px solid #2b3b4b;padding:16px 24px;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
.toolbar strong{display:block;font-size:18px;letter-spacing:-.03em}.toolbar p{margin:4px 0 0;color:#aab9c8;font-size:12px}.toolbar-actions{display:flex;gap:8px;flex-wrap:wrap}.toolbar button{cursor:pointer;border-radius:8px;min-height:42px;padding:10px 16px;font:700 13px system-ui;background:#192936;border:1px solid #405365;color:#f4f7fb}.toolbar .print-action{background:#b8f579;color:#142219;border-color:#b8f579}
.preview{padding:18px;overflow-x:auto}
.badge-sheet{width:190mm;height:276mm;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:4mm;margin:0 auto 18px;background:#fff;outline:1px solid #405365;box-shadow:0 16px 48px #0005}
.print-badge{height:136mm;min-width:0;overflow:hidden;display:grid;grid-template-rows:36mm 47mm minmax(0,1fr);border:.3mm solid #8999a3;border-radius:2mm;background:white;color:#101925;break-inside:avoid;page-break-inside:avoid}
.badge-mast{position:relative;isolation:isolate;overflow:hidden;background:#14231e;color:#fff;border-top:1.8mm solid var(--event-accent);padding:3mm 4mm 2mm;display:grid;grid-template-rows:auto minmax(0,1fr);gap:2mm}
.mast-art{position:absolute;z-index:-1;right:-13mm;top:-19mm;width:57mm;height:57mm;border:.45mm solid #9bc5a240;border-radius:50%;display:grid;place-items:center;transform:rotate(-15deg)}.mast-art i{position:absolute;inset:5mm;border:.4mm solid #9bc5a240;border-radius:50%}.mast-art i:nth-child(2){inset:10mm}.mast-art i:nth-child(3){inset:15mm}
.badge-top{display:flex;align-items:center;justify-content:space-between;gap:2mm}
.print-brand{display:inline-flex;align-items:center;gap:1.2mm;font-size:17pt;font-weight:850;letter-spacing:-.07em;line-height:1}.print-brand span{color:#c6eaa8}.print-brand-mark{display:inline-flex;width:8mm;height:8mm;flex:none}.print-brand-mark img{object-fit:contain;width:100%;height:100%;display:block}.serial{font:700 7pt ui-monospace,monospace;color:#d4e4db;letter-spacing:.06em}
.eyebrow{font-size:7pt;font-weight:750;letter-spacing:.09em;color:#526174;margin:0 0 1mm;text-transform:uppercase}.badge-mast .eyebrow{color:#c6eaa8}
.badge-event{min-width:0;overflow:hidden}.badge-event h2{font-size:17pt;line-height:1.02;letter-spacing:-.045em;margin:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}.badge-event h2.long{font-size:13pt}.badge-event h2.longest{font-size:10.5pt}.event-host{font-size:7.5pt;color:#d4e4db;margin:1mm 0 0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.badge-body{padding:3mm 4mm 2.5mm;display:grid;grid-template-rows:7mm minmax(0,1fr) 14mm;gap:2mm;min-height:0}.tier-line{display:flex;align-items:center;justify-content:space-between;gap:2mm;min-width:0}.tier-label{background:var(--tier-tint);color:var(--tier-color);border:.25mm solid var(--tier-color);font-weight:850;font-size:8pt;letter-spacing:.035em;padding:1mm 2mm;border-radius:1mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:68mm}.tier-mark{font:800 7pt ui-monospace,monospace;color:var(--tier-color);letter-spacing:.05em}
.badge-holder{min-height:0;overflow:hidden;align-self:center}.badge-holder h3{font-size:23pt;line-height:1.02;letter-spacing:-.05em;margin:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.badge-holder h3.long{font-size:16pt}.badge-holder h3.longest{font-size:12pt;-webkit-line-clamp:3}
.badge-details{display:grid;grid-template-columns:1fr 1fr;gap:2mm;margin:0;padding-top:2mm;border-top:.25mm solid #d7dfe4;min-height:0}.badge-details div{min-width:0}.badge-details dt{font-size:6.5pt;font-weight:800;letter-spacing:.06em;color:#526174}.badge-details dd{font-size:8pt;line-height:1.2;font-weight:650;margin:1mm 0 0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.badge-stub{position:relative;min-height:0;background:#f5f8f6;padding:2.5mm 4mm 2mm;display:grid;grid-template-rows:minmax(0,1fr) 6mm;gap:1mm}.stub-perf{position:absolute;top:0;left:0;right:0;border-top:.4mm dashed #8999a3}.stub-perf:before,.stub-perf:after{content:"";position:absolute;top:-2.5mm;width:4.6mm;height:4.6mm;border:.25mm solid #8999a3;background:white;border-radius:50%}.stub-perf:before{left:-2.6mm}.stub-perf:after{right:-2.6mm}
.badge-scan{display:grid;grid-template-columns:38mm minmax(0,1fr);gap:3mm;align-items:center;min-height:0}.badge-qr{width:38mm;height:38mm;background:#fff;display:grid;place-items:center;flex-shrink:0;border:.25mm solid #c8d1d0}.badge-qr svg{display:block;width:100%;height:100%}.no-qr{font-size:9pt;text-align:center;color:#a33}
.scan-copy{display:grid;gap:1.3mm;overflow-wrap:anywhere;min-width:0}.scan-copy .eyebrow{font-size:6pt;margin:0;color:#526174}.scan-copy strong{font-size:14pt;letter-spacing:-.045em;line-height:1.06}.scan-copy span{font-size:7.5pt;line-height:1.25;color:#475569}.scan-copy .ref-label{font-size:6pt;font-weight:800;letter-spacing:.08em;margin-top:1mm}.scan-copy .ref-value{font:650 7pt ui-monospace,monospace;color:#101925}
.badge-bottom{display:flex;align-items:center;justify-content:space-between;gap:2mm;border-top:.25mm solid #c8d1d0;padding-top:1mm;font-size:6.5pt;color:#526174;min-height:0}.badge-security{font-size:6.5pt;font-weight:800;letter-spacing:.06em;white-space:nowrap;color:var(--tier-color)}.badge-tagline{text-align:right;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
body.ink-save .print-badge{--event-accent:#555!important;--tier-color:#333!important;--tier-tint:#fff!important}.ink-save .badge-mast{background:white;color:#101925;border-top-width:.4mm;border-bottom:.3mm solid #8999a3}.ink-save .mast-art,.ink-save .print-brand-mark{display:none}.ink-save .badge-mast .eyebrow,.ink-save .print-brand span,.ink-save .tier-label,.ink-save .tier-mark,.ink-save .badge-security{color:#333}.ink-save .serial,.ink-save .event-host{color:#475569}.ink-save .badge-stub,.ink-save .tier-label{background:white}
@page{size:A4 portrait;margin:10mm}
@media print{
 :root,body{background:#fff!important;margin:0!important;padding:0!important}
 .toolbar{display:none!important}.preview{padding:0!important;overflow:visible!important}
 .badge-sheet{margin:0!important;width:190mm;height:276mm;outline:0;box-shadow:none;break-inside:avoid;page-break-inside:avoid;break-after:page;page-break-after:always}
 .badge-sheet:last-child{break-after:auto;page-break-after:auto}
 .print-badge{print-color-adjust:exact;-webkit-print-color-adjust:exact}
}
@media(max-width:760px){.toolbar{padding:12px}.preview{padding:10px}}

/* Badge Studio: live design tokens; QR foreground and quiet zone remain unchanged. */
body{--studio-primary:#345b45;--studio-secondary:#b8f579}
.studio-toolbar{align-items:flex-start;position:relative}
.studio-brand{display:flex;align-items:center;gap:10px}.studio-brand b{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#b8f579;color:#142219;font-size:20px}
.studio-workspace{display:grid;grid-template-columns:300px minmax(0,1fr);min-height:calc(100vh - 90px);align-items:start}
.studio-controls{position:sticky;top:0;max-height:100vh;overflow:auto;background:#101925;padding:18px;border-right:1px solid #2b3b4b;color:#f4f7fb}
.studio-controls h2{font-size:18px;margin:0 0 4px;letter-spacing:-.03em}.studio-controls p{font-size:12px;line-height:1.5;color:#aab9c8;margin:0 0 14px}
.studio-group{border:0;padding:14px 0;margin:0;border-top:1px solid #2b3b4b;min-width:0}.studio-group legend{font-size:11px;font-weight:750;color:#aab9c8;text-transform:uppercase;letter-spacing:.1em;padding:0 6px 0 0}
.studio-themes{display:grid;grid-template-columns:1fr 1fr;gap:8px}.studio-theme{cursor:pointer;background:#192936;border:1px solid #405365;border-radius:10px;color:#f4f7fb;padding:8px;text-align:left;font:650 12px system-ui;display:grid;gap:6px;min-height:62px}.studio-theme[aria-pressed=true]{border-color:#b8f579;box-shadow:0 0 0 1px #b8f579}.studio-theme i{height:23px;border-radius:4px;display:block;background:var(--sample);border:1px solid #ffffff30}
.studio-field{display:grid;gap:5px;margin:0 0 10px;font-size:12px;font-weight:650}.studio-field input:not([type=checkbox]),.studio-field select{width:100%;min-height:40px;border:1px solid #405365;background:#192936;color:#f4f7fb;border-radius:8px;padding:8px;font:inherit}.studio-field input[type=color]{padding:3px;cursor:pointer}.studio-colours{display:grid;grid-template-columns:1fr 1fr;gap:10px}.studio-check{display:flex;align-items:center;gap:8px;margin:10px 0;font-size:13px}.studio-check input{accent-color:#b8f579;width:17px;height:17px}
.studio-buttons{display:flex;gap:8px;flex-wrap:wrap}.studio-buttons button{cursor:pointer;min-height:40px;padding:8px 12px;background:#192936;color:#f4f7fb;border:1px solid #405365;border-radius:8px;font:650 12px system-ui}.studio-buttons button:first-child{background:#b8f579;color:#142219;border-color:#b8f579}.studio-controls :focus-visible,.toolbar :focus-visible{outline:2px solid #b8f579;outline-offset:3px}
.studio-status{min-height:18px;margin:8px 0 0!important;color:#b8f579!important}
.studio-preview{min-width:0}.preview-label{padding:14px 18px 0;color:#aab9c8;font-size:12px}.preview{padding-top:12px}
.print-badge{--event-accent:var(--studio-primary)!important;border-radius:3mm;border-color:#9ba8ab}
.badge-mast{border-top:2mm solid var(--studio-primary);background:linear-gradient(135deg,#14231e,#14231e 55%,#243b36);padding:3mm 4mm 2mm}
.badge-mast .eyebrow,.print-brand span{color:#e4f0e9}.badge-top{gap:2mm}.print-brand-mark{background:#fff;border-radius:1.6mm;padding:.7mm;overflow:hidden}
.mast-art{border-color:var(--studio-secondary);opacity:.45}.mast-art i{border-color:var(--studio-secondary)}
.badge-body{position:relative}.badge-holder h3{letter-spacing:-.045em}.tier-label{border-radius:1.8mm}
.badge-stub{background:#f5f8f6}.badge-qr{border:0;outline:.25mm solid #c8d1d0;border-radius:1mm}.badge-qr svg{background:#fff}
body[data-theme=midnight] .badge-mast{background:linear-gradient(125deg,#10172d,#202946);border-top-color:var(--studio-secondary)}body[data-theme=midnight] .badge-body{border-left:2mm solid var(--studio-primary)}body[data-theme=midnight] .badge-stub{background:#eff2f9}
body[data-theme=festival] .badge-mast{background:linear-gradient(120deg,#23213c 10%,#39274e 65%,#212b42);border-top:3mm solid var(--studio-secondary)}body[data-theme=festival] .badge-event h2{font-weight:900;text-transform:uppercase;letter-spacing:-.035em}body[data-theme=festival] .badge-body{border-left:2.5mm solid var(--studio-primary)}body[data-theme=festival] .badge-stub{background:#faf3f8}
body[data-theme=minimal] .badge-mast{background:#fff;color:#101925;border-top:2mm solid var(--studio-primary);border-bottom:.3mm solid #b5c0c8}body[data-theme=minimal] .badge-mast .eyebrow,body[data-theme=minimal] .print-brand span,body[data-theme=minimal] .serial,body[data-theme=minimal] .event-host{color:#465361}body[data-theme=minimal] .badge-stub{background:#f7f8fa}body[data-theme=minimal] .mast-art{opacity:.16}
body[data-theme=executive] .badge-mast{background:linear-gradient(125deg,#181b20,#2d2b28);border-top-color:var(--studio-secondary)}body[data-theme=executive] .badge-event h2,body[data-theme=executive] .badge-holder h3{font-family:Georgia,serif;letter-spacing:-.025em}body[data-theme=executive] .badge-body{border-left:1mm solid var(--studio-primary)}body[data-theme=executive] .badge-stub{background:#f8f5ef}
body[data-pattern=grid] .mast-art{inset:0;width:auto;height:auto;border:0;border-radius:0;transform:none;background-image:linear-gradient(90deg,var(--studio-secondary) 1px,transparent 1px),linear-gradient(var(--studio-secondary) 1px,transparent 1px);background-size:8mm 8mm;opacity:.13}body[data-pattern=grid] .mast-art i,body[data-pattern=diagonal] .mast-art i{display:none}
body[data-pattern=diagonal] .mast-art{inset:0;width:auto;height:auto;border:0;border-radius:0;transform:none;background:repeating-linear-gradient(135deg,transparent 0 7mm,var(--studio-secondary) 7mm 7.4mm);opacity:.2}
body[data-pattern=none] .mast-art,body.no-logo .print-brand-mark{display:none}
body.ink-save .print-badge{--event-accent:#555!important;--studio-primary:#555!important;--studio-secondary:#555!important;--tier-color:#333!important;--tier-tint:#fff!important}
body.ink-save[data-theme] .badge-mast{background:#fff;color:#101925;border-top:.4mm solid #555;border-bottom:.3mm solid #8999a3}
body.ink-save[data-theme] .badge-body{border-left:0}body.ink-save[data-theme] .badge-stub{background:#fff}body.ink-save[data-theme] .badge-mast .eyebrow,body.ink-save[data-theme] .print-brand span,body.ink-save[data-theme] .serial,body.ink-save[data-theme] .event-host{color:#333}
@media(max-width:850px){.studio-workspace{grid-template-columns:1fr}.studio-controls{position:static;max-height:none;border-right:0;border-bottom:1px solid #2b3b4b}.studio-themes{grid-template-columns:repeat(auto-fit,minmax(100px,1fr))}}
@media print{.studio-controls,.preview-label{display:none!important}.studio-workspace,.studio-preview{display:block;min-height:0}.print-badge{box-shadow:none!important}}


/* Badge Studio Pro — print geometry and art direction */
.studio-toolbar{background:#111a25;border-bottom:1px solid #364452;padding:16px 22px}
.studio-brand b{border-radius:10px;background:#d8edce;color:#14251f}
.studio-workspace{grid-template-columns:328px minmax(0,1fr)}
.studio-controls{padding:22px;background:#101925}.studio-controls h2{font-size:23px;font-weight:800}.studio-controls legend{font-size:10px;letter-spacing:.13em}
.studio-themes{gap:9px}.studio-theme{padding:9px;min-height:86px;border-radius:10px;background:#15212d}.studio-theme i{height:40px;position:relative;overflow:hidden}.studio-theme i:after{content:"";position:absolute;left:9px;bottom:7px;width:37%;height:3px;background:#ffffffa0;box-shadow:0 -6px 0 #ffffff60}.studio-theme[data-theme-choice=minimal] i:after,.studio-theme[data-theme-choice=studio] i:after{background:#243142;box-shadow:0 -6px 0 #24314270}.studio-theme[aria-pressed=true]{background:#22352d}
.studio-preview{background:#0b131c}.preview-toolbar{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:15px 20px;color:#c5d0da;border-bottom:1px solid #293644}.preview-toolbar strong{font-size:13px;color:#f4f7fb}.preview-toolbar label{font-size:12px;display:flex;align-items:center;gap:8px}.preview-toolbar select{background:#192936;color:#fff;border:1px solid #405365;border-radius:6px;padding:7px;font:inherit}.preview{padding:24px}
.badge-sheet{align-content:start}.print-badge{border-radius:2mm}.badge-mast{border-top-width:1.5mm}.badge-top .serial{font-size:6.5pt}.serial span{opacity:.75}.badge-event h2{font-weight:850;letter-spacing:-.035em}.badge-holder h3{font-weight:800}.tier-label{font-size:8pt;letter-spacing:.07em}.badge-bottom{letter-spacing:.02em}
body[data-theme=summit] .badge-mast{background:linear-gradient(145deg,#14272a 0 64%,#31544d 64%);border-top-color:var(--studio-secondary)}body[data-theme=summit] .badge-body{border-left:2mm solid var(--studio-primary)}body[data-theme=summit] .badge-stub{background:#edf5f3}
body[data-theme=studio] .badge-mast{background:#f4f1e9;color:#17212a;border-top:2mm solid var(--studio-primary);border-bottom:.3mm solid #aeb7bd}body[data-theme=studio] .badge-mast .eyebrow,body[data-theme=studio] .print-brand span,body[data-theme=studio] .serial,body[data-theme=studio] .event-host{color:#35414c}body[data-theme=studio] .badge-stub{background:#f6f3ed}body[data-theme=studio] .badge-event h2{letter-spacing:-.055em}
body[data-theme=monograph] .badge-mast{background:#242428;border-top-color:var(--studio-secondary)}body[data-theme=monograph] .badge-event h2,body[data-theme=monograph] .badge-holder h3{font-family:Georgia,serif;font-weight:600;letter-spacing:-.03em}body[data-theme=monograph] .badge-stub{background:#f1f1f1}
body[data-pattern=contour] .mast-art{inset:0;width:auto;height:auto;border:0;border-radius:0;transform:none;background:repeating-radial-gradient(ellipse at 100% 0,transparent 0 5mm,var(--studio-secondary) 5mm 5.3mm,transparent 5.3mm 10mm);opacity:.22}
body[data-pattern=dots] .mast-art{inset:0;width:auto;height:auto;border:0;border-radius:0;transform:none;background:radial-gradient(var(--studio-secondary) .35mm,transparent .4mm);background-size:4mm 4mm;opacity:.22}body[data-pattern=contour] .mast-art i,body[data-pattern=dots] .mast-art i{display:none}
body[data-typography=modern] .badge-event h2,body[data-typography=modern] .badge-holder h3{font-family:system-ui,sans-serif;font-weight:850}
body[data-typography=editorial] .badge-event h2,body[data-typography=editorial] .badge-holder h3{font-family:Georgia,serif;font-weight:700}
body[data-typography=mono] .badge-event h2,body[data-typography=mono] .badge-holder h3{font-family:ui-monospace,monospace;font-weight:700;letter-spacing:-.065em}
body[data-tier-style=band] .tier-line{background:var(--tier-tint);border-left:1.5mm solid var(--tier-color);padding:0 2mm;border-radius:1mm}body[data-tier-style=band] .tier-label{background:none;border:0;padding:0}
body[data-format=ticket] .badge-sheet{grid-template-columns:1fr;grid-template-rows:repeat(2,105mm);gap:8mm;justify-items:center;padding-top:8mm}
body[data-format=ticket] .print-badge{width:190mm;height:105mm;grid-template-columns:minmax(0,1fr) 54mm;grid-template-rows:39mm minmax(0,1fr)}
body[data-format=ticket] .badge-mast{grid-column:1;grid-row:1}body[data-format=ticket] .badge-body{grid-column:1;grid-row:2;grid-template-rows:8mm minmax(0,1fr) 15mm;padding:4mm 6mm}body[data-format=ticket] .badge-stub{grid-column:2;grid-row:1/3;grid-template-rows:minmax(0,1fr) 9mm;padding:4mm;border-left:.4mm dashed #8999a3}
body[data-format=ticket] .stub-perf{display:none}body[data-format=ticket] .badge-scan{grid-template-columns:1fr;grid-template-rows:39mm minmax(0,1fr);align-content:center;justify-items:center;gap:3mm}body[data-format=ticket] .scan-copy{text-align:center;justify-items:center}body[data-format=ticket] .badge-bottom{flex-direction:column;align-items:center;gap:0}body[data-format=ticket] .badge-tagline{text-align:center}body[data-format=ticket] .badge-holder h3{font-size:28pt}body[data-format=ticket] .badge-holder h3.long{font-size:20pt}body[data-format=ticket] .badge-holder h3.longest{font-size:14pt}
body[data-format=large] .badge-sheet{grid-template-columns:1fr;grid-template-rows:190mm;justify-items:center;align-content:center}
body[data-format=large] .print-badge{width:130mm;height:190mm;grid-template-rows:49mm 72mm minmax(0,1fr)}
body[data-format=large] .badge-mast{padding:5mm 6mm 3mm}body[data-format=large] .badge-event h2{font-size:24pt}body[data-format=large] .badge-event h2.long{font-size:18pt}body[data-format=large] .badge-event h2.longest{font-size:14pt}
body[data-format=large] .badge-body{padding:5mm 6mm;grid-template-rows:10mm minmax(0,1fr) 18mm}body[data-format=large] .badge-holder h3{font-size:32pt}body[data-format=large] .badge-holder h3.long{font-size:23pt}body[data-format=large] .badge-holder h3.longest{font-size:16pt}body[data-format=large] .badge-details dd{font-size:10pt}
body[data-format=large] .badge-stub{padding:4mm 6mm;grid-template-rows:minmax(0,1fr) 8mm}body[data-format=large] .badge-scan{grid-template-columns:50mm minmax(0,1fr)}body[data-format=large] .badge-qr{width:50mm;height:50mm}
body.cut-guides .print-badge{outline:.25mm dashed #465361;outline-offset:1mm}
body.ink-save[data-theme] .badge-mast{background:white;color:#101925;border-top:.4mm solid #555}body.ink-save[data-theme] .badge-mast .eyebrow,body.ink-save[data-theme] .print-brand span,body.ink-save[data-theme] .serial,body.ink-save[data-theme] .event-host{color:#333}body.ink-save[data-theme] .badge-stub{background:white}body.ink-save[data-theme] .badge-body{border-left:0}
@media(max-width:850px){.studio-workspace{grid-template-columns:1fr}.studio-controls{padding:16px}.preview{padding:12px}}
@media print{.preview-toolbar{display:none!important}.preview{zoom:1!important}.badge-sheet{box-sizing:border-box}.studio-workspace,.studio-preview{background:white!important}}


/* A4 density presets: 2 x 3 and 2 x 4. Preserve the white QR quiet zone. */
.format-hint{padding:9px 10px;border:1px solid #405365;border-radius:7px;background:#192936;margin:0 0 12px!important;font-size:11px!important;line-height:1.5}
.format-hint.dense-warning{border-color:#967448;color:#f5d49a;background:#30291f}
body[data-format=compact] .badge-sheet{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(3,89mm);gap:4mm}
body[data-format=compact] .print-badge{height:89mm;grid-template-rows:25mm 30mm minmax(0,1fr)}
body[data-format=compact] .badge-mast,body[data-format=economy] .badge-mast{padding:1.8mm 3mm 1.4mm;gap:1mm;border-top-width:1mm}
body[data-format=compact] .print-brand,body[data-format=economy] .print-brand{font-size:11pt;gap:.8mm}
body[data-format=compact] .print-brand-mark,body[data-format=economy] .print-brand-mark{width:5.5mm;height:5.5mm;padding:.4mm}
body[data-format=compact] .serial,body[data-format=economy] .serial{font-size:5.5pt}
body[data-format=compact] .badge-event h2{font-size:13pt;-webkit-line-clamp:2}body[data-format=compact] .badge-event h2.long{font-size:10pt}body[data-format=compact] .badge-event h2.longest{font-size:8pt}
body[data-format=compact] .event-host,body[data-format=economy] .event-host{font-size:6pt;margin:.5mm 0 0}
body[data-format=compact] .eyebrow,body[data-format=economy] .eyebrow{font-size:5.5pt;margin:0 0 .6mm}
body[data-format=compact] .badge-body{padding:1.5mm 3mm;grid-template-rows:5mm minmax(0,1fr) 9mm;gap:1mm}
body[data-format=compact] .tier-label,body[data-format=economy] .tier-label{font-size:6.5pt;padding:.5mm 1mm;max-width:100%}
body[data-format=compact] .tier-mark,body[data-format=economy] .tier-mark{display:none}
body[data-format=compact] .badge-holder h3{font-size:15pt}body[data-format=compact] .badge-holder h3.long{font-size:11pt}body[data-format=compact] .badge-holder h3.longest{font-size:8.5pt;-webkit-line-clamp:2}
body[data-format=compact] .badge-details,body[data-format=economy] .badge-details{gap:1mm;padding-top:.8mm}
body[data-format=compact] .badge-details dt,body[data-format=economy] .badge-details dt{font-size:5.5pt}
body[data-format=compact] .badge-details dd,body[data-format=economy] .badge-details dd{font-size:6.5pt;line-height:1.1;margin:.4mm 0 0;-webkit-line-clamp:2}
body[data-format=compact] .badge-stub{padding:1mm 3mm;grid-template-rows:minmax(0,1fr) 4mm;gap:.5mm}
body[data-format=compact] .badge-scan{grid-template-columns:27mm minmax(0,1fr);gap:2mm}
body[data-format=compact] .badge-qr,body[data-format=economy] .badge-qr{width:27mm;height:27mm;background:white;flex:none}
body[data-format=compact] .scan-copy,body[data-format=economy] .scan-copy{gap:.6mm}
body[data-format=compact] .scan-copy strong,body[data-format=economy] .scan-copy strong{font-size:9pt}
body[data-format=compact] .scan-copy span,body[data-format=economy] .scan-copy span{font-size:6pt}
body[data-format=compact] .badge-bottom,body[data-format=economy] .badge-bottom{font-size:5.5pt;padding-top:.5mm;gap:1mm}
body[data-format=compact] .badge-tagline,body[data-format=economy] .badge-tagline{-webkit-line-clamp:1}
body[data-format=economy] .badge-sheet{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(4,66mm);gap:4mm}
body[data-format=economy] .print-badge{height:66mm;grid-template-columns:minmax(0,1fr) 32mm;grid-template-rows:24mm minmax(0,1fr)}
body[data-format=economy] .badge-mast{grid-column:1;grid-row:1}
body[data-format=economy] .badge-event h2{font-size:11pt;-webkit-line-clamp:2}body[data-format=economy] .badge-event h2.long{font-size:9pt}body[data-format=economy] .badge-event h2.longest{font-size:7.5pt}
body[data-format=economy] .badge-top .serial span{display:none}
body[data-format=economy] .badge-body{grid-column:1;grid-row:2;padding:2mm 3mm;grid-template-rows:5mm minmax(0,1fr) 12mm;gap:1mm}
body[data-format=economy] .badge-holder h3{font-size:14pt}body[data-format=economy] .badge-holder h3.long{font-size:10.5pt}body[data-format=economy] .badge-holder h3.longest{font-size:8pt;-webkit-line-clamp:3}
body[data-format=economy] .badge-details{grid-template-columns:1fr;gap:.6mm}body[data-format=economy] .badge-details dt{display:inline;margin-right:1mm}body[data-format=economy] .badge-details dd{display:inline;overflow-wrap:anywhere}
body[data-format=economy] .badge-stub{grid-column:2;grid-row:1/3;padding:2mm;grid-template-rows:minmax(0,1fr) 7mm;gap:.5mm;border-left:.3mm dashed #8999a3}
body[data-format=economy] .stub-perf{display:none}
body[data-format=economy] .badge-scan{grid-template-columns:1fr;grid-template-rows:27mm minmax(0,1fr);gap:1.5mm;align-content:center;justify-items:center}
body[data-format=economy] .scan-copy{text-align:center;justify-items:center}
body[data-format=economy] .badge-bottom{flex-direction:column;align-items:center;justify-content:center;gap:.3mm}body[data-format=economy] .badge-tagline{text-align:center}
body[data-format=compact] .badge-qr svg,body[data-format=economy] .badge-qr svg{width:100%;height:100%;background:#fff}
@media print{body[data-format=compact] .badge-sheet,body[data-format=economy] .badge-sheet{padding:0!important}}


/* Credential layout v2: all formats share every field, including admission instructions.
   No text clamping: fit groups are measured in the preview and checked before print. */
.print-badge{--badge-pad:4mm;--badge-gap:1.4mm}
.print-badge [data-fit-group]{min-width:0;min-height:0;overflow:hidden}
.print-badge [data-fit-group] h2,.print-badge [data-fit-group] h3,.print-badge [data-fit-group] dd,.print-badge .event-host,.print-badge .badge-tagline{display:block;-webkit-line-clamp:unset;overflow:visible;overflow-wrap:anywhere;white-space:normal;margin-block-end:0}
.print-badge .tier-label{white-space:normal;overflow:visible;text-overflow:clip;max-width:100%;min-width:0;line-height:1.1}
.print-badge .tier-mark{display:none}
.print-badge .badge-event{display:flex;flex-direction:column;justify-content:flex-start;gap:.5mm}
.print-badge .badge-holder{display:flex;flex-direction:column;justify-content:center;align-self:stretch}
.print-badge .badge-details{margin:0;align-content:start}
.print-badge .badge-details>div{min-width:0;overflow:visible}
.print-badge .badge-details dt{display:block;margin:0}.print-badge .badge-details dd{display:block;margin:.5mm 0 0}
.print-badge .badge-scan{min-width:0;min-height:0;align-items:center}
.print-badge .scan-copy{align-self:stretch;align-content:center}
.print-badge .badge-qr{padding:0;overflow:visible;background:#fff;outline:0;border:.2mm solid #d0d6d9;border-radius:1mm}
.print-badge .badge-qr svg{background:#fff;max-width:100%;max-height:100%;width:100%;height:100%;display:block}
.print-badge .badge-bottom{min-height:0;align-items:center}
.print-badge .badge-security{flex:none}
.print-badge .badge-tagline{min-width:0;line-height:1.08}
body[data-format=classic] .print-badge{grid-template-rows:39mm 47mm minmax(0,1fr)}
body[data-format=classic] .badge-body{grid-template-rows:7mm minmax(0,1fr) 16mm;gap:1.2mm}
body[data-format=classic] .badge-stub{grid-template-rows:minmax(0,1fr) 6mm;gap:1mm;padding:2mm 3.5mm}
body[data-format=classic] .badge-scan{grid-template-columns:36mm minmax(0,1fr);gap:2.5mm}
body[data-format=classic] .badge-qr{width:36mm;height:36mm}
body[data-format=large] .badge-body{grid-template-rows:10mm minmax(0,1fr) 22mm}
body[data-format=large] .badge-stub{grid-template-rows:minmax(0,1fr) 9mm}
body[data-format=ticket] .badge-body{grid-template-rows:8mm minmax(0,1fr) 18mm}
body[data-format=ticket] .badge-scan{grid-template-rows:40mm minmax(0,1fr)}
body[data-format=ticket] .badge-qr{width:40mm;height:40mm}
body[data-format=compact] .print-badge,body[data-format=economy] .print-badge{grid-template-columns:minmax(0,1fr) 33mm;grid-template-rows:27mm minmax(0,1fr)}
body[data-format=compact] .badge-mast,body[data-format=economy] .badge-mast{grid-column:1;grid-row:1;padding:1.8mm 2.5mm 1mm;gap:1mm}
body[data-format=compact] .badge-body,body[data-format=economy] .badge-body{grid-column:1;grid-row:2;padding:2mm 2.5mm;grid-template-rows:5mm minmax(0,1fr) 19mm;gap:1mm}
body[data-format=compact] .badge-stub,body[data-format=economy] .badge-stub{grid-column:2;grid-row:1/3;border-left:.3mm dashed #8999a3;padding:2mm 1.5mm;grid-template-rows:minmax(0,1fr) 9mm;gap:1mm}
body[data-format=compact] .stub-perf,body[data-format=economy] .stub-perf{display:none}
body[data-format=compact] .badge-scan,body[data-format=economy] .badge-scan{grid-template-columns:1fr;grid-template-rows:28mm minmax(0,1fr);gap:1mm;align-content:center;justify-items:center}
body[data-format=compact] .badge-qr,body[data-format=economy] .badge-qr{width:28mm;height:28mm}
body[data-format=compact] .scan-copy,body[data-format=economy] .scan-copy{text-align:center;justify-items:center;width:100%;gap:.5mm}
body[data-format=compact] .badge-bottom,body[data-format=economy] .badge-bottom{flex-direction:column;justify-content:center;align-items:center;gap:.5mm;text-align:center}
body[data-format=compact] .badge-tagline,body[data-format=economy] .badge-tagline{text-align:center}
body[data-format=compact] .badge-details,body[data-format=economy] .badge-details{grid-template-columns:1fr;gap:1mm}
body[data-format=compact] .badge-details dd,body[data-format=economy] .badge-details dd{display:block;font-size:7pt;line-height:1.1}
body[data-format=compact] .badge-details dt,body[data-format=economy] .badge-details dt{display:block}
body[data-format=compact] .scan-copy .scan-instruction,body[data-format=economy] .scan-copy .scan-instruction{display:block}
body[data-format=compact] .badge-top .serial span,body[data-format=economy] .badge-top .serial span{display:inline}
body[data-format=compact] .badge-holder h3{font-size:16pt}
body[data-format=economy] .print-badge{grid-template-rows:23mm minmax(0,1fr)}
body[data-format=economy] .badge-body{grid-template-rows:4.5mm minmax(0,1fr) 15mm;gap:.6mm;padding:1.2mm 2.5mm}
body[data-format=economy] .badge-mast{padding:1mm 2.5mm;gap:.6mm}
body[data-format=economy] .badge-details{gap:.5mm;padding-top:.5mm}
body[data-format=economy] .badge-details dt{font-size:5.5pt}
body[data-format=economy] .badge-details dd{font-size:6.5pt;margin:.25mm 0 0}
body[data-format=economy] .badge-stub{padding:1.5mm;grid-template-rows:minmax(0,1fr) 8mm;gap:.5mm}
body[data-format=economy] .scan-copy .ref-label,body[data-format=economy] .scan-copy .ref-value{display:block}
body[data-format=economy] .scan-copy .eyebrow,body[data-format=economy] .scan-copy .ref-label{font-size:5.5pt}
body[data-format=economy] .scan-copy strong{font-size:8pt}
body[data-format=compact] .badge-mast,body[data-format=economy] .badge-mast{border-top-width:1mm}
body.ink-save[data-theme] .print-badge .badge-stub{background:#fff}
.print-badge[data-fit-error=yes]{outline:2px solid #e46d60;outline-offset:1px}
.preflight{padding:10px 20px;font-size:12px;color:#b4d9bb;background:#14251e;border-bottom:1px solid #30483a}
.preflight[data-state=warning]{color:#ffd3a1;background:#36281d;border-color:#936837}
.toolbar button:disabled{opacity:.5;cursor:not-allowed}
@media print{.preflight{display:none!important}body.test-print .badge-sheet:not(:first-child){display:none!important}body.test-print .badge-sheet:first-child{break-after:auto;page-break-after:auto}.print-badge[data-fit-error=yes]{outline:none}}

</style></head>
<body><header class="toolbar studio-toolbar"><div class="studio-brand"><b aria-hidden="true">E.</b><div><strong>Badge Studio Pro · ${esc(title)}</strong><p id="studioSummary">${list.length} passes · ${pageCount} A4 sheets · Classic</p></div></div><div class="toolbar-actions"><button id="closeStudio" type="button">Close</button><button id="testPrintStudio" type="button">Print test sheet</button><button id="printStudio" class="print-action" type="button">Print / Save as PDF</button></div></header>
<div class="studio-workspace"><aside class="studio-controls" aria-label="Badge design settings"><h2>Design workshop.</h2><p>Create a cohesive credential system for your event. Every design preserves the original QR and pass category.</p>
<fieldset class="studio-group"><legend>01 / Design theme</legend><div class="studio-themes">${[["signature","Signature","#345b45"],["midnight","Midnight","#25385a"],["festival","Festival","linear-gradient(135deg,#f06da8,#7358e9)"],["minimal","Minimal","#f5f8fa"],["executive","Executive","linear-gradient(135deg,#1c2229,#b89b62)"],["summit","Summit","linear-gradient(135deg,#14272a 60%,#31544d 60%)"],["studio","Editorial Studio","#f4f1e9"],["monograph","Monograph","#242428"]].map(([id,label,sample])=>`<button type="button" class="studio-theme" data-theme-choice="${id}" aria-pressed="false"><i aria-hidden="true" style="--sample:${sample}"></i>${label}</button>`).join("")}</div></fieldset>
<fieldset class="studio-group"><legend>02 / Format &amp; typography</legend><label class="studio-field">Print format<select id="badgeFormat"><option value="large">1 per A4 · Large credential</option><option value="ticket">2 per A4 · Wide ticket</option><option value="classic" selected>4 per A4 · Classic (recommended)</option><option value="compact">6 per A4 · Compact badge</option><option value="economy">8 per A4 · Economy ticket</option></select></label><p id="badgeFormatHint" class="format-hint" role="status"></p><label class="studio-field">Typography<select id="badgeTypography"><option value="theme">Theme default</option><option value="modern">Modern sans</option><option value="editorial">Editorial serif</option><option value="mono">Technical mono</option></select></label><label class="studio-field">Pass category style<select id="badgeTierStyle"><option value="chip">Compact label</option><option value="band">Full-width band</option></select></label></fieldset><fieldset class="studio-group"><legend>03 / Colour &amp; texture</legend><div class="studio-colours"><label class="studio-field">Primary<input type="color" id="badgePrimary"></label><label class="studio-field">Secondary<input type="color" id="badgeSecondary"></label></div><label class="studio-field">Pattern<select id="badgePattern"><option value="rings">Orbit rings</option><option value="grid">Technical grid</option><option value="diagonal">Diagonal lines</option><option value="contour">Contour lines</option><option value="dots">Dot matrix</option><option value="none">Clean / no pattern</option></select></label></fieldset>
<fieldset class="studio-group"><legend>04 / Personalisation</legend><label class="studio-field">Pass heading<input id="badgeHeading" maxlength="36" placeholder="Event / admission pass"></label><label class="studio-field">Footer tagline<input id="badgeTagline" maxlength="80" placeholder="Great events. Seamless entry."></label><label class="studio-check"><input type="checkbox" id="badgeLogo"> Show logo</label><label class="studio-check"><input type="checkbox" id="badgeInk"> Ink-saving mode</label><label class="studio-check"><input type="checkbox" id="badgeGuides"> Cutting guides</label></fieldset>
<fieldset class="studio-group"><legend>05 / Save &amp; print</legend><div class="studio-buttons"><button id="saveBadgeDesign" type="button">Save design</button><button id="resetBadgeDesign" type="button">Reset</button></div><p id="badgeDesignStatus" class="studio-status" role="status"></p><p>A4 portrait · Scale 100% · Headers and footers off · Enable background graphics for colour themes. Saved designs are local to this browser and event.</p></fieldset></aside>
<main class="studio-preview"><div class="preview-toolbar"><strong id="previewSummary">Live print preview</strong><label>Preview zoom<select id="badgeZoom"><option value="0.5">50%</option><option value="0.75">75%</option><option value="1" selected>100%</option><option value="1.25">125%</option></select></label></div><div id="badgePreflight" class="preflight" role="status">Checking badge layout…</div><div class="preview" id="badgePreview">${sheets.join("")}</div></main></div></body></html>`);
    win.document.close();
    const doc=win.document, el=id=>doc.getElementById(id);
    const presetColours={signature:[defaults.primary,defaults.secondary],midnight:["#475bc4","#8ee6ff"],festival:["#d95795","#f9bc56"],minimal:["#334155","#a6bbc8"],executive:["#765115","#c7a96b"],summit:["#327c70","#a6e3cb"],studio:["#a64b36","#d0ac75"],monograph:["#3d3d44","#c3c3ca"]};
    const preview=el("badgePreview"), cards=Array.from(preview.querySelectorAll(".print-badge"));
    let lastFormat="classic";
    const reflow=()=>{const format=formats[design.format], total=Math.ceil(cards.length/format.count);if(lastFormat!==design.format){const fragment=doc.createDocumentFragment();for(let i=0;i<cards.length;i+=format.count){const sheet=doc.createElement("section");sheet.className="badge-sheet";sheet.setAttribute("aria-label","Sheet "+(Math.floor(i/format.count)+1)+" of "+total);sheet.append(...cards.slice(i,i+format.count));fragment.append(sheet);}preview.replaceChildren(fragment);lastFormat=design.format;}el("studioSummary").textContent=cards.length+" passes · "+total+" A4 "+(total===1?"sheet":"sheets")+" · "+format.count+" per sheet";el("previewSummary").textContent=format.label+" / "+total+" A4 "+(total===1?"sheet":"sheets");const dense=format.count>=6,hint=el("badgeFormatHint");hint.textContent=dense?"Compact print: print page 1 at 100% and scan-test the QR codes before printing the full batch.":"4 per A4 is recommended for standard events. Print at 100% scale.";hint.classList.toggle("dense-warning",dense);};
    // Measure the real rendered text, not character count alone. Preserve QR geometry.
    const fitLayout=()=>{
      let overflow=0,missing=0;
      for(const card of cards){
        let bad=false;
        for(const group of card.querySelectorAll("[data-fit-group]")){
          const text=Array.from(group.querySelectorAll("h2,h3,p,dt,dd,strong,span")).filter(n=>(!n.children.length&&!n.closest(".tier-label"))||n.classList.contains("tier-label"));
          for(const n of text)n.style.fontSize="";
          const sizes=text.map(n=>parseFloat(win.getComputedStyle(n).fontSize)||10);
          const clipped=()=>group.scrollHeight>group.clientHeight+1||group.scrollWidth>group.clientWidth+1||text.some(n=>n.scrollWidth>n.clientWidth+1&&win.getComputedStyle(n).display!=="inline");
          for(let step=1;step<=12&&clipped();step++){text.forEach((n,i)=>n.style.fontSize=Math.max(Math.min(sizes[i],8),sizes[i]*(1-step*.045))+"px");}
          if(clipped())bad=true;
        }
        if(card.dataset.qrReady!=="yes"||!card.querySelector(".badge-qr svg"))missing++;
        card.dataset.fitError=bad?"yes":"no";if(bad)overflow++;
      }
      const status=el("badgePreflight"),blocked=overflow>0||missing>0;
      status.dataset.state=blocked?"warning":"ready";
      status.textContent=blocked?[overflow?overflow+" badge(s) have information that does not fit. Choose a larger format or shorten custom text.":"",missing?missing+" badge(s) have no valid QR rendering. Reissue or review those passes before printing.":""].filter(Boolean).join(" "):"Preflight passed · "+cards.length+" badges · required information fits · QR graphics present. Scan-test a printed sample.";
      el("printStudio").disabled=blocked;el("testPrintStudio").disabled=blocked;
      return !blocked;
    };
    const renderDesign=()=>{
      doc.body.dataset.theme=design.theme;doc.body.dataset.pattern=design.pattern;doc.body.dataset.format=design.format;doc.body.dataset.typography=design.typography;doc.body.dataset.tierStyle=design.tierStyle;doc.body.classList.toggle("cut-guides",design.guides);reflow();
      doc.body.style.setProperty("--studio-primary",design.primary);doc.body.style.setProperty("--studio-secondary",design.secondary);
      doc.body.classList.toggle("no-logo",!design.logo);doc.body.classList.toggle("ink-save",design.ink);
      doc.querySelectorAll(".badge-custom-heading").forEach(n=>n.textContent=design.heading||defaults.heading);
      doc.querySelectorAll(".badge-tagline").forEach(n=>n.textContent=design.tagline);
      doc.querySelectorAll("[data-theme-choice]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.themeChoice===design.theme)));
      el("badgePrimary").value=design.primary;el("badgeSecondary").value=design.secondary;
      el("badgePattern").value=design.pattern;el("badgeHeading").value=design.heading;el("badgeTagline").value=design.tagline;
      el("badgeLogo").checked=design.logo;el("badgeInk").checked=design.ink;el("badgeGuides").checked=design.guides;el("badgeFormat").value=design.format;el("badgeTypography").value=design.typography;el("badgeTierStyle").value=design.tierStyle;
      fitLayout();
    };
    if(eventLogo)doc.querySelectorAll(".print-brand-mark img").forEach(img=>{img.src=eventLogo;});
    const change=patch=>{design=clean({...design,...patch});renderDesign();el("badgeDesignStatus").textContent="Unsaved changes";};
    doc.querySelectorAll("[data-theme-choice]").forEach(b=>b.addEventListener("click",()=>{const theme=b.dataset.themeChoice,[primary,secondary]=presetColours[theme];change({theme,primary,secondary});}));
    for(const [id,key] of [["badgePrimary","primary"],["badgeSecondary","secondary"],["badgePattern","pattern"],["badgeHeading","heading"],["badgeTagline","tagline"],["badgeFormat","format"],["badgeTypography","typography"],["badgeTierStyle","tierStyle"]]){
      el(id).addEventListener("input",e=>change({[key]:e.target.value}));
    }
    el("badgeLogo").addEventListener("change",e=>change({logo:e.target.checked}));
    el("badgeInk").addEventListener("change",e=>change({ink:e.target.checked}));
    el("badgeGuides").addEventListener("change",e=>change({guides:e.target.checked}));
    el("badgeZoom").addEventListener("change",e=>{preview.style.zoom=e.target.value;fitLayout();});
    el("saveBadgeDesign").addEventListener("click",()=>{try{localStorage.setItem(designKey,JSON.stringify(design));el("badgeDesignStatus").textContent="Design saved for this event.";}catch{el("badgeDesignStatus").textContent="Could not save in this browser.";}});
    el("resetBadgeDesign").addEventListener("click",()=>change(defaults));
    el("closeStudio").addEventListener("click",()=>win.close());
    el("printStudio").addEventListener("click",()=>{if(fitLayout())win.print();});
    el("testPrintStudio").addEventListener("click",()=>{if(!fitLayout())return;doc.body.classList.add("test-print");try{win.print();}finally{doc.body.classList.remove("test-print");}});
    win.addEventListener("resize",fitLayout);
    doc.fonts?.ready.then(()=>{if(!win.closed)fitLayout();});
    renderDesign();
    win.opener=null;
  } catch (error) {
    win.close();
    toast(error?.message || "Unable to prepare badges.", "x");
  }
}

function renderList(state){
  const ul=view.querySelector("#plist"),more=view.querySelector("#more");if(!ul||!more)return;
  const list=filteredPasses(state),pages=Math.max(1,Math.ceil(list.length/state.pageSize));
  state.page=Math.max(1,Math.min(pages,state.page||1));
  const start=(state.page-1)*state.pageSize,visible=list.slice(start,start+state.pageSize);state.visible=visible;
  ul.innerHTML=visible.map(p=>rowHtml(state,p)).join("")||`<li class="pm-empty"><span>${pmIcon("ticket")}</span><h3>${state.passes.length?"No matching attendees":"No passes issued yet"}</h3><p>${state.passes.length?"Try a different search or reset your filters.":"Upload a registration sheet or issue a single pass from your event."}</p>${state.passes.length?'<button class="orbit-btn" data-pm-reset type="button">Reset filters</button>':`<a class="orbit-btn orbit-primary" href="#/e/${esc(state.ev.id)}">Issue passes ↗</a>`}</li>`;
  more.innerHTML=`<span>Showing ${list.length?start+1:0}–${Math.min(start+state.pageSize,list.length)} of ${list.length}</span><div class="pm-page-controls"><label>Rows <select id="pmSize" class="pm-select">${[10,20,30,50,100].map(n=>`<option ${n===state.pageSize?"selected":""}>${n}</option>`).join("")}</select></label><button class="orbit-btn" type="button" id="pmPrev" ${state.page===1?"disabled":""}>←</button><span>Page ${state.page} / ${pages}</span><button class="orbit-btn" type="button" id="pmNext" ${state.page===pages?"disabled":""}>→</button></div>`;
  more.querySelector("#pmSize").addEventListener("change",e=>{state.pageSize=Number(e.target.value);state.page=1;renderList(state);});
  more.querySelector("#pmPrev").addEventListener("click",()=>{if(state.page>1){state.page--;renderList(state);}});
  more.querySelector("#pmNext").addEventListener("click",()=>{if(state.page<pages){state.page++;renderList(state);}});
  pmSync(state);
  ul.onclick = async (e) => {
    if(e.target.closest("[data-pm-reset]")){view.querySelector("#pmReset")?.click();return;}
    const del=e.target.closest("[data-delete-pass]");
    if(del){e.preventDefault();await deletePassesFromDirectory(state,[del.dataset.deletePass]);return;}
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    (await copyText(passUrl(b.dataset.copy))) ? toast("Pass link copied") : toast("Couldn't copy", "x");
  };

  ul.onchange = async (e) => {
    const selection=e.target.closest("[data-pm-select]");if(selection){selection.checked?state.selected.add(selection.dataset.pmSelect):state.selected.delete(selection.dataset.pmSelect);selection.closest("li")?.classList.toggle("pm-row-selected",selection.checked);pmSync(state);return;}
    const sel = e.target.closest("[data-change-tier]");
    if (!sel) return;
    const passId = sel.dataset.changeTier;
    const newTier = sel.value;
    const p = state.passes.find(x => x.id === passId);
    if (!p) return;
    const previous = p.tier;
    sel.disabled = true;
    try {
      if (localBackend.isDemoSession() || !sb) localBackend.savePass({id:passId,tier:newTier});
      else {
        const {error} = await sb.from("gp_passes").update({tier:newTier}).eq("id",passId);
        if(error) throw error;
      }
      p.tier = newTier;
      toast("Tier updated to "+newTier);
    } catch(e) { sel.value=previous || "Standard"; sel.disabled=false; return toast(e.message || "Tier update failed","x"); }
    if(view.dataset.event!==state.ev.id || view.dataset.screen!=="passes")return;
    const li = ul.querySelector(`li[data-id="${passId}"]`);
    if (li) li.outerHTML = rowHtml(state, p);
    renderPassTools(state);renderList(state);
  };
}



// ── live updates ──
function startLive(state) {
  stopLive();
  const version=liveVersion,id=state.ev.id;
  const current=()=>version===liveVersion && view.dataset.event===id;
  let polling=false, revision=0, syncFailed=false;
  const syncStatus=ok=>{if(!current())return;const el=view.querySelector("#egScanSync");if(!el)return;if(!ok&&!syncFailed){syncFailed=true;el.textContent="Scan refresh interrupted · showing last loaded records";el.dataset.sync="stale";}else if(ok&&(syncFailed||!el.dataset.sync)){syncFailed=false;el.textContent="Scan records up to date";el.dataset.sync="current";}};
  const refresh=()=>{
    if(!current())return;
    updateOrbitMetrics(state);
    try {renderStat(state,true);} catch(error){console.error("EntryGo live statistics failed",error);}
    try {renderAnalytics(state);renderDailySchedule(state);} catch(error){console.error("EntryGo live analytics failed",error);}
    if(view.dataset.screen==="passes"){
      pmSync(state);
      const statusButtons=view.querySelectorAll("#statusPills [data-status]");
      const counts={all:state.passes.length,in:state.first.size,out:Math.max(0,state.passes.length-state.first.size)};
      statusButtons.forEach(b=>{const badge=b.querySelector(".pill-badge");if(badge)badge.textContent=counts[b.dataset.status];});
      if(!view.querySelector("#plist")?.contains(document.activeElement))renderList(state);
    }
  };
  const apply=(s)=>{
    if(!current()||!s?.id)return;
    if(state.scans.some(x=>x.id===s.id))return;
    state.scans.push(s);revision++;
    if(s.is_first)state.first.set(s.pass_id,s);else state.bounced++;
    refresh();
  };
  live=sb.channel("gp-scans-"+id).on("postgres_changes",{event:"INSERT",schema:"public",table:"gp_scans",filter:"event_id=eq."+id},msg=>apply(msg.new)).subscribe();
  pollTimer=setInterval(async()=>{
    if(!current()||polling||document.hidden)return;
    polling=true;const before=revision;
    try {
      const [scans,payment]=await Promise.all([fetchAll("gp_scans","id,pass_id,is_first,gate,scanned_at",id),sb.rpc("gp_reg_payment_summary",{p_event:id})]);
      if(!current()||before!==revision)return;
      let paymentChanged=false;
      if(!payment.error&&payment.data&&JSON.stringify(state.paymentSummary)!==JSON.stringify(payment.data)){
        const passes=await fetchAll("gp_passes","id,name,contact,tier,token,created_at",id);
        if(!current()||before!==revision)return;
        const known=new Map(state.passes.map(p=>[p.id,p]));for(const p of passes)if(!known.has(p.id))known.set(p.id,p);
        state.passes=Array.from(known.values()).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.name).localeCompare(String(b.name)));
        state.paymentSummary=payment.data;paymentChanged=true;
      }
      syncStatus(true);
      const known=new Set(state.scans.map(x=>x.id));
      if(!paymentChanged&&scans.length===state.scans.length && scans.every(x=>known.has(x.id)))return;
      state.scans=scans;state.first=new Map();state.bounced=0;
      for(const s of scans)s.is_first?state.first.set(s.pass_id,s):state.bounced++;
      refresh();
    } catch {syncStatus(false);} finally {polling=false;}
  },5000);
}
function stopLive() {
  registrationCleanup?.();registrationCleanup=null;
  liveVersion++;
  if(live && sb){sb.removeChannel(live);live=null;}
  clearInterval(pollTimer);
}

paintIcons();
boot().catch(fail);
