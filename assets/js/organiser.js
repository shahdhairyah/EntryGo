
// ── Rich Email Modal & HTML Template Preview ──
function openMailPreview(state, p) {
  const ev = state.ev;
  const link = passUrl(p.token);
  const subject = `Your Official Entry Pass for ${ev.name}`;
  const plainBody = msgFor(state, p);

  // Remove existing modal if any
  document.querySelector(".mail-modal-overlay")?.remove();

  const modal = document.createElement("div");
  modal.className = "mail-modal-overlay";
  modal.innerHTML = `
    <div class="mail-modal-card">
      <div class="mail-modal-header">
        <div class="mail-modal-title">
          <span>✉️</span>
          <span>Digital Ticket Email Design</span>
        </div>
        <button class="icon-btn" type="button" id="closeMailModal" aria-label="Close" style="width:32px;height:32px">${I.x}</button>
      </div>

      <div class="mail-preview-container">
        <div class="mail-email-client-box">
          <div class="mail-client-header">
            <div>
              <div class="mail-client-subject">${esc(subject)}</div>
              <div class="mail-client-meta">To: <strong>${esc(p.name)}</strong> (${esc(p.contact || "no email set")})</div>
            </div>
            <span style="font-size:11px;background:#1E293B;color:#38BDF8;padding:3px 8px;border-radius:6px;font-family:monospace">VERIFIED TICKET</span>
          </div>

          <div class="mail-ticket-banner">
            <h2>${esc(ev.name)}</h2>
            <p style="margin:0;opacity:0.9;font-size:13px">${esc(ev.club || "Hosted Event")}</p>
          </div>

          <div class="mail-details-grid">
            <div class="mail-grid-row">
              <span class="mail-grid-label">👤 Attendee Name</span>
              <span class="mail-grid-val">${esc(p.name)}</span>
            </div>
            <div class="mail-grid-row">
              <span class="mail-grid-label">📅 Date & Time</span>
              <span class="mail-grid-val">${esc(eventSchedule(ev))}</span>
            </div>
            <div class="mail-grid-row">
              <span class="mail-grid-label">📍 Venue Location</span>
              <span class="mail-grid-val">${esc(ev.venue || "Main Entrance Gate")}</span>
            </div>
            <div class="mail-grid-row">
              <span class="mail-grid-label">🔒 Security Lock</span>
              <span class="mail-grid-val" style="color:#34D399">192-bit Cryptographic QR</span>
            </div>
          </div>

          <a href="${esc(link)}" target="_blank" rel="noopener" class="mail-cta-button">
            VIEW DIGITAL PASS & QR CODE →
          </a>

          <div style="background:rgba(244,63,94,0.08);border:1px solid rgba(244,63,94,0.25);border-radius:10px;padding:12px;font-size:12px;color:#FB7185;line-height:1.5">
            <strong>⚠️ Gate Check-in Rules:</strong><br>
            • Turn screen brightness to 100% when presenting QR at the gate.<br>
            • This pass is valid for <strong>one entry only</strong>. Forwarding or duplicated screenshots will sound an alarm at the scanner.
          </div>
        </div>
      </div>

      <div class="mail-footer-actions">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn small" type="button" id="copyMailText">${I.copy}Copy Formatted Email</button>
          <button class="btn small" type="button" id="copyMailHtml">${I.copy}Copy HTML Design</button>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          ${p.contact && isEmail(p.contact) ? `
            <a class="btn small primary" href="mailto:${encodeURIComponent(p.contact)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainBody)}" target="_blank" rel="noopener" style="background:#0284C7;color:#fff;border-color:#38BDF8">
              Open in Email Client
            </a>
          ` : `
            <button class="btn small" type="button" id="copyMailLink">${I.link}Copy Pass Link</button>
          `}
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector("#closeMailModal").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.remove();
  });

  modal.querySelector("#copyMailText").addEventListener("click", async () => {
    (await copyText(plainBody)) ? toast("Formatted email text copied") : toast("Couldn't copy", "x");
  });

  modal.querySelector("#copyMailHtml")?.addEventListener("click", async () => {
    const htmlEmail = `
<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:540px;margin:0 auto;background:#0F172A;border-radius:16px;padding:32px 24px;color:#F8FAFC;border:1px solid #1E293B">
  <div style="background:linear-gradient(135deg,#0284C7,#4F46E5);padding:24px;border-radius:12px;text-align:center;margin-bottom:24px">
    <h1 style="margin:0;font-size:24px;color:#FFFFFF;letter-spacing:1px">${esc(ev.name)}</h1>
    <p style="margin:6px 0 0;color:#E0F2FE;font-size:14px">${esc(ev.club || "Official Event")}</p>
  </div>
  <p style="font-size:16px;color:#CBD5E1">Hi <strong>${esc(p.name)}</strong>, your digital pass is confirmed and ready!</p>
  <div style="background:#1E293B;padding:16px;border-radius:10px;margin:20px 0">
    <p style="margin:6px 0;font-size:14px;color:#94A3B8">📅 <strong>Date:</strong> <span style="color:#F8FAFC">${esc(eventSchedule(ev))}</span></p>
    <p style="margin:6px 0;font-size:14px;color:#94A3B8">📍 <strong>Venue:</strong> <span style="color:#F8FAFC">${esc(ev.venue || "Announced at Entrance")}</span></p>
    <p style="margin:6px 0;font-size:14px;color:#94A3B8">🔒 <strong>Token:</strong> <span style="color:#34D399;font-family:monospace">Verified 1-Scan Lock</span></p>
  </div>
  <div style="text-align:center;margin:28px 0">
    <a href="${esc(link)}" style="display:inline-block;background:linear-gradient(90deg,#38BDF8,#818CF8);color:#070B16;padding:14px 28px;border-radius:10px;font-weight:bold;text-decoration:none;font-size:15px;letter-spacing:0.5px">VIEW DIGITAL QR PASS →</a>
  </div>
  <p style="font-size:12px;color:#64748B;text-align:center;margin:20px 0 0">Show QR at the gate with maximum screen brightness. Screenshots work once.</p>
</div>`;
    (await copyText(htmlEmail)) ? toast("Production HTML email template copied") : toast("Couldn't copy", "x");
  });

  modal.querySelector("#copyMailLink")?.addEventListener("click", async () => {
    (await copyText(link)) ? toast("Pass link copied") : toast("Couldn't copy", "x");
  });
}

// Organiser app: sign in, events, registrations → passes, links, gate code, live counter.
import {
  cfg, configured, ART, artUrl, passUrl, gateUrl, fmtCode, fmtWhen, fmtTime, fmtDay, esc, plural, eventLifecycle, eventSchedule,
  store, copyText, toast, download, qrSvg, I, paintIcons, PAUSED_MSG, escT, typo, localBackend, getTier
} from "./core.js";
import { parseTable, analyse, toPasses, toCsv, isEmail, isPhone } from "./csv.js";
import { observeMilestone, celebrateMilestone } from "./experience.js";
import { mountRegistrationAdmin } from "./registration-admin.js";
import { mountRegistrationReview } from "./registration-review.js";
let registrationCleanup=null;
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
  if (session && !location.hash) { try { const pending=sessionStorage.getItem("eg_return_route"); sessionStorage.removeItem("eg_return_route"); if (pending && /^#\/e\/[0-9a-f-]{36}(\/edit|\/passes|\/duplicate|\/sessions|\/registrations(?:\/review)?)?$/i.test(pending)) { history.replaceState(null,"",location.pathname+location.search+pending); } } catch {} }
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
  view.innerHTML=`<div class="orbit-workspace op-workspace op-v2 op-compact op-minimal"><aside class="orbit-sidebar"><p class="orbit-kicker">WORKSPACE</p><a href="#">Overview</a><a href="#/new">Create event</a><a href="#/profile" aria-current="page">My profile</a><a href="gate/">Gate scanner ↗</a></aside><main class="orbit-work-main op-main"><header class="op-heading"><h1>My profile<span>.</span></h1><p>Manage your account and organiser details.</p></header><section class="op-hero"><div class="op-hero-body"><div class="op-avatar" id="opAvatar">${esc(initials)}</div><div class="op-identity"><p class="orbit-kicker">ORGANISER ACCOUNT ${demo?"· DEMO":""}</p><h2 id="opName">${esc(p.name||"Your organiser profile")}</h2><p>${esc(p.email||"Email unavailable")}</p><span id="opOrg">${esc(p.organisation||"Add your organisation")}</span></div><a href="#" class="orbit-btn">All events ↗</a></div></section><div class="op-grid"><section id="opPersonal" class="orbit-panel op-panel"><div class="op-mini-progress"><span id="opCompletionLabel">Profile setup</span><progress id="opProgress" max="4" value="0" aria-label="Saved profile completeness"></progress><strong id="opPercent">0%</strong><span id="opCompletionHint" class="sr"></span></div><h2>Profile details</h2><p class="op-muted">Edit your organiser information.</p><form id="opForm" novalidate>${field("Display name","full_name",p.name,80,"Your full name")}${field("Organisation / institution","organisation",p.organisation,100,"Your organisation")}${field("Website","website",p.website,200,"https://example.com")}<label class="op-field"><span>About you <small id="opCount">${p.bio.length}/240</small></span><textarea class="input" name="bio" maxlength="240" rows="4" placeholder="Tell us about your work">${esc(p.bio)}</textarea></label><p id="opError" role="alert" class="op-error" hidden></p><p id="opStatus" role="status" class="op-status"></p><div class="op-actions"><span id="opDirty" role="status">No unsaved changes</span><button type="button" class="orbit-btn" id="opReset">Reset changes</button><button type="submit" class="orbit-btn orbit-primary" id="opSave">Save profile</button></div></form></section><aside class="op-side"><section id="opSecurity" class="orbit-panel op-panel"><h2>Account details</h2><dl class="op-details"><dt>Email address</dt><dd>${esc(p.email||"Unavailable")}</dd><dt>Account type</dt><dd>${demo?"Local demo":"Signed-in organiser"}</dd><dt>Sign-in provider</dt><dd>${esc(demo?"Demo":String(user?.app_metadata?.provider||"Account authentication"))}</dd><dt>Email confirmation</dt><dd>${demo?"Not applicable":user?.email_confirmed_at?"Confirmed":"Not confirmed"}</dd></dl><p class="op-muted">Managed by your sign-in provider.</p><button class="orbit-btn op-signout" id="opSignout" type="button">Sign out</button></section><section id="opActivity" class="orbit-panel op-panel"><h2>Event activity</h2><div id="opStats" class="op-stats" aria-live="polite">Loading event activity…</div><a href="#" class="orbit-btn">View all events ↗</a></section></aside></div></main></div>`;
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
  stopLive();
  organiserMilestones.clear();
  delete view.dataset.event;
  delete view.dataset.screen;
  const h = location.hash || "";
  if (/access_token|error_description|refresh_token/.test(h)) return; // the SDK is still reading a sign-in link
  if (route.last !== undefined && route.last !== h) window.scrollTo(0, 0);
  route.last = h;
  if (!session) { if (/^#\/e\/[a-zA-Z0-9-]{1,80}(\/edit|\/passes|\/duplicate|\/sessions|\/registrations(?:\/review)?)?$/.test(h)) { try { sessionStorage.setItem("eg_return_route",h); } catch {} } return signInView(); }
  document.body.classList.remove("eg-public");
  document.querySelector(".orbit-nav-links a:first-child span").textContent = "Workspace";
  const emailStr = session?.user?.email || "organiser";
  const userInit = (emailStr[0] || "O").toUpperCase();
  const isDemo = localBackend.isDemoSession();
  roleEl.innerHTML = `<details class="orbit-account"><summary aria-label="Account menu"><span class="orbit-avatar">${esc(userInit)}</span><span class="orbit-account-name">Account</span><span aria-hidden="true">⌄</span></summary><div class="orbit-account-menu"><p class="orbit-kicker">SIGNED IN ${isDemo ? "· DEMO" : ""}</p><p class="orbit-email">${esc(emailStr)}</p><a href="#/profile">My profile ↗</a><a href="#/new">Create event ↗</a><button type="button" id="signout">Sign out</button></div></details>`;
  roleEl.querySelector("#signout").addEventListener("click", async () => {
    localBackend.setDemoSession(false);
    if (sb) await sb.auth.signOut();
    session = null;
    try { sessionStorage.removeItem("eg_return_route"); } catch {}
    if (location.hash) location.hash = ""; else route();
  });
  const m = h.match(/^#\/e\/([a-zA-Z0-9-]{1,80})(\/edit|\/passes|\/duplicate|\/sessions|\/registrations(?:\/review)?)?$/);
  const validId = m && (isDemo || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(m[1]));
  const run = () => {
    if (h === "#/profile") return organiserProfile(version);
    if (h === "#/new") return eventForm(null, version);
    if (validId) {
      if (m[2] === "/edit") return eventForm(m[1], version);
      if (m[2] === "/duplicate") return eventForm(null, version, m[1]);
      if (m[2] === "/passes") return passManagementView(m[1], version);
      if (m[2] === "/sessions") return sessionsView(m[1],version);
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
  <div class="orbit-landing">
    <section class="orbit-hero">
      <div class="orbit-hero-copy"><p class="orbit-kicker"><i></i> EVENT ACCESS, SIMPLIFIED</p><h1>Great events.<br>Seamless <em>entry.</em></h1><p>From registration to the front gate. Issue unique QR passes, manage attendees and verify admission in one connected workspace.</p><div class="orbit-actions"><button type="button" id="egGetStarted" class="orbit-btn orbit-primary">Get started <span>↗</span></button><a href="gate/" class="orbit-btn">Open scanner <span>→</span></a></div><small>No app installation required. Gate staff join with a code.</small></div>
      <div class="orbit-hero-art" aria-label="Illustration of the EntryGo ticket and gate workflow"><div class="orbit-art-grid"></div><div class="orbit-art-ring ring-one"></div><div class="orbit-art-ring ring-two"></div><div class="orbit-art-label"><span>ENTRYGO / EXPERIENCE</span><span>PRODUCT PREVIEW</span></div><div class="orbit-art-ticket"><p>ENTRYGO / ACCESS</p><strong>ALL<br>ACCESS.</strong><div class="orbit-art-perf"></div><small>ILLUSTRATIVE PASS</small><div class="orbit-art-bars"></div></div><div class="orbit-art-result"><span>✓</span><div><b>Entry accepted</b><small>Sample scanner result</small></div></div><div class="orbit-art-caption">One pass. One arrival.</div></div>
    </section>
    <div class="orbit-trust"><span>BUILT FOR</span><b>College festivals</b><b>Hackathons</b><b>Conferences</b><b>Live events</b></div>
    <section class="orbit-flow"><div class="orbit-section-title"><p class="orbit-kicker">HOW IT WORKS</p><h2>Three steps. One workflow.</h2></div><div class="orbit-flow-grid"><article><span>01 / ORGANISE</span><h3>Create your event.</h3><p>Set your schedule and import attendee registrations.</p></article><article><span>02 / ISSUE</span><h3>Send individual passes.</h3><p>Generate unique links and share them with attendees.</p></article><article><span>03 / ADMIT</span><h3>Scan at the entrance.</h3><p>Check admission and identify repeat scans across gates.</p></article></div></section>
    <section class="orbit-auth-section"><div><p class="orbit-kicker">YOUR NEXT EVENT</p><h2>Ready when<br>you are.</h2><p>Start with your guest list. We'll bring the entry workflow together.</p></div><div class="hero-auth-console studio-auth" id="egAuth" tabindex="-1"><p class="studio-eyebrow">ORGANISER WORKSPACE</p><h3>Sign in to EntryGo</h3><p class="studio-muted">Create events and manage digital passes.</p><p class="err" id="sErr" role="alert" ${errMsg ? "" : "hidden"}>${esc(errMsg)}</p>
        ${(!sb || cfg.googleSignIn !== false) ? `<button class="google-auth-btn" type="button" id="google"><span class="gdisc">${sb ? I.google : I.arrow}</span><span>${sb ? "Continue with Google" : "Open local demo"}</span></button>` : ""}
        ${sb && cfg.emailSignIn ? `<form id="signin" class="stack" novalidate><label for="email">Email address</label><input class="input" type="email" id="email" placeholder="you@example.com" autocomplete="email" required><button class="btn" type="submit" id="sendBtn"><span class="label">Send sign-in link</span></button></form>` : ""}
        ${sb && cfg.googleSignIn === false && !cfg.emailSignIn ? '<p class="err">Sign-in methods are disabled. Contact your administrator.</p>' : ""}
        <p class="studio-muted">${sb ? "Gate staff can join without an organiser account." : "Local demo only. Do not use demo data for real admission."}</p></div></section>
    <section class="orbit-questions"><h2>Good to know.</h2><div><details><summary>Do gate staff need an account?</summary><p>No. They join using the event's gate code.</p></details><details><summary>Can a pass be used more than once?</summary><p>Production admission is checked at the gate. A pass is accepted once; keep your link private.</p></details><details><summary>Does scanning work offline?</summary><p>Production gate verification requires a server connection.</p></details></div></section>
  </div>`;
  const goAuth = () => { const el = view.querySelector("#egAuth"); el.focus({preventScroll:true}); el.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"}); };
  view.querySelector("#egGetStarted").addEventListener("click",goAuth);
  roleEl.querySelector("#egNavLogin").addEventListener("click",goAuth);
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
      .select("*,gp_passes(count),gp_scans(count)")
      .eq("gp_scans.is_first", true)
      .order("starts_at", { ascending: false });
    if (!routeCurrent(version)) return;
    if (res.error) return fail(res.error);
    data = res.data || [];
  }
  if (!routeCurrent(version)) return;
  const counts = e => ({total:Number(e.gp_passes?.[0]?.count || 0),checked:Number(e.gp_scans?.[0]?.count || 0)});
  const total = data.reduce((n,e)=>n+counts(e).total,0), checked = data.reduce((n,e)=>n+counts(e).checked,0);
  const stats = [["Events",data.length],["Issued passes",total],["Checked in",checked],["Admission rate",total?Math.round(100*checked/total)+"%":"—"]];
  view.innerHTML = `<div class="orbit-workspace"><aside class="orbit-sidebar"><p class="orbit-kicker">WORKSPACE</p><a href="#" aria-current="page">Overview</a><a href="#/new">Create event</a><a href="#/profile">My profile</a><a href="gate/">Gate scanner ↗</a><a href="mailto:entrygo@shahdhairyah.in">Support ↗</a></aside><div class="orbit-work-main"><div class="orbit-page-head"><div><p class="orbit-kicker">ORGANISER / OVERVIEW</p><h1>Your events.</h1><p>Manage registrations, digital passes and admission in one place.</p></div><a class="orbit-btn orbit-primary" href="#/new">+ Create event</a></div><div class="orbit-kpis">${stats.map(([label,value])=>orbitMetric(label,value)).join("")}</div><section class="orbit-panel"><div class="orbit-panel-title"><div><p class="orbit-kicker">EVENT LIBRARY</p><h2>All events <span id="orbitEventCount">${data.length}</span></h2></div><div class="orbit-event-filters"><input id="orbitEventSearch" type="search" placeholder="Search events" aria-label="Search events"><select id="orbitEventStatus" aria-label="Filter event lifecycle"><option value="all">All statuses</option>${["draft","upcoming","ongoing","completed","archived"].map(x=>`<option value="${x}">${x[0].toUpperCase()+x.slice(1)}</option>`).join("")}</select><select id="orbitEventSort" aria-label="Sort events"><option value="recent">Latest event date</option><option value="old">Earliest event date</option><option value="name">Name A–Z</option></select></div></div><div id="orbitEventGrid" class="orbit-event-grid"></div></section></div></div>`;
  const render = () => {
    const q=view.querySelector("#orbitEventSearch").value.trim().toLowerCase(), sort=view.querySelector("#orbitEventSort").value;
    const status=view.querySelector("#orbitEventStatus").value;
    const items=data.filter(e=>(status==="all"||eventLifecycle(e)===status)&&[e.name,e.club,e.venue].some(v=>String(v||"").toLowerCase().includes(q))).sort((a,b)=>sort==="name"?String(a.name).localeCompare(String(b.name)):sort==="old"?new Date(a.starts_at)-new Date(b.starts_at):new Date(b.starts_at)-new Date(a.starts_at));
    view.querySelector("#orbitEventCount").textContent=items.length;
    view.querySelector("#orbitEventGrid").innerHTML=items.map(e=>{const {total,checked}=counts(e);const pct=total?Math.min(100,Math.round(100*checked/total)):0;return `<a class="orbit-event-card" href="#/e/${esc(e.id)}"><div class="orbit-card-art" style="background-image:url('${artUrl(e.art,true)}')"><span class="lc-status lc-${eventLifecycle(e)}">${esc(eventLifecycle(e))}</span></div><div class="orbit-card-body"><p class="orbit-kicker">${esc(e.club||"EVENT WORKSPACE")}</p><h3>${esc(e.name)}</h3><p>${esc(eventSchedule(e))}${e.venue?" · "+esc(e.venue):""}</p><div class="orbit-card-progress"><span>Checked in</span><b>${checked} / ${total}</b></div><progress max="100" value="${pct}" aria-label="Admission progress"></progress><div class="orbit-card-bottom">Open dashboard <span>↗</span></div></div></a>`;}).join("") || `<div class="orbit-empty"><h3>${data.length?"No matching events":"Create your first event."}</h3><p>${data.length?"Try another search.":"Create an event, then issue your first digital pass."}</p>${data.length?"":'<a class="orbit-btn orbit-primary" href="#/new">Create event ↗</a>'}</div>`;
  };
  view.querySelector("#orbitEventSearch").addEventListener("input",render);
  view.querySelector("#orbitEventSort").addEventListener("change",render);
  view.querySelector("#orbitEventStatus").addEventListener("change",render);
  render();
}
function orbitMetric(label,value,id="") { return `<div class="orbit-metric"><span>${esc(label)}</span><strong ${id?'id="'+id+'"':""}>${esc(String(value))}</strong></div>`; }
function orbitEventNav(id,screen) { return `<aside class="orbit-sidebar"><p class="orbit-kicker">EVENT WORKSPACE</p><a href="#">← All events</a><a href="#/e/${esc(id)}" ${screen==="event"?'aria-current="page"':""}>Overview</a><a href="#/e/${esc(id)}/passes" ${screen==="passes"?'aria-current="page"':""}>Passes &amp; attendees</a><a href="#/e/${esc(id)}/sessions" ${screen==="sessions"?'aria-current="page"':""}>Sessions &amp; agenda</a><a href="#/e/${esc(id)}/registrations" ${(screen==="registrations"||screen==="registration-review")?'aria-current="page"':""}>Public registration</a><a href="#/e/${esc(id)}/edit" ${screen==="edit"?'aria-current="page"':""}>Event settings</a><a href="mailto:entrygo@shahdhairyah.in">Support ↗</a></aside>`; }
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

