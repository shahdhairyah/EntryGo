
import { configured, localBackend, rpc, esc, fmtWhen, fmtTime, qrSvg, artUrl, passUrl, copyText, getTier } from "./core.js";
import { countdownParts } from "./experience.js";

const view = document.getElementById("view");
const status = document.getElementById("walletStatus");
const printDialog = document.getElementById("walletPrintDialog");
const printPreview = document.getElementById("walletPrintPreview");
function closePrintPreview(restore=true) {
  if (!printDialog?.hasAttribute("open")) return;
  if (typeof printDialog.close === "function") printDialog.close();
  else printDialog.removeAttribute("open");
  if (restore) view.querySelector("#walletPrint")?.focus({preventScroll:true});
}
function syncPrintPreview() {
  const sheet = view.querySelector(".wallet-print-sheet");
  if (!sheet) { if(printPreview) printPreview.replaceChildren(); closePrintPreview(false); return false; }
  if (printPreview) printPreview.replaceChildren(sheet.cloneNode(true));
  return true;
}
function openPrintPreview() {
  if (!printDialog) { window.print(); return; }
  if (!syncPrintPreview()) return;
  if (printDialog.hasAttribute("open")) return;
  if (typeof printDialog.showModal === "function") printDialog.showModal();
  else { printDialog.setAttribute("open",""); printDialog.querySelector("#walletPrintClose")?.focus(); }
}
printDialog?.querySelector("#walletPrintClose")?.addEventListener("click",()=>closePrintPreview());
printDialog?.querySelector("#walletPrintConfirm")?.addEventListener("click",()=>{
  if (!view.querySelector(".wallet-print-sheet")) { closePrintPreview(); return; }
  closePrintPreview();
  window.print();
});
printDialog?.addEventListener("cancel",e=>{e.preventDefault();closePrintPreview();});
printDialog?.addEventListener("click",e=>{if(e.target===printDialog){const rect=printDialog.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)closePrintPreview();}});
const local = !configured || localBackend.isDemoSession();
let token = "";
try { const raw = location.hash.slice(1); token = decodeURIComponent(raw.startsWith("/") ? raw.slice(1) : raw).trim(); } catch {}
const validToken = /^[A-Za-z0-9_-]{10,}$/.test(token) && token.length <= 128;
const cacheKey = "gp_pass_cached_" + token;
let loading = false, signature = "", state = null;
let refreshedAt = "";
let wakeLock = null, scanMode = false, scanEpoch = 0;
async function releaseScanMode() {
  scanMode = false; scanEpoch++;
  const lock = wakeLock; wakeLock = null;
  if (lock) try { await lock.release(); } catch {}
}
async function requestScanWakeLock() {
  if (!scanMode || document.hidden || wakeLock || !navigator.wakeLock?.request) return;
  const epoch = scanEpoch;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (!scanMode || epoch !== scanEpoch || document.hidden || wakeLock) { await lock.release(); return; }
    wakeLock = lock;
    lock.addEventListener("release", () => { if(wakeLock===lock) wakeLock=null; });
  } catch {}
}
function tickCountdown() {
  const panel = view.querySelector("#walletCountdown");
  if (!panel || !state?.pass) return;
  const parts = countdownParts(state.pass.event.starts_at);
  if (!parts) { panel.hidden = true; return; }
  panel.hidden = false;
  const label = panel.querySelector("#walletCountdownLabel");
  const digits = panel.querySelector(".experience-countdown-digits");
  const caption = parts.started ? "Scheduled start reached" : "Event starts in";
  if (label.textContent !== caption) label.textContent = caption;
  digits.hidden = parts.started;
  for (const key of ["days","hours","minutes","seconds"]) panel.querySelector("[data-countdown="+key+"]").textContent = String(parts[key]).padStart(2,"0");
}
function stopScanMode() { void releaseScanMode(); }
const icon = (name) => {
  const paths = {
    expand: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2 6m2-12v6h-6"/>',
    print: '<path d="M7 8V3h10v5M7 17H4V9h16v8h-3"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
    share: '<path d="M12 16V3m-4 4 4-4 4 4M5 11v9h14v-9"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
    pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    ticket: '<path d="M3 7h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V7Z"/><path d="M15 7v3m0 3v2m0 2v2"/>'
  };
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || "") + '</svg>';
};
function announce(message) { status.textContent = message; const target = view.querySelector("#walletFeedback"); if (target) target.textContent = message; }
function normalize(p) {
  if (!p || !p.event || typeof p.event.name !== "string" || typeof p.name !== "string") return null;
  const e = p.event;
  return {
    name:p.name, tier:typeof p.tier === "string" ? p.tier : "", tier_color:/^#[0-9a-f]{6}$/i.test(p.tier_color||"")?p.tier_color:"", access_notes:String(p.access_notes||"").slice(0,240), checked_in_at:p.checked_in_at || null,
    gate:p.gate || "", event:{id:e.id, name:e.name, club:e.club || "", starts_at:e.starts_at || "", ends_at:e.ends_at || "", lifecycle_mode:e.lifecycle_mode || "published", venue:e.venue || "", art:e.art,
      brand_accent:e.brand_accent || "", brand_tagline:e.brand_tagline || ""}
  };
}
function cached() {
  try {
    const raw = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (!raw) return null;
    const value = normalize(raw.pass || raw);
    if (!value) return null;
    // Strip contact details, gate codes and other fields from pre-existing caches.
    localStorage.setItem(cacheKey, JSON.stringify({pass:value, savedAt:raw.savedAt || null, local:raw.local ?? local}));
    if (raw.local !== undefined && raw.local !== local) return null;
    return value;
  } catch { return null; }
}
function safeAccent(v) { return /^#[0-9a-f]{6}$/i.test(v || "") ? v : ""; }
function missing(title, body, retry = true) {
  const key = "error:" + title + body;
  if (signature === key) return;
  signature = key; state = null;
  view.classList.remove("wallet-has-print");
  closePrintPreview(false);if(printPreview)printPreview.replaceChildren();
  stopScanMode();
  document.title = "Digital pass · EntryGo";
  view.innerHTML = `<section class="wallet-error-state"><div class="wallet-error-icon">${icon("ticket")}</div><p class="wallet-kicker">ENTRYGO / DIGITAL ACCESS</p><h1>${esc(title)}</h1><p>${esc(body)}</p><div class="wallet-error-actions">${retry ? '<button class="wallet-button wallet-primary" id="walletRetry" type="button">Try again</button>' : ""}<a class="wallet-button" href="../">Return to EntryGo ↗</a></div></section>`;
  view.querySelector("#walletRetry")?.addEventListener("click", () => load(true));
  announce(title);
}
async function load(manual = false) {
  if (loading) return;
  if (!validToken) {
    view.setAttribute("aria-busy","false");
    return missing(token ? "This link is incomplete." : "Your pass starts here.", "Open the individual pass link sent by your event organiser. This page cannot look up a pass by name.", false);
  }
  loading = true;
  if (manual) announce("Checking pass status…");
  try {
    let p = null, offline = false;
    try {
      if (!local && !navigator.onLine) throw new Error("offline");
      p = normalize(await rpc("gp_pass", {p_token:token}));
      if (!p) {
        try { localStorage.removeItem(cacheKey); } catch {}
        return missing("Pass unavailable.", "This pass could not be found or has been removed. Contact your organiser for a new link.", false);
      }
      refreshedAt = new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
      try { localStorage.setItem(cacheKey, JSON.stringify({pass:p, savedAt:Date.now(), local})); } catch {}
    } catch {
      p = state?.pass || cached();
      if (!p) return missing("Unable to open your pass.", "Connect to the internet and try again. If the problem continues, contact your event organiser.");
      offline = true;
    }
    const key = JSON.stringify([p,offline,local,Boolean(p.event.ends_at&&Date.parse(p.event.ends_at)<=Date.now())]);
    if (key !== signature) {
      const priorFocus = document.activeElement?.id;
      const wasExpanded = !!view.querySelector("#walletQrDialog[open]");
      stopScanMode();
      state = {pass:p, offline}; signature = key;
      render(p,offline);
      if (wasExpanded && !p.checked_in_at) view.querySelector("#walletExpand")?.click();
      else if (priorFocus && !printDialog?.hasAttribute("open")) view.querySelector("#" + (["walletExpand","walletCopy","walletShare","walletPrint","walletRefresh"].includes(priorFocus) ? priorFocus : "walletRefresh"))?.focus({preventScroll:true});
      announce(offline ? (p.checked_in_at ? "Last saved record: admission already confirmed. Current status could not be refreshed." : "Cached pass. Current status could not be confirmed.") : p.checked_in_at ? "Admission confirmed. This pass has already been used." : local ? "Local demo pass." : "Pass loaded. Not yet checked in.");
    }
    const sync = view.querySelector("#walletSync");
    if(sync) sync.textContent = offline ? "Connection unavailable · cached details" : local ? "Local demo · not for admission" : "Last checked " + refreshedAt;
    if(manual) announce(offline ? "Still unable to connect. Staff must verify online." : "Pass status refreshed.");
  } catch {
    missing("Unable to display this pass.", "Try refreshing or contact your organiser.");
  } finally {
    loading = false;
    view.setAttribute("aria-busy","false");
  }
}
// Dedicated paper credential. No payment details or complete pass reference are printed.
function paperTicket(p,{offline,used,closed,tier,short,qr}){
  const ev=p.event;
  const admission=used?"Already checked in":closed?"Admission unavailable":"Not yet checked in";
  const note=local?"LOCAL DEMO — NOT VALID FOR ADMISSION":used?(offline?"LAST CONFIRMED ADMISSION · ":"ADMISSION CONFIRMED · ")+fmtWhen(p.checked_in_at)+(p.gate?" · "+p.gate:""):offline?"CACHED DETAILS — VERIFY ONLINE":closed?"EVENT NOT OPEN FOR ADMISSION":"";
  const eventClass=ev.name.length>100?" pp-text-long":ev.name.length>55?" pp-text-medium":"";
  const holderClass=p.name.length>85?" pp-text-long":p.name.length>40?" pp-text-medium":"";
  return `<section class="wallet-print-sheet" aria-label="Print-ready event pass">
    <article class="pp-ticket">
      <header class="pp-brandline"><div class="pp-brand"><img src="../assets/img/logo.png" alt="" width="38" height="38"><div><strong>EntryGo<span>.</span></strong><small>EVENT ACCESS SYSTEM</small></div></div><div class="pp-serial"><span>ADMISSION CREDENTIAL</span><strong>SINGLE ENTRY / 01</strong></div></header>
      <div class="pp-hero"><div class="pp-hero-main"><p class="pp-overline">${esc(ev.club||"EVENT ADMISSION")}</p><h2 class="pp-event${eventClass}">${esc(ev.name)}</h2>${ev.brand_tagline?`<p class="pp-tagline">${esc(ev.brand_tagline)}</p>`:""}</div><div class="pp-hero-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>
      <div class="pp-divider" aria-hidden="true"><span></span><b>ACCESS PASS</b><span></span></div>
      <div class="pp-main">
        <div class="pp-details"><p class="pp-overline">ISSUED TO / PASS HOLDER</p><h3 class="pp-holder${holderClass}">${esc(p.name)}</h3>
          <div class="pp-tier" style="border-color:${esc(p.tier_color||"#9db4a7")}"><span>ACCESS CATEGORY</span><strong>${esc(tier.label)}</strong></div>
          <dl class="pp-meta">
            <div>${icon("calendar")}<dt>START DATE &amp; TIME</dt><dd>${esc(ev.starts_at?fmtWhen(ev.starts_at):"To be announced")}</dd></div>
            ${ev.ends_at?`<div>${icon("calendar")}<dt>END DATE &amp; TIME</dt><dd>${esc(fmtWhen(ev.ends_at))}</dd></div>`:""}
            <div>${icon("pin")}<dt>EVENT VENUE</dt><dd>${esc(ev.venue||"Ask your organiser")}</dd></div>
            ${used?`<div>${icon("check")}<dt>CHECK-IN RECORDED</dt><dd>${esc(fmtWhen(p.checked_in_at))}${p.gate?" · "+esc(p.gate):""}</dd></div>`:""}
          </dl>
        </div>
        <aside class="pp-stub"><p class="pp-overline">GATE / VERIFICATION</p>
          ${qr?`<div class="pp-qr">${qr}</div><strong class="pp-scan-label">${used?"PASS QR · ALREADY ADMITTED":"SCAN AT ENTRANCE"}</strong><p class="pp-stub-copy">${used?"Admission is recorded. Repeat scans will be rejected.":"Present this QR to authorised gate staff."}</p>`:`<div class="pp-no-qr">${icon(used?"check":"ticket")}<strong>${esc(admission)}</strong><p>No active QR available.</p></div>`}
          <div class="pp-reference"><span>PASS REFERENCE</span><strong>${esc(short)}</strong></div>
        </aside>
      </div>
      ${note?`<div class="pp-status ${used ? "pp-status-confirmed" : "pp-status-warning"}"><div><strong>${esc(note)}</strong></div></div>`:""}
      <footer class="pp-footer"><div><strong>ONE PASS. ONE ENTRY.</strong><p>Keep this credential private. Admission is confirmed by the gate scanner. A printed copy or screenshot is not proof of admission.</p></div><span>ENTRYGO.LIVE</span></footer>
    </article>
    <p class="pp-paper-note">DIGITAL EVENT CREDENTIAL / ENTRYGO &nbsp; • &nbsp; ${local?"DEMO COPY":"ATTENDEE COPY"}</p>
  </section>`;
}
function render(p, offline) {
  const ev = p.event, used = !!p.checked_in_at;
  const closed=["draft","archived"].includes(ev.lifecycle_mode)||Boolean(ev.ends_at&&Date.parse(ev.ends_at)<=Date.now());
  const tier = p.tier ? getTier({tier:p.tier}) : getTier(p);
  const customColor=/^#[0-9a-f]{6}$/i.test(p.tier_color||'')?p.tier_color:null;
  const accent = safeAccent(ev.brand_accent);
  const title = local ? "Demo pass" : used ? "Already checked in" : offline ? "Cached pass" : closed ? "Admission closed" : "Not yet checked in";
  const label = local ? "Local preview only" : used ? (offline ? "Last confirmed admission" : "Admission recorded") : offline ? "Status not confirmed" : closed ? "Admission unavailable" : "Ready to present";
  const short = token.length > 12 ? token.slice(0,6) + "•••" + token.slice(-4) : token.slice(0,4) + "•••" + token.slice(-3);
  const qr = closed ? "" : qrSvg(passUrl(token), {fg:"#101418",margin:4,label:"QR entry pass for " + p.name});
  document.title = "Your digital pass · EntryGo";
  view.classList.add("wallet-has-print");if(customColor)view.style.setProperty("--pass-accent",customColor);
  view.innerHTML = `
  <section class="wallet-intro${used ? " wallet-intro-admitted" : ""}"><div><p class="wallet-kicker">${used ? "ENTRYGO / ADMISSION CONFIRMED" : "YOUR EVENT / YOUR ACCESS"}</p><h1>${used ? "You’re checked in" : "Your digital pass"}<span>.</span></h1><p>${used ? "Your entry is recorded. Keep this pass as your event admission receipt." : "Keep this link private. Show your pass to the gate team."}</p></div><div class="wallet-sync" id="walletSync">Checking status…</div></section>
  ${offline || local ? `<div class="wallet-notice" role="status"><strong>${local ? "Local demo — not for real admission" : "Connection unavailable"}</strong><span>${local ? "This pass belongs to the browser's demo data." : "Showing saved details. Gate staff must confirm your current status online."}</span></div>` : ""}
  <div class="wallet-layout">
    <article class="wallet-ticket" aria-label="Digital entry pass">
      <div class="wallet-cover"><div class="wallet-cover-image" aria-hidden="true"></div><div class="wallet-cover-content"><div class="wallet-cover-top"><span>ENTRYGO / EVENT ACCESS</span><span>SINGLE ENTRY</span></div><p>${esc(ev.club || "EVENT ADMISSION")}</p><h2>${esc(ev.name)}</h2>${ev.brand_tagline ? `<small>${esc(ev.brand_tagline)}</small>` : ""}</div></div>
      <div class="wallet-ticket-body">
        <div class="wallet-status-row"><span class="wallet-tier tier-${esc(tier.id)}" style="${customColor?`border-color:${customColor};color:${customColor}`:""}">${esc(tier.label)}</span><span class="wallet-pill ${local ? "wallet-warn" : used ? "wallet-used" : offline || closed ? "wallet-warn" : "wallet-ok"}"><i></i>${esc(title)}</span></div>
        <p class="wallet-field-label">PASS HOLDER</p><h3 class="wallet-holder">${esc(p.name)}</h3>
        <dl class="wallet-meta"><div>${icon("calendar")}<dt>DATE &amp; TIME</dt><dd>${esc(ev.starts_at ? fmtWhen(ev.starts_at)+(ev.ends_at?" → "+fmtWhen(ev.ends_at):"") : "To be announced")}</dd></div><div>${icon("pin")}<dt>VENUE</dt><dd>${esc(ev.venue || "Ask your organiser")}</dd></div></dl>
        <section class="experience-countdown" id="walletCountdown" hidden><div class="experience-countdown-head"><span>EVENT COUNTDOWN</span><strong id="walletCountdownLabel">Event starts in</strong></div><div class="experience-countdown-digits" role="timer" aria-live="off">${["days","hours","minutes","seconds"].map(k=>`<div><b data-countdown="${k}">00</b><small>${k}</small></div>`).join("")}</div></section>
        <div class="wallet-perforation" aria-hidden="true"></div>
        <div class="wallet-admission">
          ${used ? `<section class="wallet-admission-receipt" aria-label="Confirmed admission receipt"><div class="wallet-receipt-head"><span class="wallet-receipt-mark">${icon("check")}</span><div class="wallet-receipt-heading"><span>ENTRYGO / GATE RECORD</span><h3>Admission confirmed</h3></div><span class="wallet-receipt-state"><i></i> VERIFIED</span></div><p class="wallet-receipt-message">You’re officially checked in. Your entry has been securely recorded by the gate team.</p><div class="wallet-receipt-details"><div><span>CHECK-IN TIME</span><strong>${esc(fmtWhen(p.checked_in_at))}</strong></div><div><span>ENTRY GATE</span><strong>${esc(p.gate || "Gate")}</strong></div></div><div class="wallet-receipt-footer"><span><i></i>${offline ? "Last saved admission record" : "Verified by EntryGo scanner"}</span><span>PASS ${esc(short)}</span></div></section>${!closed ? `<section class="wallet-qr-reference"><div class="wallet-qr-reference-head"><div><span class="wallet-field-label">YOUR DIGITAL CREDENTIAL</span><strong>Pass QR</strong></div><span class="wallet-reference-tag">ALREADY ADMITTED</span></div><div class="wallet-qr-frame">${qr}</div><button class="wallet-expand" id="walletExpand" type="button">${icon("expand")} View full-size QR</button><p class="wallet-qr-hint">Kept here for your records. This QR is already redeemed and cannot grant another entry.</p></section>` : ""}` : closed ? `<div class="wallet-used-card"><h3>Admission unavailable</h3><p>This event is not open for admission. Contact your organiser.</p></div>` : `<p class="wallet-field-label">PRESENT AT THE GATE</p><div class="wallet-qr-frame">${qr}</div><button class="wallet-expand" id="walletExpand" type="button">${icon("expand")} Smart scan mode</button><p class="wallet-qr-hint">Open the high-contrast QR screen for easier scanning.</p>`}
        </div>
        <div class="wallet-ticket-footer"><span>PASS REF · ${esc(short)}</span><span>ENTRYGO</span></div>
      </div>
    </article>
    <aside class="wallet-sidebar">
      <section class="wallet-panel ${used ? "wallet-panel-admitted" : ""}"><p class="wallet-kicker">${used ? "01 / ADMISSION RECORD" : "01 / ADMISSION"}</p><h2>${used ? "You’re all set" : esc(label)}</h2><p>${used ? "There’s nothing else you need to do at the entrance. Your admission has been recorded successfully." : "Present your QR to the gate team. Admission is confirmed by their scanner, not by this page."}</p>${used ? `<div class="wallet-completion-note"><span>${icon("check")}</span><div><strong>Entry complete</strong><small>${offline ? "Showing the last saved record." : "Your digital pass is now marked as admitted."}</small></div></div>` : `<div class="wallet-rule"></div><h3>Before you arrive</h3><ol class="wallet-steps"><li><b>01</b><span>Keep your pass link available.</span></li><li><b>02</b><span>Turn up your screen brightness.</span></li><li><b>03</b><span>Wait for staff to confirm admission.</span></li></ol>`}</section>
      <section class="wallet-panel"><p class="wallet-kicker">02 / PASS TOOLS</p><div class="wallet-tools"><button class="wallet-button" id="walletCopy" type="button">${icon("copy")} Copy private link</button><button class="wallet-button" id="walletShare" type="button">${icon("share")} Share pass link</button><button class="wallet-button" id="walletPrint" type="button">${icon("print")} <span>Print / Save as PDF<small>Premium ticket preview</small></span></button><button class="wallet-button" id="walletRefresh" type="button">${icon("refresh")} Refresh status</button></div><p class="wallet-feedback" id="walletFeedback" role="status"></p><p class="wallet-small">Share only with the intended pass holder. A production pass is accepted once.</p></section>
      <section class="wallet-panel wallet-help"><p class="wallet-kicker">03 / NEED HELP?</p><h3>Contact your organiser.</h3><p>For incorrect event details, a missing pass or admission questions, reach out to your event organiser.</p><a href="mailto:entrygo@shahdhairyah.in">Technical support ↗</a></section>
    </aside>
  </div>
  ${closed ? "" : `<dialog class="wallet-qr-dialog experience-scan-dialog" id="walletQrDialog" aria-labelledby="walletQrTitle"><form method="dialog"><button class="wallet-close" aria-label="Close pass QR" type="submit">×</button></form><p class="wallet-kicker">ENTRYGO / DIGITAL PASS</p><h2 id="walletQrTitle">${used ? "Your pass QR" : "Ready to scan"}</h2><p class="experience-scan-name">${esc(p.name)}</p><div class="wallet-qr-frame">${qr}</div><p>${used ? "This pass has already been admitted. A repeat scan will be declined." : offline ? "Cached pass · verify online" : local ? "Local demo only" : "Wait for staff to confirm entry."}</p><p class="experience-brightness-note">For best results, turn up your device brightness. This mode keeps your screen awake on supported browsers.</p></dialog>`}
  ${paperTicket(p,{offline,used,closed,tier,short,qr})}
  `;
  if(printDialog?.hasAttribute("open"))syncPrintPreview();
  tickCountdown();
  const cover = view.querySelector(".wallet-cover-image");
  cover.style.backgroundImage = "url(" + JSON.stringify(artUrl(ev.art)) + ")";
  if(accent) view.querySelector(".wallet-ticket").style.setProperty("--wallet-event-accent",accent);
  view.querySelector("#walletExpand")?.addEventListener("click", () => {
    const dialog = view.querySelector("#walletQrDialog");
    if (typeof dialog.showModal === "function") dialog.showModal();
    else { dialog.setAttribute("open",""); dialog.querySelector(".wallet-close").focus(); }
    scanMode = true; scanEpoch++; void requestScanWakeLock();
  });
  const dialog = view.querySelector("#walletQrDialog");
  dialog?.addEventListener("close", stopScanMode);
  dialog?.addEventListener("cancel", stopScanMode);
  dialog?.querySelector("form")?.addEventListener("submit", e => {
    if (typeof dialog.close !== "function") { e.preventDefault(); dialog.removeAttribute("open"); stopScanMode(); view.querySelector("#walletExpand")?.focus(); }
  });
  view.querySelector("#walletCopy").addEventListener("click", async () => {
    try { announce(await copyText(passUrl(token)) ? "Private pass link copied." : "Unable to copy the link."); } catch { announce("Unable to copy the link."); }
  });
  view.querySelector("#walletShare").addEventListener("click", async () => {
    try {
      if (navigator.share) await navigator.share({title:"EntryGo digital pass",url:passUrl(token)});
      else announce(await copyText(passUrl(token)) ? "Link copied for sharing." : "Sharing is unavailable.");
    } catch(e) { if(e.name !== "AbortError") announce("Unable to share. Try copying the link."); }
  });
  view.querySelector("#walletPrint").addEventListener("click", openPrintPreview);
  view.querySelector("#walletRefresh").addEventListener("click", () => load(true));
}
window.addEventListener("hashchange", () => location.reload());
window.addEventListener("online", () => load());
window.addEventListener("offline", () => load());
document.addEventListener("visibilitychange", () => { if (!document.hidden) { tickCountdown(); load(); void requestScanWakeLock(); } });
window.addEventListener("focus",()=>{if(!document.hidden)load();});
window.addEventListener("online",()=>{if(!document.hidden)load();});
window.addEventListener("storage",e=>{if(local&&e.key==="zx_demo_scans"&&!document.hidden)load();});
window.addEventListener("pagehide", stopScanMode);
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("../sw.js").catch(() => {}));
load();
if(validToken) {
  setInterval(() => { if (!document.hidden && (local || navigator.onLine)) load(); }, 5000);
  setInterval(() => { if (!document.hidden) tickCountdown(); }, 1000);
}