async function registrationView(id,version=routeVersion,review=false){
  const active=()=>routeCurrent(version);
  view.dataset.event=id;view.dataset.screen=review?"registration-review":"registrations";
  view.innerHTML='<div class="orbit-workspace">'+orbitEventNav(id,"registrations")+'<main class="orbit-work-main" id="registrationAdmin"><section class="orbit-panel sc-capacity" role="status">Loading registration workspace…</section></main></div>';
  const root=view.querySelector("#registrationAdmin");
  if(localBackend.isDemoSession()||!sb){root.innerHTML='<section class="orbit-panel sc-capacity"><h2>Public registration requires Supabase</h2><p>Sign in to a real organiser account to publish forms and review live registrations. Demo mode never creates public applications.</p></section>';return;}
  const cleanup=await (review?mountRegistrationReview:mountRegistrationAdmin)({root,sb,id,active,esc,toast,eventSchedule});
  if(active())registrationCleanup=cleanup;else cleanup?.();
}
function parseEventCapacity(raw){
  if(String(raw).trim()==="")return null;
  const n=Number(raw);return Number.isInteger(n)&&n>=1&&n<=1000000?n:NaN;
}
function capacityRemaining(state){return state.ev.max_attendees==null?Infinity:Math.max(0,Number(state.ev.max_attendees)-state.passes.length);}
function renderCapacity(state){
  const el=view.querySelector("#eventCapacity");if(!el)return;
  if(state.ev.max_attendees===undefined&&sb&&!localBackend.isDemoSession()){el.innerHTML='<p class="eo-overline">REGISTRATION CAPACITY</p><h3>Database upgrade required</h3><p>Apply the sessions and capacity SQL migration to configure limits.</p>';return;}
  const max=state.ev.max_attendees,used=state.passes.length,left=capacityRemaining(state);
  el.innerHTML='<div class="sc-cap-head"><div><p class="eo-overline">REGISTRATION CAPACITY</p><h3>'+ (max==null?"Unlimited":used.toLocaleString()+" / "+Number(max).toLocaleString())+'</h3><p>'+used.toLocaleString()+' issued · '+(max==null?"No limit":left.toLocaleString()+" remaining")+'</p></div><a class="orbit-btn" href="#/e/'+esc(state.ev.id)+'/edit">Edit limit</a></div>'+(max==null?"":'<div class="sc-track" role="progressbar" aria-label="Issued pass capacity" aria-valuemin="0" aria-valuemax="'+Number(max)+'" aria-valuenow="'+Math.min(used,Number(max))+'"><i style="width:'+Math.min(100,100*used/Number(max))+'%"></i></div><p class="ef-hint">'+(left===0?"Capacity reached. New pass issuance is blocked.":"Capacity counts issued passes, not gate occupancy.")+'</p>');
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
  view.innerHTML='<section class="orbit-loading" role="status"><h2>Loading event agenda…</h2></section>';
  let ev,rows;
  try{
    if(demo){ev=localBackend.getEvent(id);rows=localBackend.getSessions(id);}
    else{const r=await sb.from("gp_events").select("*").eq("id",id).maybeSingle();if(r.error)throw r.error;ev=r.data;if(ev)rows=await fetchAll("gp_sessions","id,event_id,title,starts_at,ends_at,venue,speaker,notes",id);}
    if(!ev)throw new Error("Event unavailable.");
  }catch(e){if(routeCurrent(version))fail(e);return;}
  if(!routeCurrent(version))return;
  view.dataset.event=id;view.dataset.screen="sessions";document.title="Sessions · "+ev.name+" · EntryGo";
  view.innerHTML='<div class="orbit-workspace">'+orbitEventNav(id,"sessions")+'<main class="orbit-work-main sc-main sc-studio"><header class="pm-hero"><div><a class="pm-back" href="#/e/'+esc(id)+'">← Event overview</a><p class="pm-overline">ENTRYGO / PROGRAMME STUDIO</p><h1>Sessions &amp; agenda<span>.</span></h1><p>'+esc(ev.name)+' · '+esc(eventSchedule(ev))+'</p></div><div class="sc-hero-actions"><button class="orbit-btn" id="scRefresh">↻ Refresh</button><button class="orbit-btn orbit-primary" id="scNew">+ New session</button></div></header><section class="sc-metrics" id="scMetrics" aria-label="Programme statistics"></section><div class="sc-layout"><section class="orbit-panel sc-editor"><p class="eo-overline">SESSION EDITOR</p><h2 id="scFormTitle">Create session</h2><p class="ef-hint">Times use your device time zone. Parallel sessions are allowed. Sessions are planning records, not separate QR access permissions.</p><form id="scForm" class="stack"><label class="ef-field"><span>Session title *</span><input class="input" name="title" maxlength="120" placeholder="e.g. Opening keynote" required></label><div class="ef-two"><label class="ef-field"><span>Starts *</span><input class="input" name="starts" type="datetime-local" required></label><label class="ef-field"><span>Ends *</span><input class="input" name="ends" type="datetime-local" required></label></div><label class="ef-field"><span>Room / venue</span><input class="input" name="venue" maxlength="120" placeholder="e.g. Main auditorium"></label><label class="ef-field"><span>Speaker / host</span><input class="input" name="speaker" maxlength="120" placeholder="Speaker or host name"></label><label class="ef-field"><span>Notes</span><textarea class="input" name="notes" maxlength="1000" rows="3"></textarea></label><div class="sc-duration" id="scDuration" role="status"></div><p id="scError" role="alert" class="ef-error" hidden></p><div class="orbit-actions"><button class="orbit-btn orbit-primary" type="submit">Save session</button><button class="orbit-btn" type="button" id="scReset">Clear</button></div></form></section><section class="orbit-panel sc-list-panel"><p class="eo-overline">EVENT TIMELINE</p><h2>Programme <span id="scCount"></span></h2><div class="sc-tools"><label>Search sessions<input class="input" id="scSearch" type="search" placeholder="Title, speaker, venue…"></label><label>Status<select class="input" id="scFilter"><option value="all">All sessions</option><option value="Upcoming">Upcoming</option><option value="Ongoing">Ongoing</option><option value="Completed">Completed</option></select></label><label>Day<select class="input" id="scDay"><option value="all">All days</option></select></label></div><p id="scListError" class="ef-error" role="alert" hidden></p><div id="scList"></div></section></div></main></div>';
  const get=x=>view.querySelector("#"+x),form=get("scForm"),field=n=>form.elements.namedItem(n),err=get("scError"),list=get("scList");
  let editing=null,busy=false;const sessionStatus=(r,now)=>now<Date.parse(r.starts_at)?"Upcoming":now>=Date.parse(r.ends_at)?"Completed":"Ongoing";const duration=ms=>{const m=Math.max(0,Math.round(ms/60000));return (Math.floor(m/60)?Math.floor(m/60)+"h ":"")+(m%60||!Math.floor(m/60)?m%60+"m":"");};function updateDuration(){const ms=Date.parse(field("ends").value)-Date.parse(field("starts").value);get("scDuration").textContent=Number.isFinite(ms)&&ms>0?"Duration · "+duration(ms):"Choose a valid time range";}
  const active=()=>routeCurrent(version)&&form.isConnected;
  const localTime=d=>ymd(d)+"T"+hm(d);
  const error=m=>{err.textContent=m;err.hidden=!m;};
  const setBusy=v=>{busy=v;form.querySelectorAll("button,input,textarea").forEach(x=>x.disabled=v);list.querySelectorAll("button").forEach(x=>x.disabled=v);get("scRefresh").disabled=v;get("scNew").disabled=v;};
  function reset(){editing=null;form.reset();get("scFormTitle").textContent="Create session";const start=new Date(ev.starts_at),end=new Date(Math.min(start.getTime()+3600000,ev.ends_at?Date.parse(ev.ends_at):Infinity));field("starts").value=localTime(start);field("ends").value=localTime(end);error("");updateDuration();}
  function draw(){
    const now=Date.now();rows.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.title.localeCompare(b.title));
    const days=[...new Set(rows.map(r=>ymd(new Date(r.starts_at))))],daySelect=get("scDay"),selected=daySelect.value;
    daySelect.innerHTML='<option value="all">All days</option>'+days.map(d=>'<option value="'+esc(d)+'">'+esc(new Date(d+"T12:00").toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}))+'</option>').join("");daySelect.value=days.includes(selected)?selected:"all";
    const stats=[["Total sessions",rows.length],["Upcoming",rows.filter(r=>sessionStatus(r,now)==="Upcoming").length],["Ongoing",rows.filter(r=>sessionStatus(r,now)==="Ongoing").length],["Completed",rows.filter(r=>sessionStatus(r,now)==="Completed").length]];
    get("scMetrics").innerHTML=stats.map(([label,n])=>'<div class="sc-metric"><span>'+label+'</span><strong>'+n+'</strong></div>').join("");
    const q=get("scSearch").value.trim().toLowerCase(),filter=get("scFilter").value,shown=rows.filter(r=>(daySelect.value==="all"||ymd(new Date(r.starts_at))===daySelect.value)&&(filter==="all"||sessionStatus(r,now)===filter)&&[r.title,r.venue,r.speaker,r.notes].join(" ").toLowerCase().includes(q));
    get("scCount").textContent=shown.length+" / "+rows.length;
    let day="";list.innerHTML=shown.length?shown.map((r,i)=>{const d=new Date(r.starts_at),end=new Date(r.ends_at),key=ymd(d),heading=key!==day?'<h3 class="sc-day">'+esc(d.toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric",year:"numeric"}))+'</h3>':"";day=key;const status=sessionStatus(r,now);return heading+'<article class="sc-session" style="--sc-delay:'+Math.min(i,8)*25+'ms"><div class="sc-time">'+esc(hm(d))+'<small>to '+esc(hm(end))+(ymd(end)!==key?' · '+esc(ymd(end)):"")+'</small><small>'+esc(duration(+end-+d))+'</small></div><div class="sc-content"><span class="sc-status sc-'+status.toLowerCase()+'">'+status+'</span><h3>'+esc(r.title)+'</h3><div class="sc-meta"><span>Venue · '+esc(r.venue||"Not set")+'</span><span>Host · '+esc(r.speaker||"Not set")+'</span></div>'+(r.notes?'<details class="sc-notes"><summary>Session notes</summary><p>'+esc(r.notes)+'</p></details>':"")+'<div class="orbit-actions"><button class="orbit-btn" data-edit="'+esc(r.id)+'">Edit</button><button class="orbit-btn" data-copy="'+esc(r.id)+'">Duplicate</button><button class="orbit-btn sc-delete" data-delete="'+esc(r.id)+'">Delete</button></div></div></article>';}).join(""):'<div class="sc-empty"><strong>'+(rows.length?"No matching sessions":"Your programme starts here")+'</strong><p>'+(rows.length?"Change your search or filters.":"Create a session to build your event agenda.")+'</p><button class="orbit-btn" data-empty>'+(rows.length?"Clear filters":"Create session")+'</button></div>';
  }
  get("scSearch").oninput=draw;get("scFilter").onchange=draw;get("scDay").onchange=draw;form.oninput=updateDuration;
  get("scNew").onclick=()=>{if(busy)return;reset();field("title").focus();};
  get("scReset").onclick=reset;get("scRefresh").onclick=()=>{if(!busy&&confirm("Refresh the agenda? Unsaved editor changes will be discarded."))route();};
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;error("");
    const start=new Date(field("starts").value),end=new Date(field("ends").value);
    const row={event_id:id,title:field("title").value.trim(),starts_at:Number.isFinite(+start)?start.toISOString():"",ends_at:Number.isFinite(+end)?end.toISOString():"",venue:field("venue").value.trim(),speaker:field("speaker").value.trim(),notes:field("notes").value.trim()};
    const invalid=validateSession(ev,row);if(invalid)return error(invalid);
    setBusy(true);
    try{
      let saved;
      if(demo)saved=localBackend.saveSession({...row,...(editing?{id:editing}:{})});
      else{const {event_id,...fields}=row;const q=editing?sb.from("gp_sessions").update(fields).eq("event_id",id).eq("id",editing):sb.from("gp_sessions").insert(row);const r=await q.select("*").single();if(r.error)throw r.error;saved=r.data;}
      if(!saved)throw new Error("Session save not confirmed.");
      if(!active())return;rows=rows.filter(r=>r.id!==saved.id).concat(saved);reset();draw();toast("Session saved");
    }catch(e){if(active())error(e?.message||"Could not save session.");}finally{if(active())setBusy(false);}
  };
  list.onclick=async e=>{
    const b=e.target.closest("button");if(!b||busy)return;
    if(b.hasAttribute("data-empty")){get("scSearch").value="";get("scFilter").value="all";get("scDay").value="all";draw();if(!rows.length)field("title").focus();return;}
    const r=rows.find(x=>x.id===(b.dataset.edit||b.dataset.copy||b.dataset.delete));if(!r)return;
    if(b.dataset.edit||b.dataset.copy){editing=b.dataset.edit?r.id:null;get("scFormTitle").textContent=editing?"Edit session":"Duplicate session";for(const k of ["title","venue","speaker","notes"])field(k).value=r[k]||"";if(!editing)field("title").value=(r.title.slice(0,113)+" (copy)");field("starts").value=localTime(new Date(r.starts_at));field("ends").value=localTime(new Date(r.ends_at));error("");updateDuration();field("title").focus();return;}
    if(!confirm("Delete this session? Existing event passes are unaffected."))return;
    get("scListError").hidden=true;setBusy(true);try{if(demo)localBackend.deleteSession(id,r.id);else{const res=await sb.from("gp_sessions").delete().eq("event_id",id).eq("id",r.id).select("id").single();if(res.error)throw res.error;}if(active()){rows=rows.filter(x=>x.id!==r.id);if(editing===r.id)reset();draw();toast("Session deleted");}}catch(e){if(active()){get("scListError").textContent=e?.message||"Could not delete session.";get("scListError").hidden=false;}}finally{if(active())setBusy(false);}
  };
  reset();draw();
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
    else{const {data,error}=await sb.from("gp_events").select("*").eq("id",loadId).maybeSingle();if(!routeCurrent(version))return;if(error||!data)return fail(error||new Error("Event not found"));ev=data;}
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
  view.innerHTML=`<div class="ef-studio orbit-form-shell"><header class="ef-hero"><div><a class="ef-back" href="${back}">← ${id?"Event overview":"All events"}</a><p class="ef-kicker">ENTRYGO / EVENT SETUP STUDIO</p><h1>${sourceId?"Duplicate event":id?"Edit event":"Create an event"}<span>.</span></h1><p>${sourceId?"Review copied settings and schedule. Attendees, scans and gate credentials are not copied.":id?"Refine your event details and visual identity.":"Choose a template, schedule your event and publish when ready."}</p></div><div class="ef-hero-mark"><img src="assets/img/logo.png?v=qr-2026" alt="" width="48" height="48"><span>SCAN · CHECK IN · DONE</span></div></header>
  <div class="ef-layout"><form id="evForm" novalidate class="ef-form"><div class="ef-progress"><span id="efReady">0 / 3 required fields</span><div class="ef-track"><i id="efProgress"></i></div><span id="efReadyLabel">In progress</span></div>
  <section class="ef-panel">${heading("01","Event essentials","Tell attendees what they are joining.")}${field("Event name","name","e.g. Annual Technology Summit",ev.name,80,true)}<div class="ef-field"><span>Event template</span><select class="input" id="eventTemplate"><option value="custom">Custom event</option>${Object.entries(templates).map(([key,t])=>`<option value="${key}" ${key===templateKey?"selected":""}>${esc(t.name)}</option>`).join("")}</select><button type="button" class="orbit-btn" id="applyEventTemplate">Apply template defaults</button><small class="ef-hint">Replaces the name, artwork, colours and end time. All fields remain editable.</small></div><label class="ef-field"><span>Lifecycle</span><select id="eventMode" class="input" ${sourceId?"disabled":""}><option value="draft" ${mode==="draft"?"selected":""}>Draft — admission disabled</option><option value="published" ${mode==="published"?"selected":""}>Published — schedule-based status</option>${id?`<option value="archived" ${mode==="archived"?"selected":""}>Archived — admission disabled</option>`:""}</select></label>${field("Host / organisation","club","e.g. Engineering Department",ev.club,80)}</section>
  <section class="ef-panel">${heading("02","Schedule & location","Set the event date, local time and venue.")}<div class="ef-two"><label class="ef-field"><span>Start date <b>*</b></span><input class="input" id="inDate" name="date" type="date" required value="${ymd(when)}"></label><label class="ef-field"><span>Start time <b>*</b></span><input class="input" id="inTime" name="time" type="time" required value="${hm(when)}"></label></div><div class="ef-two"><label class="ef-field"><span>End date</span><input class="input" id="inEndDate" type="date" value="${ending?ymd(ending):""}"></label><label class="ef-field"><span>End time</span><input class="input" id="inEndTime" type="time" value="${ending?hm(ending):""}"></label></div><p class="ef-hint" id="efDuration"></p><p class="ef-hint" id="efTimezone"></p>${field("Venue","venue","e.g. Main Auditorium, Campus A",ev.venue,120)}<label class="ef-field"><span>Maximum attendees <small>Optional</small></span><input class="input" id="inCapacity" type="number" min="1" max="1000000" step="1" value="${esc(String(ev.max_attendees??""))}" placeholder="Unlimited"><small class="ef-hint">Limits issued passes, not simultaneous occupancy. Leave blank for unlimited. Duplicates copy this limit, not the session agenda.</small></label></section>
  <section class="ef-panel">${heading("03","Event artwork","Select a visual theme for your event.")}<fieldset class="ef-art-field"><legend class="ef-hint">Choose an artwork</legend><div class="ef-art" id="artPick">${ART.map((art,i)=>'<label><input type="radio" name="art" value="'+i+'" '+(i===selectedArt?'checked':'')+' aria-label="'+esc(art.name)+'"><img src="'+esc(artUrl(i,true))+'" alt="" loading="lazy" width="240" height="240"><span>'+esc(art.name)+'</span><i aria-hidden="true">✓</i></label>').join("")}</div></fieldset></section>
  <section class="ef-panel">${heading("04","Branding studio","Personalise your local design preview.")}<div class="ef-presets ef-palettes" id="brandPresets">${palettes.map(([l,c1,c2])=>'<button type="button" class="brand-preset-chip" data-a1="'+c1+'" data-a2="'+c2+'" aria-pressed="false"><i style="background:linear-gradient(135deg,'+c1+','+c2+')"></i>'+l+'</button>').join("")}</div><div class="ef-two"><label class="ef-field"><span>Primary colour <small id="efHex1"></small></span><input class="input" type="color" id="brandAccent" name="brandAccent" value="${accent}"></label><label class="ef-field"><span>Secondary colour <small id="efHex2"></small></span><input class="input" type="color" id="brandAccent2" name="brandAccent2" value="${accent2}"></label></div><label class="ef-field"><span>Event logo URL <small>HTTPS</small></span><input class="input" id="brandLogo" name="brandLogo" placeholder="https://example.com/logo.png" autocomplete="off" value="${esc(setupLogo(brand.logo))}"></label><div class="ef-upload"><label class="orbit-btn">Upload logo<input class="sr" type="file" id="brandLogoFile" accept="image/png,image/jpeg,image/webp"></label><button type="button" class="orbit-btn" id="efClearLogo">Remove logo</button><span class="ef-hint" id="efLogoStatus"></span></div><label class="ef-field"><span>Pass tagline <small>Optional</small></span><input class="input" id="brandTagline" name="brandTagline" maxlength="80" value="${esc(String(brand.tagline||ev.brand_tagline||"").slice(0,80))}" placeholder="e.g. Carry your college ID"></label><p class="ef-hint">Brand colours, logo and tagline use the existing browser-local storage. They are not guaranteed to appear on other devices.</p></section>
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
      try{localStorage.setItem("gp_brand_"+savedId,JSON.stringify(brandData));}catch{toast("Event saved, but local branding could not be stored.","x");}
      if(active()){toast(sourceId?"Event duplicated as a new draft":id?"Event updated":"Event created");location.hash="#/e/"+savedId;}
    }catch(e){if(active())setError(/column.*(?:max_attendees|ends_at|lifecycle_mode|event_template)|schema cache/i.test(e?.message||"")?"Database upgrade required. Apply the manual admission and sessions/capacity migrations in Supabase.":e?.message||"Unable to save event. Try again.");}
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
  let ev, passes = [], scans = [];
  if (localBackend.isDemoSession() || !sb) {
    ev = localBackend.getEvent(id);
    if (!ev) return null;
    passes = localBackend.getPasses(id);
    scans = localBackend.getScans(id).map(s => ({ ...s, is_first: s.accepted }));
  } else {
    const r = await sb.from("gp_events").select("*").eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return null;
    ev = r.data;
    [passes, scans] = await Promise.all([
      fetchAll("gp_passes", "id,name,contact,tier,token,created_at", id),
      fetchAll("gp_scans", "id,pass_id,is_first,gate,scanned_at", id),
    ]);
  }
  passes = (passes || []).filter(Boolean).map(p=>({...p,name:String(p.name??"Unnamed attendee"),contact:String(p.contact??""),created_at:String(p.created_at??"")}));
  scans = (scans || []).filter(Boolean);
  ev = {...ev,name:String(ev.name??"Untitled event"),club:String(ev.club??""),venue:String(ev.venue??""),gate_code:String(ev.gate_code??"")};
  passes.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.name.localeCompare(b.name));
  const state = { ev, passes, scans, first: new Map(), bounced: 0, upload: null, filter: "", filterStatus: "all", filterTier: "all", pageSize: 10, shown: 10 };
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
  <header class="eo-hero"><div class="eo-hero-art" id="poster" aria-hidden="true"></div><div class="eo-hero-content"><a href="#" class="eo-back">← All events</a><p class="eo-overline">ENTRYGO / EVENT COMMAND CENTRE</p><h1>${esc(ev.name)}<span>.</span></h1><p class="eo-host">${esc(ev.club||"Your event workspace")}</p><div class="eo-hero-meta"><span>${pmIcon("clock")} ${esc(date)}</span><span>${esc(ev.venue||"Venue not specified")}</span></div><div class="eo-hero-actions"><a class="orbit-btn orbit-primary" id="orbitOpenGate" ${ev.gate_code?`href="${esc(gateUrl(ev.gate_code))}" target="_blank" rel="noopener noreferrer"`:'aria-disabled="true"'}>Open gate scanner ↗</a><a class="orbit-btn" href="#/e/${esc(id)}/passes">Manage passes ↗</a><a class="eo-link" href="#/e/${esc(id)}/edit">Edit event</a><a class="orbit-btn" href="#/e/${esc(id)}/duplicate">Duplicate event ↗</a></div></div><div class="eo-hero-side"><img src="assets/img/logo.png?v=qr-2026" alt="" width="40" height="40"><span>EVENT OPERATIONS</span><strong class="lc-status lc-${lifecycle}">${esc(lifecycle)}</strong><small>${localBackend.isDemoSession()?"Local demo workspace":"Authenticated workspace"}</small></div></header>
  <section class="orbit-panel lc-panel"><div class="lc-heading"><div><p class="eo-overline">EVENT LIFECYCLE / SCHEDULE</p><h2>${esc(lifecycle[0].toUpperCase()+lifecycle.slice(1))}</h2><p>${esc(date)} · ${esc(ev.event_template?ev.event_template.replaceAll("_"," "):"custom event")}</p></div><div class="orbit-actions">${(ev.lifecycle_mode!==undefined||localBackend.isDemoSession())?`<button id="lcToggle" class="orbit-btn orbit-primary" type="button">${(ev.lifecycle_mode||"published")==="published"?"Move to draft":"Publish event"}</button><button id="lcArchive" class="orbit-btn" type="button">${ev.lifecycle_mode==="archived"?"Restore as draft":"Archive event"}</button>`:'<a class="orbit-btn" href="#/e/'+esc(id)+'/edit">Configure schedule</a>'}</div></div><p class="ef-hint">${ev.ends_at?"Admissions close at the scheduled end.":"No end date is set for this existing event."} Draft and archived events cannot admit attendees. Published events allow early admission.</p><div id="lcDaily"></div></section><section class="eo-metrics" aria-label="Event statistics">${[["Issued passes","Total credentials","ticket"],["Checked in","Recorded admissions","check"],["Awaiting entry","Not yet admitted","clock"],["Admission rate","Share checked in","chart"]].map(([label,sub,ico],i)=>`<article class="eo-metric"><span class="eo-metric-icon">${pmIcon(ico)}</span><p>${label}</p><strong id="orbitMetric${i}">${esc(String(orbitCounts(state)[i]))}</strong><small>${sub}</small>${i===3?'<div class="eo-mini-track"><i id="eoProgress"></i></div>':""}</article>`).join("")}</section>
  <section id="eventCapacity" class="orbit-panel sc-capacity" aria-live="polite"></section><section class="orbit-panel sc-agenda-link"><div><p class="eo-overline">REGISTRATION / APPLICATIONS</p><h3>Public registration</h3><p>Publish a custom form, review applications and issue passes only after approval.</p></div><a class="orbit-btn orbit-primary" href="#/e/${esc(id)}/registrations">Manage registrations ↗</a></section><section class="orbit-panel sc-agenda-link"><div><p class="eo-overline">PROGRAMME / AGENDA</p><h3>Session management</h3><p>Plan talks, workshops and parallel tracks within this event.</p></div><a class="orbit-btn orbit-primary" href="#/e/${esc(id)}/sessions">Manage sessions ↗</a></section><div class="eo-section-head"><div><p class="eo-overline">01 / EVENT OPERATIONS</p><h2>Run your event</h2></div><button id="eoRefresh" class="orbit-btn" type="button">${pmIcon("refresh")} Refresh data</button></div>
  <div class="eo-operations"><section class="orbit-panel eo-panel eo-registration"><div class="eo-panel-head"><span class="eo-panel-icon">${pmIcon("ticket")}</span><div><h3>Issue digital passes</h3><p>Import registrations or add attendees individually.</p></div></div><div id="regSlot" class="stack"></div><div class="eo-directory-link"><div><strong id="pcount">${esc(plural(state.passes.length,"pass","passes"))}</strong><small>Manage, filter and print your credentials.</small></div><a class="orbit-btn" href="#/e/${esc(id)}/passes">Pass management ↗</a></div></section>
  <section class="orbit-panel eo-panel eo-gate"><div class="eo-panel-head"><span class="eo-panel-icon">${pmIcon("shield")}</span><div><h3>Staff gate access</h3><p>Share only with authorised gate staff.</p></div></div><div class="gatebox" id="gatebox"></div></section></div>
  <div class="eo-section-head"><div><p class="eo-overline">02 / ADMISSION INTELLIGENCE</p><h2>Attendance &amp; activity</h2></div><span class="eo-context">${localBackend.isDemoSession()?"Demo records":"Recorded scan data"}</span></div>
  <section class="orbit-panel eo-panel"><div id="stat"></div></section>
  <section class="orbit-panel eo-panel"><div id="analyticsSlot"></div></section>
  <details class="orbit-panel eo-panel eo-details"><summary><div><p class="eo-overline">03 / CONFIGURATION</p><h3>Event information</h3><p>Host, schedule, location and identifier</p></div><span class="eo-link">View details</span></summary><dl class="orbit-details-grid"><div><dt>Event name</dt><dd>${esc(ev.name)}</dd></div><div><dt>Organiser / host</dt><dd>${esc(ev.club||"Not specified")}</dd></div><div><dt>Date &amp; time</dt><dd>${esc(date)}</dd></div><div><dt>Venue</dt><dd>${esc(ev.venue||"Not specified")}</dd></div><div><dt>Event ID</dt><dd class="orbit-id">${esc(id)}</dd></div><div><dt>Gate setup</dt><dd>${ev.gate_code?"Gate code configured":"No gate code configured"}</dd></div></dl><a class="orbit-btn" href="#/e/${esc(id)}/edit">Edit event details ↗</a></details>
  <section class="eo-danger"><div><strong>Delete event</strong><p>Permanent removal of the event and its associated data.</p></div><button class="orbit-btn orbit-danger-btn" type="button" id="del">${I.trash}Delete event</button></section></main></div>`;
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
    if (Date.now() - armed > 4000) { armed = Date.now(); del.innerHTML = `${I.trash}Tap again to delete ${plural(state.passes.length, "pass", "passes")}`; setTimeout(() => { if (del.isConnected) del.innerHTML = `${I.trash}Delete event`; }, 4000); return; }
    del.disabled = true;
    if (localBackend.isDemoSession() || !sb) {
      localBackend.deleteEvent(id);
      toast("Event deleted");
      location.hash = "";
      return;
    }
    const { error } = await sb.from("gp_events").delete().eq("id", id);
    if (error) { del.disabled = false; return toast(error.message, "x"); }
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
    try { render(state); }
    catch(error) {
      console.error("EntryGo panel failed:",selector,error);
      const el=view.querySelector(selector);
      if(el){el.innerHTML='<p class="orbit-panel-error" role="alert">This section could not be displayed. <button class="orbit-btn" type="button">Retry section</button></p>';el.querySelector("button").addEventListener("click",()=>{try{render(state);}catch(e){console.error("Panel retry failed",e);toast("Section could not be loaded. Refresh the event.","x");}});}
    }
  }
}
async function passManagementView(id, version = routeVersion) {
  const state=await openEventState(id,version,"passes");
  if(!state)return;
  const {ev}=state;
  Object.assign(state,{pageSize:20,page:1,sort:"recent",selected:new Set(),scope:"filtered",filterDispatch:"all"});
  document.title="Pass management · "+ev.name+" · EntryGo";
  view.dataset.event=id;view.dataset.screen="passes";
  view.innerHTML=`<div id="organiserMilestone" class="experience-milestone-host" role="status" aria-live="polite"></div><div class="orbit-workspace pm-studio">${orbitEventNav(id,"passes")}<main class="orbit-work-main pm-main"><header class="pm-hero"><div><a class="pm-back" href="#/e/${esc(id)}">← Event overview</a><p class="pm-overline">ENTRYGO / ATTENDEE OPERATIONS</p><h1>Pass management<span>.</span></h1><p class="pm-event-name">${esc(ev.name)}</p><p class="pm-subtitle">Manage every credential, from registration to admission.</p></div><div class="pm-hero-actions"><a class="orbit-btn" href="#/e/${esc(id)}">Event dashboard ↗</a><a class="orbit-btn orbit-primary" href="#/e/${esc(id)}">+ Issue passes</a></div></header>
  <section id="eventCapacity" class="orbit-panel sc-capacity" aria-live="polite"></section><section class="pm-metrics" aria-label="Admission summary">${[["Issued passes","All event credentials","ticket"],["Checked in","Admission recorded","check"],["Awaiting entry","Not yet admitted","clock"],["Admission rate","Event attendance","chart"]].map(([label,sub,ico],i)=>`<article class="pm-metric"><span class="pm-metric-icon">${pmIcon(ico)}</span><p>${label}</p><strong id="orbitMetric${i}">${esc(String(orbitCounts(state)[i]))}</strong><small>${sub}</small>${i===3?'<div class="pm-progress"><i id="pmProgress"></i></div>':""}</article>`).join("")}</section>
  <section class="pm-directory orbit-panel"><div class="pm-directory-head"><div><p class="pm-overline">ATTENDEE DIRECTORY</p><h2>All credentials <span id="pcount"></span></h2><p>Search, organise and manage your passes.</p></div><button class="orbit-btn" type="button" id="pmRefresh">${pmIcon("refresh")} Refresh</button></div><div id="passTools"></div><div class="pm-table-wrap"><div class="pm-table-heading"><label class="pm-check"><input type="checkbox" id="pmSelectPage" aria-label="Select all attendees on this page"></label><span>Attendee</span><span>Pass type</span><span>Admission</span><span>Dispatch</span><span>Actions</span></div><ul class="passlist pm-passlist orbit-passlist pm-directory-list" id="plist"></ul></div><div class="pm-pagination" id="more"></div></section><p class="pm-note">${pmIcon("shield")} Pass links are private access credentials. Dispatch status is recorded on this device, not a delivery receipt.</p></main></div>`;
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
  const buttons=view.querySelectorAll("#cpAll,#csv,#printBadgesBtn");buttons.forEach(b=>b.disabled=!pmActionList(state).length);
  const select=view.querySelector("#pmSelectPage");if(select){const visible=state.visible||[],n=visible.filter(p=>state.selected.has(p.id)).length;select.checked=!!visible.length&&n===visible.length;select.indeterminate=n>0&&n<visible.length;select.disabled=!visible.length;}
}

// ── registrations: file / paste → preview → generate ──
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
        <button class="btn small btn-glow-cyan" type="button" id="quickAddBtn" style="border-color:#38BDF8;color:#38BDF8">${I.plus}Add Single Pass (VIP / Standard)</button>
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
              <option value="VIP">⭐ VIP PASS</option>
              <option value="Volunteer">🤝 VOLUNTEER</option>
              <option value="Backstage">⚡ BACKSTAGE STAFF</option>
              <option value="Standard" selected>🎟️ STANDARD PASS</option>
            </select>
          </label>
        </div>
        <label class="field">
          <span>Phone or Email (Required)</span>
          <input class="input" id="qaContact" placeholder="e.g. 9876543210 or name@gmail.com" autocomplete="off" required>
        </label>
        <button class="btn-primary compact" type="button" id="qaSubmit">
          <span class="tix">${I.ticket}</span>
          <span class="label">Generate Pass Immediately</span>
        </button>
      </div>

      <div id="pasteBox" class="stack" hidden>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:12px;color:#94A3B8">Paste cells from sheet (Name, Phone/Email):</span>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="font-size:11px;color:#94A3B8">Tier:</span>
            <select class="select" id="pasteTier" style="padding:2px 8px;font-size:11px">
              <option value="Standard">Standard</option>
              <option value="VIP">⭐ VIP</option>
              <option value="Volunteer">🤝 Volunteer</option>
              <option value="Backstage">⚡ Backstage</option>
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

    slot.querySelector("#qaSubmit").addEventListener("click", async () => {
      const nameIn = slot.querySelector("#qaName").value.trim();
      const tierIn = slot.querySelector("#qaTier").value;
      const contactIn = slot.querySelector("#qaContact").value.trim();
      if (!nameIn) return toast("Enter attendee name", "x");
      if (!contactIn) return toast("Enter phone number or email address", "x");

      const newPass = [{
        event_id: state.ev.id,
        name: nameIn,
        contact: contactIn,
        tier: tierIn
      }];

      if(state.issuing)return;
      if(capacityRemaining(state)<1)return toast("Event capacity reached.","x");
      state.issuing=true;const submit=slot.querySelector("#qaSubmit");submit.disabled=true;
      const res = await insertPassesWithFallback(state.ev.id, newPass);
      state.issuing=false;submit.disabled=false;
      if(!slot.isConnected||view.dataset.event!==state.ev.id)return;
      if (res.error) return toast(res.error.message, "x");
      if (res.data) state.passes.push(...res.data);

      toast(`Created ${tierIn} pass for ${nameIn}`);
      renderReg(state); renderStat(state); renderAnalytics(state); renderPassTools(state); renderList(state);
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
        <label class="field"><span>Contact column</span><select class="select" id="contactCol">${opt(contactCol, true)}</select></label>
        <label class="field"><span>Tier column</span><select class="select" id="tierCol">${opt(tierCol, true)}</select></label>
        <label class="field">
          <span>Default Tier (for rows without tier)</span>
          <select class="select" id="batchTier">
            <option value="Standard" ${defaultTier === "Standard" ? "selected" : ""}>🎟️ Standard</option>
            <option value="VIP" ${defaultTier === "VIP" ? "selected" : ""}>⭐ VIP</option>
            <option value="Volunteer" ${defaultTier === "Volunteer" ? "selected" : ""}>🤝 Volunteer</option>
            <option value="Backstage" ${defaultTier === "Backstage" ? "selected" : ""}>⚡ Backstage</option>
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

function loadRows(state, text, fileName, defaultTier = "Standard") {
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
      done += res.data.length;
    }
  }
  await new Promise((r) => setTimeout(r, 450));
  gc.textContent = done;
  state.upload = null;
  state.issuing=false;
  if(view.dataset.event!==state.ev.id||!slot.isConnected)return;
  if (failed) toast(`Stopped after ${done}: ${failed.message}`, "x");
  else toast(`${plural(done, "pass", "passes")} ready`);
  renderReg(state); renderStat(state); renderAnalytics(state); renderPassTools(state); renderList(state);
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
      <button class="btn small danger" type="button" id="rot" style="border-color:rgba(244,63,94,0.3)">${I.refresh}New code</button>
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
    if(view.dataset.event===ev.id){renderGate(state, showQr);updateOrbitMetrics(state);}
    toast("New gate code active. Previous code has been revoked.");
  });
}

// ── passes: tools + list ──

// ── A6 Bulk Sending: interactive Send Queue modal & template editor ──
const DEFAULT_MSG_TEMPLATE = `🎟️ Official Entry Pass for {event}

Hi {name}! Your {tier} entry pass is confirmed and ready.

Pass Link: {link}

⚠️ IMPORTANT: Turn screen brightness to max at the gate. This pass works once.

See you at the event!
Powered by EntryGo · https://entrygo.live`;

function getSavedTemplate() {
  return localStorage.getItem("gp_msg_template") || DEFAULT_MSG_TEMPLATE;
}

function saveTemplate(tpl) {
  localStorage.setItem("gp_msg_template", tpl);
}

function formatTpl(tpl, state, p) {
  const ev = state.ev;
  const tier = getTier(p);
  const tierLabel = tier.shortLabel === "VIP" ? "VIP" : tier.shortLabel === "VOLUNTEER" ? "Volunteer" : tier.shortLabel === "BACKSTAGE" ? "Backstage" : "Standard";
  return tpl
    .replace(/{name}/g, p.name)
    .replace(/{event}/g, ev.name)
    .replace(/{tier}/g, tierLabel)
    .replace(/{link}/g, passUrl(p.token));
}

function getSentStatus(passId) {
  const ts = localStorage.getItem(`gp_sent_${passId}`);
  if (!ts) return null;
  return new Date(ts);
}

function markPassSent(passId) {
  const now = new Date().toISOString();
  localStorage.setItem(`gp_sent_${passId}`, now);
  return now;
}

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

function openSendQueue(state) {
  document.querySelector(".queue-modal-overlay")?.remove();

  let queueFilter = "all"; // 'all', 'unsent', 'sent'
  let curIdx = 0;
  let tpl = getSavedTemplate();

  const getFilteredList = () => {
    return state.passes.filter(p => {
      const isSent = !!getSentStatus(p.id);
      if (queueFilter === "unsent") return !isSent;
      if (queueFilter === "sent") return isSent;
      return true;
    });
  };

  const overlay = document.createElement("div");
  overlay.className = "queue-modal-overlay";

  function renderQueueModal() {
    const list = getFilteredList();
    if (curIdx >= list.length) curIdx = Math.max(0, list.length - 1);
    const p = list[curIdx];

    const totalAll = state.passes.length;
    const sentCountAll = state.passes.filter(x => !!getSentStatus(x.id)).length;
    const pct = totalAll ? Math.min(100, Math.round((sentCountAll / totalAll) * 100)) : 0;

    let sendAction = null;
    let formattedMsg = "";
    let isAlreadySent = false;
    let sentTimeStr = "";

    if (p) {
      formattedMsg = formatTpl(tpl, state, p);
      const c = p.contact || "";
      const sentTime = getSentStatus(p.id);
      isAlreadySent = !!sentTime;
      if (isAlreadySent) sentTimeStr = fmtTime(sentTime);

      if (isEmail(c)) {
        sendAction = {
          type: "email",
          label: "Send by Email",
          icon: I.mail,
          href: `mailto:${encodeURIComponent(c)}?subject=${encodeURIComponent(`Your pass for ${state.ev.name}`)}&body=${encodeURIComponent(formattedMsg)}`
        };
      } else if (isPhone(c)) {
        let d = c.replace(/\D/g, "");
        if (d.length === 10) d = "91" + d;
        if (d.length === 11 && d.startsWith("0")) d = "91" + d.slice(1);
        sendAction = {
          type: "whatsapp",
          label: "Send on WhatsApp",
          icon: I.chat,
          href: `https://wa.me/${d}?text=${encodeURIComponent(formattedMsg)}`
        };
      }
    }

    const tier = p ? getTier(p) : null;

    overlay.innerHTML = `
      <div class="queue-modal-card">
        <div class="queue-header">
          <div>
            <h3 style="margin:0;font-size:18px;color:#F8FAFC;display:flex;align-items:center;gap:8px">
              <span>🚀</span>
              <span>Send All Passes Queue</span>
            </h3>
            <p style="margin:2px 0 0;font-size:12px;color:#94A3B8">Step through attendees and dispatch verified tickets directly</p>
          </div>
          <button class="icon-btn" type="button" id="closeQueueModal" style="width:32px;height:32px">${I.x}</button>
        </div>

        <div class="queue-body">
          <!-- Overall Progress -->
          <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:13px;font-weight:700;color:#F8FAFC">Dispatch Progress: <strong style="color:#38BDF8">${sentCountAll} of ${totalAll} sent</strong></span>
              <span style="font-size:12px;color:#94A3B8">${pct}%</span>
            </div>
            <div class="queue-progress-bar-wrap">
              <div class="queue-progress-fill" style="width:${pct}%"></div>
            </div>
          </div>

          <!-- Queue Filter Tabs -->
          <div style="display:flex;gap:6px;align-items:center;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:10px">
            <span style="font-size:11px;color:#64748B;font-weight:700">Filter:</span>
            <button class="pill-btn ${queueFilter === "all" ? "active" : ""}" type="button" data-qfilter="all">All (${state.passes.length})</button>
            <button class="pill-btn ${queueFilter === "unsent" ? "active" : ""}" type="button" data-qfilter="unsent">Not Sent (${totalAll - sentCountAll})</button>
            <button class="pill-btn ${queueFilter === "sent" ? "active" : ""}" type="button" data-qfilter="sent">Sent (${sentCountAll})</button>
          </div>

          ${p ? `
            <!-- Current Recipient Card -->
            <div class="current-recipient-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
                <span style="font-size:11px;color:#94A3B8;font-weight:700">Recipient ${curIdx + 1} of ${list.length}</span>
                ${isAlreadySent 
                  ? `<span class="sent-status-badge sent-status-sent">✓ Sent at ${esc(sentTimeStr)}</span>`
                  : `<span class="sent-status-badge sent-status-unsent">⏳ Not sent</span>`}
              </div>
              <h2 style="font-size:24px;color:#F8FAFC;margin:4px 0">${esc(p.name)}</h2>
              <div style="display:flex;gap:8px;justify-content:center;align-items:center;margin:6px 0 14px">
                <span class="mini-tier ${tier.cssClass}" style="margin:0">${tier.icon} ${tier.shortLabel}</span>
                <span style="font-size:13px;color:#94A3B8;font-family:monospace">${esc(p.contact || "No contact info")}</span>
              </div>

              <!-- Primary Action Button -->
              <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:12px">
                ${sendAction ? `
                  <a class="btn-primary compact" id="dispatchBtn" href="${esc(sendAction.href)}" target="_blank" rel="noopener" style="margin:0">
                    <span class="tix">${sendAction.icon}</span>
                    <span class="label">${isAlreadySent ? `Send Again on ${sendAction.label.split(" ")[2] || sendAction.label}` : sendAction.label}</span>
                    <span class="arrow">${I.arrow}</span>
                  </a>
                ` : `
                  <button class="btn small" type="button" disabled style="opacity:0.6">No phone or email to send</button>
                `}
                <button class="btn small" type="button" id="copyCurrentLink">${I.copy}Copy Link</button>
              </div>

              <!-- Stepper Navigation -->
              <div style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08)">
                <button class="btn small" type="button" id="prevRecip" ${curIdx === 0 ? "disabled" : ""}>${I.back}Previous</button>
                <div style="display:flex;gap:6px">
                  <button class="btn small" type="button" id="skipRecip">Skip</button>
                  <button class="btn small primary" type="button" id="nextRecip" style="background:#0284C7;color:#fff">${curIdx === list.length - 1 ? "Finish" : "Next Attendee ➔"}</button>
                </div>
              </div>
            </div>

            <!-- Message Template Editor & Live Preview -->
            <details class="template-editor-box">
              <summary style="cursor:pointer;font-size:12px;color:#38BDF8;font-weight:700;display:flex;align-items:center;gap:6px">
                <span>✏️</span>
                <span>Customize Message Template & Variables</span>
              </summary>
              <div style="margin-top:10px">
                <textarea class="textarea" id="tplEditor" style="min-height:90px;font-size:12px;font-family:monospace">${esc(tpl)}</textarea>
                <div class="template-var-chips">
                  <span style="font-size:11px;color:#64748B;align-self:center">Insert:</span>
                  <span class="var-chip" data-var="{name}">{name}</span>
                  <span class="var-chip" data-var="{event}">{event}</span>
                  <span class="var-chip" data-var="{tier}">{tier}</span>
                  <span class="var-chip" data-var="{link}">{link}</span>
                </div>
                <div style="display:flex;gap:8px;margin-top:8px">
                  <button class="btn small" type="button" id="saveTplBtn">Save Template</button>
                  <button class="btn small" type="button" id="resetTplBtn">Reset</button>
                </div>
              </div>
            </details>
          ` : `
            <div style="text-align:center;padding:32px 16px;background:rgba(255,255,255,0.02);border-radius:14px">
              <div style="font-size:36px;margin-bottom:8px">🎉</div>
              <h4 style="color:#F8FAFC;margin:0 0 6px">No attendees in this filter</h4>
              <p style="font-size:13px;color:#94A3B8;margin:0 0 14px">All passes in this filter have been handled.</p>
              <button class="btn small" type="button" id="viewAllInQueue">Show All Passes</button>
            </div>
          `}

          <!-- Secondary Actions -->
          <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;padding-top:8px;border-top:1px solid rgba(255,255,255,0.08)">
            <button class="btn small" type="button" id="qCopyAllLinks">${I.copy}Copy All Links</button>
            <button class="btn small" type="button" id="qExportCsv">${I.download}Export CSV (with message text)</button>
          </div>
        </div>
      </div>
    `;

    // Event Bindings
    overlay.querySelector("#closeQueueModal").onclick = () => {
      overlay.remove();
      renderPassTools(state);
      renderList(state);
    };

    overlay.querySelectorAll("button[data-qfilter]").forEach(b => {
      b.onclick = () => {
        queueFilter = b.dataset.qfilter;
        curIdx = 0;
        renderQueueModal();
      };
    });

    overlay.querySelector("#viewAllInQueue")?.addEventListener("click", () => {
      queueFilter = "all";
      curIdx = 0;
      renderQueueModal();
    });

    if (p) {
      overlay.querySelector("#dispatchBtn")?.addEventListener("click", () => {
        markPassSent(p.id);
        toast(`Pass marked sent to ${p.name}`);
        setTimeout(() => {
          if (curIdx < list.length - 1) {
            curIdx++;
            renderQueueModal();
          } else {
            renderQueueModal();
          }
        }, 300);
      });

      overlay.querySelector("#copyCurrentLink")?.addEventListener("click", async () => {
        (await copyText(passUrl(p.token))) ? toast(`Copied link for ${p.name}`) : toast("Couldn't copy", "x");
      });

      overlay.querySelector("#prevRecip")?.addEventListener("click", () => {
        if (curIdx > 0) { curIdx--; renderQueueModal(); }
      });

      overlay.querySelector("#skipRecip")?.addEventListener("click", () => {
        if (curIdx < list.length - 1) { curIdx++; renderQueueModal(); }
        else toast("Reached the end of queue");
      });

      overlay.querySelector("#nextRecip")?.addEventListener("click", () => {
        if (curIdx < list.length - 1) { curIdx++; renderQueueModal(); }
        else {
          toast("Finished going through queue!");
          overlay.remove();
          renderPassTools(state);
          renderList(state);
        }
      });

      const tplEditor = overlay.querySelector("#tplEditor");
      overlay.querySelectorAll(".var-chip").forEach(c => {
        c.onclick = () => {
          if (tplEditor) {
            tplEditor.value += c.dataset.var;
            tpl = tplEditor.value;
          }
        };
      });

      overlay.querySelector("#saveTplBtn")?.addEventListener("click", () => {
        if (tplEditor) {
          tpl = tplEditor.value;
          saveTemplate(tpl);
          toast("Message template saved!");
          renderQueueModal();
        }
      });

      overlay.querySelector("#resetTplBtn")?.addEventListener("click", () => {
        tpl = DEFAULT_MSG_TEMPLATE;
        saveTemplate(tpl);
        toast("Reset to default template");
        renderQueueModal();
      });
    }

    overlay.querySelector("#qCopyAllLinks")?.addEventListener("click", async () => {
      const text = state.passes.map((p) => `${p.name}: ${passUrl(p.token)}`).join("\n");
      (await copyText(text)) ? toast(`${plural(state.passes.length, "link")} copied`) : toast("Couldn't copy", "x");
    });

    overlay.querySelector("#qExportCsv")?.addEventListener("click", () => {
      const currentTpl = getSavedTemplate();
      const rows = [["name", "contact", "tier", "pass_link", "sent_status", "message_text"]].concat(state.passes.map((p) => {
        const s = getSentStatus(p.id);
        const tr = getTier(p);
        const msg = formatTpl(currentTpl, state, p);
        return [p.name, p.contact, tr.shortLabel, passUrl(p.token), s ? s.toISOString() : "Not sent", msg];
      }));
      const slug = state.ev.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";
      download(`${slug}-passes-messages.csv`, toCsv(rows));
    });
  }

  document.body.appendChild(overlay);
  renderQueueModal();
}

function msgFor(state, p) {
  const ev = state.ev;
  const first = p.name.split(" ")[0];
  return `🎟️ Official Entry Pass for ${ev.name}

Hi ${first}! Your digital entry pass is confirmed and ready.

📅 Date & Time: ${eventSchedule(ev)}
📍 Venue: ${ev.venue || "Announced at Entrance"}
👤 Attendee: ${p.name}
🔒 Pass Link: ${passUrl(p.token)}

⚠️ IMPORTANT GATE INSTRUCTIONS:
1. Turn your screen brightness to maximum before scanning at the gate.
2. This QR is cryptographically locked and works ONCE. Do not share or forward this pass.
3. A downloaded copy or screenshot also works even without cellular network.

See you at the event!
Powered by EntryGo · https://entrygo.live`;
}
function sendHref(state, p) {
  const c = p.contact || "";
  if (isEmail(c)) return { href: `mailto:${encodeURIComponent(c)}?subject=${encodeURIComponent(`Your pass for ${state.ev.name}`)}&body=${encodeURIComponent(msgFor(state, p))}`, icon: I.mail, label: "Email" };
  if (isPhone(c)) {
    let d = c.replace(/\D/g, "");
    if (d.length === 10) d = "91" + d;          // assume India for bare 10-digit numbers
    if (d.length === 11 && d.startsWith("0")) d = "91" + d.slice(1);
    return { href: `https://wa.me/${d}?text=${encodeURIComponent(msgFor(state, p))}`, icon: I.chat, label: "WhatsApp" };
  }
  return null;
}

function renderPassTools(state) {
  const el=view.querySelector("#passTools");
  updateOrbitMetrics(state);
  if(!el)return;
  const total=state.passes.length,checked=state.first.size;
  const opts=(items,value)=>items.map(([v,l])=>`<option value="${esc(v)}" ${String(value)===String(v)?"selected":""}>${esc(l)}</option>`).join("");
  el.innerHTML=`<div class="pm-command"><div class="pm-action-scope"><label for="pmScope">Action scope</label><select id="pmScope" class="pm-select">${opts([["filtered","Filtered results"],["selected","Selected passes"],["all","All event passes"]],state.scope)}</select><span id="pmActionCount" class="pm-count"></span></div><div class="pm-command-buttons"><button class="orbit-btn" type="button" id="cpAll">${I.copy} Copy links</button><button class="orbit-btn" type="button" id="csv">${I.download} Export CSV</button><button class="orbit-btn" type="button" id="printBadgesBtn">${I.ticket} Print badges</button><button class="orbit-btn orbit-primary" type="button" id="sendAllBtn" title="Open the dispatch queue for all event passes" ${total?"":"disabled"}>${I.chat} Dispatch all</button></div></div>
  <div class="pm-filterbar"><div class="pm-tabs" id="statusPills" role="group" aria-label="Admission filter">${[["all","All",total],["in","Checked in",checked],["out","Pending",Math.max(0,total-checked)]].map(([v,l,n])=>`<button type="button" data-status="${v}" class="pm-tab ${state.filterStatus===v?"active":""}" aria-pressed="${state.filterStatus===v}">${l} <span class="pill-badge">${n}</span></button>`).join("")}</div><span class="pm-selection" id="pmSelection"></span><button class="pm-text-btn" id="pmClearSelection" type="button">Clear selection</button></div>
  <div class="pm-filters"><label class="pm-search"><span>${I.search}</span><input id="filter" type="search" placeholder="Search name, contact or tier" aria-label="Search attendees" value="${esc(state.filter)}" autocomplete="off"></label><label><span class="pm-label">Pass type</span><select id="pmTier" class="pm-select">${opts([["all","All tiers"],["vip","VIP"],["standard","Standard"],["volunteer","Volunteer"],["backstage","Backstage"]],state.filterTier)}</select></label><label><span class="pm-label">Dispatch</span><select id="pmDispatch" class="pm-select">${opts([["all","Any status"],["sent","Marked sent"],["unsent","Not marked"]],state.filterDispatch)}</select></label><label><span class="pm-label">Sort by</span><select id="pmSort" class="pm-select">${opts([["recent","Newest first"],["old","Oldest first"],["name","Name A–Z"],["nameDesc","Name Z–A"]],state.sort)}</select></label><button class="pm-text-btn" type="button" id="pmReset">Reset filters</button></div>`;
  const bind=(id,fn,event="click")=>el.querySelector("#"+id).addEventListener(event,fn);
  const resetPage=()=>{state.page=1;renderList(state);};
  bind("pmScope",e=>{state.scope=e.target.value;pmSync(state);},"change");
  bind("cpAll",async()=>{const list=pmActionList(state).filter(p=>p.token);if(!list.length)return toast("No valid links in this selection.","x");(await copyText(list.map(p=>p.name+": "+passUrl(p.token)).join("\n")))?toast(plural(list.length,"link")+" copied"):toast("Couldn't copy links.","x");});
  bind("csv",()=>{const list=pmActionList(state);if(!list.length)return;const safe=v=>/^[=+@\-\t\r]/.test(String(v??""))?"'"+v:String(v??"");const rows=[["name","contact","tier","pass_link","checked_in_at","gate"],...list.map(p=>{const scan=state.first.get(p.id);return [safe(p.name),safe(p.contact),safe(p.tier),p.token?passUrl(p.token):"",scan?.scanned_at||"",safe(scan?.gate)];})];const slug=state.ev.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"event";download(slug+"-passes.csv",toCsv(rows));});
  bind("printBadgesBtn",()=>printBadges(state,pmActionList(state)));
  bind("sendAllBtn",()=>openSendQueue(state)); // Existing queue deliberately covers the whole event.
  bind("filter",e=>{state.filter=e.target.value;resetPage();},"input");
  bind("statusPills",e=>{const b=e.target.closest("[data-status]");if(!b)return;state.filterStatus=b.dataset.status;el.querySelectorAll("[data-status]").forEach(x=>{const active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-pressed",String(active));});resetPage();});
  bind("pmTier",e=>{state.filterTier=e.target.value;resetPage();},"change");
  bind("pmDispatch",e=>{state.filterDispatch=e.target.value;resetPage();},"change");
  bind("pmSort",e=>{state.sort=e.target.value;resetPage();},"change");
  bind("pmReset",()=>{Object.assign(state,{filter:"",filterStatus:"all",filterTier:"all",filterDispatch:"all",sort:"recent",page:1});renderPassTools(state);renderList(state);});
  bind("pmClearSelection",()=>{state.selected.clear();renderList(state);});
  pmSync(state);
}

function rowHtml(state,p){
  const scan=state.first.get(p.id),tier=getTier(p),send=p.token?sendHref(state,p):null,sent=getSentStatus(p.id);
  const cur=p.tier||({vip:"VIP",volunteer:"Volunteer",backstage:"Backstage"}[tier.id]||"Standard");
  const initials=(p.name||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
  return `<li data-id="${esc(p.id)}" class="${state.selected.has(p.id)?"pm-row-selected":""}"><label class="pm-check"><input type="checkbox" data-pm-select="${esc(p.id)}" ${state.selected.has(p.id)?"checked":""} aria-label="Select ${esc(p.name)}"></label><div class="pm-person"><span class="pm-avatar" aria-hidden="true">${esc(initials||"?")}</span><div><strong>${esc(p.name)}</strong><small>${esc(maskContact(p.contact))}</small></div></div><div class="pm-tier-cell"><span class="pm-mobile-label">Pass type</span><select class="pm-tier pm-tier-${esc(tier.id)}" data-change-tier="${esc(p.id)}" aria-label="Change tier for ${esc(p.name)}">${([...new Set([cur,"Standard","VIP","Volunteer","Backstage"])]).map(v=>`<option value="${esc(v)}" ${v===cur?"selected":""}>${esc(v)}</option>`).join("")}</select></div><div class="pm-admission"><span class="pm-mobile-label">Admission</span><span class="pm-state ${scan?"pm-in":"pm-out"}"><i></i>${scan?"Checked in":"Pending"}</span>${scan?`<small>${esc(fmtTime(scan.scanned_at))} · ${esc(scan.gate||"Gate 1")}</small>`:""}</div><div class="pm-dispatch"><span class="pm-mobile-label">Dispatch</span><span class="pm-dispatch-state ${sent?"marked":""}">${sent?"Marked sent":"Not marked"}</span>${sent?`<small>${esc(fmtTime(sent))}</small>`:""}</div><div class="pm-row-actions">${send&&send.label==="Email"?`<button class="pm-icon-btn" type="button" data-preview-mail="${esc(p.id)}" title="Preview email" aria-label="Preview email">${send.icon}</button>`:send?`<a class="pm-icon-btn" href="${esc(send.href)}" target="_blank" rel="noopener noreferrer" data-mark-sent="${esc(p.id)}" title="${esc(send.label)}" aria-label="${esc(send.label)}">${send.icon}</a>`:""}${p.token?`<button class="pm-icon-btn" type="button" data-copy="${esc(p.token)}" title="Copy pass link" aria-label="Copy pass link">${I.copy}</button><a class="pm-icon-btn" href="${esc(passUrl(p.token))}" target="_blank" rel="noopener noreferrer" title="Open digital pass" aria-label="Open digital pass">${I.open}</a>`:"<span class='pm-muted'>No QR</span>"}</div></li>`;
}

function filteredPasses(state){
  const q=String(state.filter||"").toLowerCase().trim(),status=state.filterStatus||"all",tier=state.filterTier||"all",dispatch=state.filterDispatch||"all";
  return state.passes.filter(p=>{
    const checked=state.first.has(p.id),t=getTier(p);
    if(["in","checked"].includes(status)&&!checked)return false;
    if(["out","pending"].includes(status)&&checked)return false;
    if(tier!=="all"&&t.id!==tier)return false;
    if(dispatch!=="all"&&(!!getSentStatus(p.id)!==(dispatch==="sent")))return false;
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
  const title = String(ev.name || "Event");
  const date = ev.starts_at && Number.isFinite(new Date(ev.starts_at).getTime()) ? eventSchedule(ev) : "Date to be announced";
  const pageCount = Math.ceil(list.length / 4);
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
    const qr = token ? qrSvg(passUrl(token), {fg:"#101418",margin:4,label:"Entry QR for " + name}) : "";
    const nameSize = name.length > 72 ? "longest" : name.length > 36 ? "long" : "";
    const [tierColor,tierTint,tierMark] = palettes[tier.id] || palettes.custom;
    const eventSize = title.length > 75 ? "longest" : title.length > 42 ? "long" : "";
    return `<article class="print-badge" style="--event-accent:${accent};--tier-color:${tierColor};--tier-tint:${tierTint}">
      <header class="badge-mast">
        <div class="mast-art" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="badge-top"><span class="print-brand"><span class="print-brand-mark" aria-hidden="true"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAAASFBMVEV6798g+skO1NRGjuwKkNo3XN2DPPVELMcSHFADCRcBFSABChcDBhcCBREBBhUABhMCBBUBBBMAAxMBBQ4BBA4BAwwAAgwAAQdTt0NvAAAO7klEQVR42q1bh2LbuBJkJEoCO0i0///Ttw2NRcX34NiJcrFmMDtbAPoaO12tZVqWGVc3d1034OffVrdbYzfm1UzXBCI+Exiu8XtZnxiMiUCm0NgJP87xl3nB7V9B9/yrXt+oUEoABMzV/pHAgltnAl215z3wexolehUBJDAZay4iAAKcav8OeVmGEwrdUFLA1UUCp+jiv+7ceZfwZuiVUn1vSaJrGdL+u7ExEANzQGcHdu89t9/80qvbP1y3tl8OInSVCh3Dd11jIrzZG3CeT313uX/V/surHSYy6BsrSAiMuUiAE/XfhD5uPq1bH/aOLDQYowRYB8xJAermpTum34X1h6HafFwq/vO8/31RokJ0VGAh+33vvf3mkwhqPuRkt4/CWQhO9f8q8kcR9l4sitElATDA8G34rzafneBLBhF9ztVwTwAy8CwAv28+ieD7MwopDZqTIvCNAMPHzaeEPCUwlmloyyqwYArsGPwHeApDwSARmHcKVATeb3/4TvuCwdYfWwKCz0LAGFvW4wODOud/2Xz0Qeh3CoyRwNxYDAE2BBEBLXCpAPy5/RkeVu5MqSV3MxHQQMBgO45NEfvQFTw0m/aG62cCioPQpQjM8zgjgxkI4DJIg6Kw7BWoel1cvxK41QrM3UgM9DjNDeMjAXLBsqfA8NMgm/8bg1tfdSNEhy8z4NFAIhoUo1hNADprDf87gSoNedJmAhOHgIMQJ5EafzEH+B8Z3NSuDqD8RAB+NZiDJhKQUaDov244Qf+JAMD7Eh93LwRAAkxDwxIkC+RJaLGw+fbWtn9n0KrFDuVEQNoLA1IgReDgADcBOq+/EoDZcC47wUwEcBKKEszRAxgBExlgEHyf4Nu/BQG0t8NxHmD/zaj0BHN/QcCYeB5bBmML+HMCt4/w03EeGhI4+B3WjB6wpQfoOALWa+v1K4NWDfPhkDSn3c/MYCECRRZGDyz9N/i3N6Gfzg6sXAFEg4UlGHMptkUzar8icLvSfhnOTonzkOA5ACtmXeNI/sICyxBU2/5Vgpsalosz6jwXAqyET5XQxWIcBTgY4HsJIOuH80NylzZPDljXOH3EEFgjI8mpAN8RaDnt8uR0sn8OPn4kAoZKoYlnRCDQfk3gdsz6E2zGH0SAwoGigOGRxFxa8AsGN7X44e0dyRxLQKoBQsAUZZDrUP8LgRuH3krBP4fvSgsuJTx7wMg4Qv0YylD7AwO6DPDT9d1QbELSf+jap2TQGEnCfC0z7DDfJiKEPkzvL+mkCo5jVGBap0MIrMmtsD8BuyKgBn8OSxdMBE4TGC6JAm2/SEMZB2gawghADb8O+I6V8uGAS1/khgXeDHDxYxiTB9ZlrT1gZBqLdfBbAm0fcPdLQl6qxWgDbR0ZDHQM0ciACKwVgTQO4yTQfwMPobdxryV2uuJCBrD3keihDtEDEAOisBaV0EzlQN5/of1QwMfihr9MKqiyfQmNECAOS4kvaZgV+IJAq0Kwsk0Bl9JqOJ3RUsucwIXCyKdBjsFa14E8i30mAKEPBGci6fReVE9RUeyw0w6fKbANae0JSNw+EIDd+2XBb5CTHHywg7mQxPkK1zrGg40oID6AXpiTwDYxC/OR4JpA+1ABZnU+yaXqNUVB6A2LNc31PV2SYMkWEAVSDN4RaB+APyV0qd9LJrFU8NZuK4iQKYyRQBGAOA98DkHbvh4PqPomds94kGEGVMTgy5Y1mOwKDNYx9ciKwHpCYL1WADb/aB9ggMkVM3S8baEiOseDPz4AobfckAAmox7HisC8JwBpCP6NSTD3R3jcPSwm4BxOcSakBWV/cumVF3woNyvkog+9uqtRMwWE35YdgTgQiweAwL+i293aF8AnAtaxBsbhkwFecN4yXXrVg8k3jMW6DuPm+/aOS/W6MGGRiI3Nbt4TwF5fwCcFqHSGJq3X1od7enUPHQRzs9s8h1W199udl9pyOUb0SIDG8qnIQyLwj361L0Xwgg8EUH9YZulcJnD3vW1KApDpG0Tf48n+ntZL90RARxescR4wxUy+CIEbw1f4EgImgAqQ5AjZ+/JVp2fED22BThroqMHCQUAKjZOZGPOWj6YUgn83hC/1LwggX4dQcxcCQdJX0838ihqxVzv8+8NjM9AShG2lwwmFQArotNFIxgqoI342IRNoAO5FkJa+Ns1jSgTGsb3vVxdtqPW2sQtt4/LJBDIXGNgBw0/4jxqfCDCDJRJA2Lu6v1TziK8Cjn/j1h/w733uiBAjTgQiQJlt08kM9X+d4AOBRQhICCDoAYPfNJCUnl/dPd5Ed5u6IkD3k6kcNVRZqIHCu9JzXAhBe4qPBLjSmmk2DaL2CE4E+IEhmnBDpYdTAnpM5XDBQrkRAReLC4VhWaESqjN4UWCSESonHhGYUiUI1wREAY0KcDFaG05sGykQgZbhTwjMU2wFRSFSPaCmUvQKeA/9NgQj4bMPhYDLTdz1t8fp/pmAdDsTcilWgH1/xBeTpXsw/c4Do17BhpSJjQhAItCAHvr2fP9EYMOiSVmDfWcYsNeIDgEglfcT5eAwvlOA0mBdWAGbGPA4lwi0FwTYr7MHBvNgvUoE6IvfxmsFognBBNvMiRhDIARcJnByQFVeCDhMltj9SALYfIcpoF5KowfGEw88kwl1TMOlJCA6+P4CngisG9cNl0wIQzrWQPiDDqqRSogE4F0q+GcmwMWYOkJFgGTwwxU+hmCdeOwuCXSOROh9JKBXDa2QdCzggUAKASWieMB5j8g+hWG4gBcPUB5wL+j7ru9fAOmlG77gtwfMA5mAUHhWBDACepmlEtLynmlgVRrfEtjYhOOUS3Fzx1qguCT0PdT6TXMIZD2fFYFUh6aSQNLAz+8JbFivV+4F3JBw9UFFQ0B6az3qSwI8k3An2CQEngngn94SABOunIUm9T6EvYP+D6yCvYKzAxyKKgWeFYFZV5NxwxYgEhSJNwRuyo8bpUHshtCNoARDl45VmChNcCSZrwjQNKD1koZSMQBv3/kPCowbm2Cb0kimMA+KtoRDKUQhqAP+s9vQf4i/8jyCHpDgE7yjEIxvCawsQZGGYMSpl2BQGo7wL84IvALkp6YqlOfyJmYg2wA/3xJYJQ1yN7z3HbgSge9CYLLerv5IQAGBFR24xpVCEBORPPBegW2lkSCXYrXhtTuUZM1/0+O/OCPwmjQqUMKvUYGSge/aNwS0KAAI8Sy2oum832b+m43fnQm8MoFXZ0eoUDrjpxBwBqZ1qcCdCdAObf4JPHqhR1SGjjtADoA8TdW4BH/0iL3t8BMB94kAnSyQgLjAyxfC33YXA1CKbEngBenq12qlw6lPFuTPCw/cEwERoIDb3UtIhFTCf6kxwPaRVt7+WhDIVejShPF8SSFgCfidNrwIifsmLeArvMsa+gQ/hU0DZKm+wNsyBFIKPhHQCIomg4nM45bwfYkV/2aJzpY8gNprBo0WKK6KrY2FKHngLQGPwwxA+eDxQmCEFBg1w/P+WB7QevSIrroA38LAMoRWBpisid0wFWQkcJhI7oUCWtswxgBTdLXmCkc0mMwWFP5HGBDhOwTdbgcH0tnQ5YmgIPC4IACzVoYnCsqGjec8IqHJbXhM2zaZ/3Rp/hIfc6ip8IFBJFBSSAf8rdNbX8Izhx5yN42bGr+MoMyYaWXwqdo+MGjYAsFnDSKBx5GAH9UBHpxOauvxuHRaufpWDgATigUThaxAZpAInMHHZFN2G8c3JPYEDJePygOuCkGkUNzyXK4nl7tNv6Gwt6AtCcg4IKW4JtB+JpAantJvZKgTsCIQw78LAXP4rMCzWCRDv4MvGJQ5gGdMIBDgI2aBOxJ4fCTwrBeE4sKQWBK5AKcrZdfEibSshL8ReB4XZAXeDx+ikATg22w8YzUhYBYGB9VVln5cMfiaAIUC76gvCUQFfBOkDGQJwusXAs/LBTLoWoJkgdy2XRMo8mn7YIKgriT4Cf/AQQTATl4woBCADb0PcSgJ0/+NAIZCaX1gMJUKUBYUIXDXEvwBn2ToqECRB6AS2pwCRCD4QgM+Hl654G8EiMOWBCgHOEchgCDwo47kAuvOGfyZAA7FmiaT+rkapyFiE4liNA/q9Q2B5/eLjiVch2oP0O6dBCGl4hSc+r8qAG6Ec50UwlKDJj1rShZAAuAarwsV/nsIevag3T3cdI0I4MuFYy1edMFoXRF4/NmEHYxtmg9DCdpxFrABi4bs0IUwWGp55va4/1cCMJpTP6zwyYGwcwmBo2SM1YAIEAOQASnc/4MLKQU5CSt8w4+fGsdVQGSg6UzwNTEYRhgEYyF4/Ezg1W+pDO4fblMUkgKOKhKFgJ47A4WZf/ylpPAjAZiQ4v9JUQngpAxal0zoiqsaPuiRBvzNw7DBSetnBih+vh5eqwSke2ErCjgpx5KHfF/KLpjn1Ms2ovD4oRuXzVhXJYAf0rAHsAqSB5ykI37K0/8N77Ty/xYG58HH/fklA1VOyOzA/IAwsrAupWHggwGnYpJgo1tdPUpX12iG51fzkNa7cXAtrxWMTU8pmmL7Pt0ZxnuOja0ogz2+l/fqM4HdcK53KWhIBzmPNLkMUD7GOzN6kCoU6Mip8aeA8MNb9Z6A0v4Mfop7Z3i2YSpEhQ+8HFVsigMc9ykWKAU9iwAzXBKAU2J1ItBFE6wngVKBwPunP8ilnXPxKmzjqw1Neck3rb44otfwLuj6WJpOIodrpEQg//RFUQ/Tk7wtXitwQGa6ioETRsAriGdNQHV4G6TrM3F1EuQHUzsPuJoD1UMuyU4eqkMXYTes4gpw9GqZwvOVxaeWt67CobgMnCp0k9CNi4XIFUbwwadbKxfvJGHfaAj62Zh4EwcqQCTSAB68Lm6i0kk4zaCOiy92IWMQmxg04bhiTxA75AtBSz+dkm4pPT695B9m6UMATTzXL171+J+jDvD8M1BIwZgzAsghPkRJ+SA/nCTFFM+QcpSUb4h/ReeO1dqD6cT3uPlyXRDgtIhPE339Vvksf7IOqDn4LPpuXRIIEgJfPdIT/IReirYn4HPfkdbrrDE/EMgHBX6YFJOzvFwPRwbIIRZ6lwuOO93/GwI+yyCPNvNtUpY/HBnY+Ogl2v4dvDH/A9n02gEjLNNzAAAAAElFTkSuQmCC" alt=""></span>EntryGo<span>.</span></span><span class="serial">NO. ${String(index+1).padStart(4,"0")}</span></div>
        <div class="badge-event"><p class="eyebrow">EVENT / ADMISSION PASS</p><h2 class="${eventSize}">${esc(title)}</h2><p class="event-host">${esc(ev.club || "Official event admission")}</p></div>
      </header>
      <div class="badge-body">
        <div class="tier-line"><span class="tier-label"><span aria-hidden="true">◆</span> ${esc(tier.label || tier.shortLabel || "STANDARD PASS")}</span><span class="tier-mark" aria-hidden="true">${tierMark}</span></div>
        <div class="badge-holder"><p class="eyebrow">ATTENDEE NAME</p><h3 class="${nameSize}">${esc(name)}</h3></div>
        <dl class="badge-details"><div><dt>DATE &amp; TIME</dt><dd>${esc(date)}</dd></div><div><dt>VENUE</dt><dd>${esc(ev.venue || "Ask your organiser")}</dd></div></dl>
      </div>
      <section class="badge-stub" aria-label="Admission QR">
        <div class="stub-perf" aria-hidden="true"></div>
        <div class="badge-scan"><div class="badge-qr">${qr || '<span class="no-qr">QR unavailable</span>'}</div><div class="scan-copy"><p class="eyebrow">01 / ACCESS CONTROL</p><strong>${!token?"QR unavailable":used?"Already checked in":"Scan to enter."}</strong><span>${!token?"Contact the organiser for a valid pass.":used?"Admission recorded at print time.":"Present this QR at the entrance."}</span><span class="ref-label">PASS REF</span><span class="ref-value">${esc(ref)}</span></div></div>
        <footer class="badge-bottom"><span class="badge-security">SINGLE ENTRY</span><span class="badge-tagline">${esc(tagline || "Great events. Seamless entry.")}</span></footer>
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
body.ink-save .badge-mast{background:white;color:#101925;border-bottom:.3mm solid #8999a3}.ink-save .mast-art{display:none}.ink-save .badge-mast .eyebrow,.ink-save .print-brand span{color:var(--tier-color)}.ink-save .serial,.ink-save .event-host{color:#475569}.ink-save .badge-stub,.ink-save .tier-label{background:white}.ink-save .tier-label{color:var(--tier-color)}
@page{size:A4 portrait;margin:10mm}
@media print{
 :root,body{background:#fff!important;margin:0!important;padding:0!important}
 .toolbar{display:none!important}.preview{padding:0!important;overflow:visible!important}
 .badge-sheet{margin:0!important;width:190mm;height:276mm;outline:0;box-shadow:none;break-inside:avoid;page-break-inside:avoid;break-after:page;page-break-after:always}
 .badge-sheet:last-child{break-after:auto;page-break-after:auto}
 .print-badge{print-color-adjust:exact;-webkit-print-color-adjust:exact}
}
@media(max-width:760px){.toolbar{padding:12px}.preview{padding:10px}}
</style></head>
<body><header class="toolbar"><div><strong>Print badges · ${esc(title)}</strong><p>${list.length} passes · ${pageCount} A4 sheet${pageCount===1?"":"s"} · 4 passes per sheet (2 × 2) · Scale 100% · Headers/footers off · Background graphics on for colour mode</p></div><div class="toolbar-actions"><button id="inkToggle" type="button" aria-pressed="false" onclick="const on=document.body.classList.toggle(\'ink-save\');this.setAttribute(\'aria-pressed\',String(on));this.textContent=on?\'Colour mode\':\'Ink saver\'">Ink saver</button><button type="button" onclick="window.close()">Close</button><button class="print-action" type="button" onclick="window.print()">Print / Save as PDF</button></div></header><main class="preview">${sheets.join("")}</main></body></html>`);
    win.document.close();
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
    const markSentBtn = e.target.closest("[data-mark-sent]");
    if (markSentBtn) {
      const pId = markSentBtn.dataset.markSent;
      markPassSent(pId);
      const li = ul.querySelector(`li[data-id="${pId}"]`);
      const p = state.passes.find(x => x.id === pId);
      if (li && p) li.outerHTML = rowHtml(state, p);
      renderList(state);
    }
    const mailBtn = e.target.closest("[data-preview-mail]");
    if (mailBtn) {
      const p = state.passes.find(x => x.id === mailBtn.dataset.previewMail);
      if (p) openMailPreview(state, p);
      return;
    }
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
  let polling=false, revision=0;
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
      const scans=await fetchAll("gp_scans","id,pass_id,is_first,gate,scanned_at",id);
      if(!current()||before!==revision)return;
      const known=new Set(state.scans.map(x=>x.id));
      if(scans.length===state.scans.length && scans.every(x=>known.has(x.id)))return;
      state.scans=scans;state.first=new Map();state.bounced=0;
      for(const s of scans)s.is_first?state.first.set(s.pass_id,s):state.bounced++;
      refresh();
    } catch {} finally {polling=false;}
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
