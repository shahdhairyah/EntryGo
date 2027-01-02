// Gate scanner. Staff hold the event's gate code; every call is a code-checked RPC.
import { configured, rpc, esc, typo, fmtTime, fmtCode, store, I, paintIcons, plural, PAUSED_MSG, getTier, toast, localBackend } from "./core.js";
import { Camera, decode, tokenFrom } from "./scanner.js";
import { observeMilestone, celebrateMilestone } from "./experience.js";
const milestoneCounts = new Map();

const $ = (id) => document.getElementById(id);
const joinEl = $("join"), scanEl = $("scan");
const S = {
  code: null, gate: "Gate 1", event: null, sessionId: null,
  device: store.get("gp.device") || Math.random().toString(36).slice(2, 10),
  last: { token: null, seen: 0, text: null, textSeen: 0 },
  busy: false, statsTimer: null, loopOn: false,
  soundOn: store.get("gp.sound") !== false,
  vibrateOn: store.get("gp.vibrate") !== false,
  schoolGroupOpen: false,
};
store.set("gp.device", S.device);
const isLocalGate = !configured || localBackend.isDemoSession();
function updateFeedbackControls() {
  $("egSound").textContent = S.soundOn ? "Sound on" : "Sound off";
  $("egSound").setAttribute("aria-pressed", String(S.soundOn));
  $("egVibrate").hidden = !navigator.vibrate;
  $("egVibrate").textContent = S.vibrateOn ? "Vibration on" : "Vibration off";
  $("egVibrate").setAttribute("aria-pressed", String(S.vibrateOn));
}
$("egSound").addEventListener("click", () => { S.soundOn = !S.soundOn; store.set("gp.sound", S.soundOn); updateFeedbackControls(); });
$("egVibrate").addEventListener("click", () => { S.vibrateOn = !S.vibrateOn; store.set("gp.vibrate", S.vibrateOn); updateFeedbackControls(); });
updateFeedbackControls();
paintIcons();
$("egTorchIcon").innerHTML = I.torch;
$("egFlipIcon").innerHTML = I.flip;
$("egFindIcon").innerHTML = I.search;
$("photoLbl").innerHTML = I.camera;
document.querySelectorAll(".fine").forEach((p) => { p.innerHTML = p.innerHTML.replace("${search}", `<span style="display:inline-block;width:16px;height:16px;vertical-align:-3px">${I.search}</span>`).replace("${camera}", `<span style="display:inline-block;width:16px;height:16px;vertical-align:-3px">${I.camera}</span>`); });

// ── sound + buzz (unlocked on the first tap) ──
let ac;
function unlockAudio() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.(); } catch {} }
document.addEventListener("pointerdown", unlockAudio, { once: true });
function tone(freq, start, dur, type = "sine", gain = 0.2) {
  try {
    if (!S.soundOn || !ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, ac.currentTime + start);
    g.gain.exponentialRampToValueAtTime(gain, ac.currentTime + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + start + dur);
    o.connect(g).connect(ac.destination);
    o.start(ac.currentTime + start); o.stop(ac.currentTime + start + dur + 0.05);
  } catch {}
}
function vibrate(pattern) {
  if (S.vibrateOn && navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch {}
  }
}
const sounds = {
  ok() { tone(988, 0, 0.11, "sine", 0.3); tone(1480, 0.12, 0.18, "sine", 0.3); vibrate([80]); },
  dup() { tone(150, 0, 0.45, "sawtooth", 0.28); tone(130, 0.12, 0.45, "square", 0.15); vibrate([100, 60, 100, 60, 240]); },
  warn() { tone(440, 0, 0.15, "triangle", 0.25); tone(330, 0.16, 0.2, "triangle", 0.25); vibrate([60, 50, 60]); },
};

// ── full-screen result overlay (auto-dismiss in 3.2s or tap) ──
let overlayTimer = null, retryToken = null;
const overlay = $("resultOverlay");
const resIcon = $("resIcon"), resTitle = $("resTitle"), resName = $("resName");
const resTierBanner = $("resTierBanner"), rtbIcon = $("rtbIcon"), rtbText = $("rtbText");
const resSub = $("resSub");

function dismissResult() {
  clearTimeout(overlayTimer);
  overlay.hidden = true;
  $("gtRetry").hidden = true; retryToken=null;
  S.schoolGroupOpen=false;
  overlay.className = "result-overlay";
}

overlay.addEventListener("click", e=>{if(e.target===overlay)dismissResult();});
$("gtRetry").addEventListener("click",()=>{const token=retryToken;if(!token||S.busy||!S.code)return;dismissResult();scanToken(token);});
$("egDismiss").addEventListener("click", dismissResult);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !overlay.hidden) dismissResult(); });

function showResultOverlay(type, title, name, tier, subText) {
  clearTimeout(overlayTimer);
  $("gtRetry").hidden=true; retryToken=null;
  overlay.className = `result-overlay res-${type}`;
  
  // Icon setup
  if (type === "ok") {
    resIcon.innerHTML = I.bigCheck;
    sounds.ok();
  } else if (type === "dup") {
    resIcon.innerHTML = I.bigX;
    sounds.dup();
  } else {
    resIcon.innerHTML = I.warnDot;
    sounds.warn();
  }

  resTitle.textContent = title;
  resName.textContent = type === "ok" && name ? "Welcome, " + name + "!" : name;
  $("resWelcome").hidden = type !== "ok";
  $("resWelcome").textContent = type === "ok" ? "Enjoy " + (S.event?.name || "the event") + "." : "";
  resName.hidden = !name;

  if (tier) {
    resTierBanner.hidden = false;
    resTierBanner.className = `result-tier-banner ${tier.cssClass}`;
    rtbIcon.textContent = tier.icon;
    rtbText.textContent = tier.label;
  } else {
    resTierBanner.hidden = true;
  }

  resSub.innerHTML = subText;
  overlay.hidden = false;

  if(type==="ok"||type==="dup")overlayTimer = setTimeout(dismissResult, 3200);
}


function showSchoolGroupAdmission(group, token) {
 S.schoolGroupOpen=true;
 const total=Number(group.total||group.capacity||0);
 const checked=Number(group.checked_in||0);
 const remaining=Math.max(0,Number(group.remaining??(total-checked)));
 const action=remaining>0
  ? '<button type="button" data-school-group-admit="'+esc(token)+'" style="display:block;width:100%;margin-top:14px;padding:14px 18px;border:1px solid #4aa997;border-radius:12px;background:#12675a;color:#fff;font-weight:800;font-size:14px;cursor:pointer">Admit entire group · '+remaining.toLocaleString()+' entries</button>'
  : '<div style="margin-top:14px;padding:12px;border:1px solid #327c66;border-radius:10px;color:#9be8c7;text-align:center;font-weight:700">All group entries are already admitted</div>';
 showResultOverlay("warn","SCHOOL GROUP PASS",group.school_name,null,
  '<div class="sg-gate-summary"><strong>'+checked.toLocaleString()+' / '+total.toLocaleString()+'</strong><span>group entries admitted · '+remaining.toLocaleString()+' remaining</span></div>'+
  '<p class="sg-gate-help">This QR represents the entire school delegation. Admit the remaining group entries together.</p>'+action);
}
resSub.addEventListener("click",async event=>{
 const button=event.target.closest("[data-school-group-admit]");
 if(!button||S.busy||!S.code)return;
 button.disabled=true;S.busy=true;
 try{
  const result=await rpc("gp_school_gate_admit_group",{
   p_code:S.code,p_token:button.dataset.schoolGroupAdmit,p_gate:S.gate,p_device:S.device
  });
  if(!result||result.status==="bad_code")throw new Error("This school group pass could not be verified.");
  S.schoolGroupOpen=false;
  dismissResult();
  S.last.token=null;
  showResult(result);
  loadStats();
 }catch(error){
  button.disabled=false;
  resSub.insertAdjacentHTML("afterbegin",'<p class="sg-gate-error">'+esc(error.message||"Unable to admit school group.")+'</p>');
 }finally{
  S.busy=false;
 }
});

function setCounts(c) {
  if (!c) return;
  const checked = c.checked ?? c.checked_in ?? 0;
  const eventId = S.event?.event_id || S.event?.id || S.code;
  const milestone = observeMilestone(milestoneCounts, eventId, Number(checked));
  if (milestone) celebrateMilestone($("gateMilestone"), milestone);
  const total = Number(c.total) || 0;
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round(100 * checked / total))) : 0;
  $("cNum").textContent = `${checked} / ${total}`;
  $("egAdmissionCount").textContent = String(checked);
  $("egRemainingCount").textContent = String(Math.max(0, total - checked));
  $("egAdmissionProgress").value = pct;
  $("egAdmissionPct").textContent = total ? `${pct}% of ${total} registered passes` : "No registered passes";
  const onlineDot = $("connDot");
  if (onlineDot) {
    onlineDot.className = "conn-dot online";
    onlineDot.title = "Latest server response received";
    $("egConnection").textContent = isLocalGate ? "Local demo · not for real admission" : "Connected";
  }
}

function showResult(r, method = "qr") {
  if (!r) return;
  setCounts(r.counts);
  const tier = r.tier === "School Group" ? {id:"school",label:"School Group",shortLabel:"School Group",cssClass:"tier-school",icon:"🏫"} : getTier(r);

  switch (r.status) {
    case "ok":
      if (r.tier === "School Group") {
        showResultOverlay("ok", "SCHOOL GROUP ADMITTED", r.name, tier,
          "<strong>" + Number(r.entry_count || 0).toLocaleString() + " group entries admitted</strong> at <strong>" +
          esc(r.gate || S.gate) + "</strong> · " + esc(fmtTime(r.scanned_at)) + "<br><strong>Group QR admission recorded</strong>");
      } else {
        showResultOverlay("ok", "ENTRY ACCEPTED", r.name, tier, `${method==="manual"?"ID verified · manually admitted":"First scan admitted"} at <strong>${esc(r.gate || S.gate)}</strong> · ${esc(fmtTime(r.scanned_at))}<br><strong>Single-entry pass locked</strong>`);
      }
      break;
    case "dup":
      if (r.tier === "School Group") {
        showResultOverlay("dup", "SCHOOL GROUP ALREADY ADMITTED", r.name, tier,
          Number(r.entry_count || 0).toLocaleString() + " group entries were already admitted at <strong>" +
          esc(fmtTime(r.first_at)) + "</strong> via <strong>" + esc(r.first_gate || "Gate") + "</strong>.");
      } else {
        showResultOverlay("dup", "ALREADY ADMITTED", r.name, tier, `First admitted at <strong>${esc(fmtTime(r.first_at))}</strong> at <strong>${esc(r.first_gate)}</strong>${r.same_device ? " (this device)" : ""} · ${plural(r.repeats, "repeat scan")}`);
      }
      break;
    case "event_closed":
      showResultOverlay("warn","EVENT NOT OPEN", "", null, "Admission is disabled for this "+esc(r.lifecycle||"closed")+" event. Contact the organiser.");
      break;
    case "access_denied":
      showResultOverlay("warn","ACCESS DENIED",r.name,tier,"This pass type does not permit entry to the selected gate or session.");
      break;
    case "event_checkin_required":
      showResultOverlay("warn","EVENT CHECK-IN REQUIRED",r.name,tier,"Scan the attendee at the main event gate before entering sessions.");
      break;
    case "unknown_session":
      showResultOverlay("warn","SESSION UNAVAILABLE","",null,"Choose a valid event session.");
      break;
    case "wrong_event":
      showResultOverlay("warn", "WRONG EVENT PASS", "", null, "This pass was issued for another event. Do not let them enter on this pass.");
      break;
    case "unknown":
      showResultOverlay("warn", "NOT A VALID PASS", "", null, "This QR code is not registered in this event pass roster.");
      break;
    case "bad_code":
      // Gate code mismatch — could be a genuine rotation by the organiser.
      // Show a dismissable warning so the volunteer can retry with a fresh code,
      // but don't auto-kick them out (they might be scanning a stale QR accidentally).
      showResultOverlay("warn", "GATE CODE MISMATCH", "", null,
        "This QR may belong to a different event, or the gate code was recently changed. " +
        "Ask the organiser for the current gate code if this keeps happening.");
      break;
    default:
      return;
  }
  try { loadStats(); } catch {}
}

async function scanToken(token) {
  if(S.schoolGroupOpen)return;
  S.busy = true;
  const codeAtScan = S.code;
  if (!codeAtScan) { S.busy = false; return; }
  try {
    const chosenSession=S.sessionId;
    const schoolGroup=await rpc("gp_school_gate_group",{p_code:codeAtScan,p_token:token});
    if(S.code!==codeAtScan||S.sessionId!==chosenSession)return;
    if(schoolGroup?.status==="school_group"){showSchoolGroupAdmission(schoolGroup,token);return;}
    if(schoolGroup?.status==="school_group_blocked"){showResultOverlay("warn","SCHOOL GROUP NOT APPROVED",schoolGroup.school_name,null,"This school group is "+esc(schoolGroup.approval_status)+". Contact the event organiser.");return;}
    const res = chosenSession ? await rpc("gp_session_scan", {p_code:codeAtScan,p_session:chosenSession,p_token:token,p_gate:S.gate}) : await rpc("gp_scan", { p_code: codeAtScan, p_token: token, p_gate: S.gate, p_device: S.device });
    if (S.code !== codeAtScan || S.sessionId !== chosenSession) return;
    if (res) {
      // Trust server-returned tier in production
      showResult(res);
    } else {
      showResultOverlay("warn", "NOT A VALID PASS", "", null, "This pass could not be verified on the server.");
    }
  } catch (e) {
    if (S.code !== codeAtScan) return;
    console.error("Scan error details:", e);
    const connDot = $("connDot");
    const isOffline = e.offline || !navigator.onLine;
    if (isOffline) {
      if (connDot) {
        connDot.className = "conn-dot offline";
        connDot.title = "No Server Connection";
      }
      showResultOverlay("offline", "NO CONNECTION", "", null,
         "Nobody is admitted offline. Reconnect and retry verification.");
    } else {
      showResultOverlay("warn", "SCAN ERROR", "", null,
        esc(e.message || "Could not verify this pass."));
    }
    retryToken=token; $("gtRetry").hidden=false;
    S.last.token = null; // allow an immediate retry
  } finally {
    S.busy = false;
  }
}

// Called with every decoded QR text (camera, photo, or tests).
async function handleText(text) {
  const now = Date.now();
  const token = tokenFrom(text);
  if (!token) {
    if (text === S.last.text && now - S.last.textSeen < 3000) { S.last.textSeen = now; return; }
    S.last.text = text; S.last.textSeen = now;
    sounds.warn(); showResultOverlay("warn", "Not an EntryGo QR", "", null, "That code isn't an entry pass.");
    return;
  }
  // The same pass sitting in front of the camera is one scan, not twenty.
  if (token === S.last.token && now - S.last.seen < 3500) { S.last.seen = now; return; }
  if (S.busy) return;
  S.last.token = token; S.last.seen = now;
  await scanToken(token);
}
window.GatePassGate = window.EntryGoGate = window.ZentryXGate = { handleText }; // handy for testing in the console

// ── stats ──
let statsBusy = false;
async function loadStats() {
  if (!S.code || statsBusy) return;
  $("gtRefresh").disabled=true;
  const requestedCode = S.code;
  statsBusy = true;
  try {
    const st = await rpc("gp_gate_stats", { p_code: S.code });
    if (S.code !== requestedCode) return;
    if (!st) return leave("The organiser changed this gate's code. Ask them for the new one.");
    setCounts(st.counts);
    $("gtUpdated").textContent="Updated "+new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});

    // Dynamic Tier Count Breakdown
    let vipC = 0, bkC = 0, volC = 0, stdC = 0;
    if (st.tier_counts) {
      vipC = st.tier_counts.vip || 0;
      bkC = st.tier_counts.backstage || 0;
      volC = st.tier_counts.volunteer || 0;
      stdC = st.tier_counts.standard || 0;
    } else {
      // Calculate from recent and counts
      (st.recent || []).forEach(r => {
        const tr = getTier(r);
        if (tr.id === "vip") vipC++;
        else if (tr.id === "backstage") bkC++;
        else if (tr.id === "volunteer") volC++;
        else stdC++;
      });
    }
    if ($("tcVip")) $("tcVip").textContent = vipC;
    if ($("tcBackstage")) $("tcBackstage").textContent = bkC;
    if ($("tcVol")) $("tcVol").textContent = volC;
    if ($("tcStd")) $("tcStd").textContent = stdC;

    // Recent Scans Strip: Last 5 with color dot and tier chip
    const recentEl = $("recent");
    if (recentEl) {
      const last5 = (st.recent || []).slice(0, 5);
      recentEl.innerHTML = last5.length ? last5.map((r) => {
        const tier = getTier(r);
        return `
        <li>
          <span class="${r.is_first ? "r-ok" : "r-dup"}">${r.is_first ? I.check : I.x}</span>
          <span class="r-name">${esc(r.name)} <span class="mini-tier ${tier.cssClass}">${tier.icon} ${tier.shortLabel}</span></span>
          <span class="r-at">${r.is_first ? "" : "repeat · "}${esc(r.gate || S.gate || "Gate")} · ${esc(fmtTime(r.scanned_at))}</span>
        </li>`;
      }).join("") : `<li><span class="r-at">Nobody scanned yet. Ready at ${esc(S.gate)}.</span></li>`;
    }
  } catch {
    if (S.code === requestedCode) { $("connDot").className = "conn-dot offline"; $("connDot").title = "Unable to refresh"; $("egConnection").textContent = "Connection uncertain"; }
  } finally { statsBusy = false; $("gtRefresh").disabled=false; }
}

$("gtRefresh").addEventListener("click",loadStats);
// ── camera ──
const cam = new Camera($("video"));
const camMsg = $("camMsg"), viewport = $("viewport"), browserHint = $("browserHint");

function camMessage(title, body, action) {
  camMsg.innerHTML = `<h3>${title}</h3><p>${body}</p>${action ? `<button class="btn small" type="button" id="camAct">${action}</button>` : ""}`;
  camMsg.hidden = false;
  $("egCameraState").textContent = title;
  camMsg.querySelector("#camAct")?.addEventListener("click", () => { unlockAudio(); startCamera(); });
}

let cameraRequest=0;
function updateCameraToggle(starting=false){const b=$("gtCameraToggle");b.disabled=starting;b.textContent=starting?"Starting…":cam.running?"Pause camera":"Start camera";b.setAttribute("aria-pressed",String(cam.running));}
function pauseCamera(){cameraRequest++;cam.stop();viewport.classList.remove("hunting");renderCamTools();updateCameraToggle();camMessage("Camera paused","Start the camera again, or use Find attendee / Scan photo.",null);}
$("gtCameraToggle").addEventListener("click",()=>{unlockAudio();if(cam.running)pauseCamera();else startCamera();});
async function startCamera() {
  if (scanEl.hidden || !S.code || $("gtCameraToggle").disabled) return;
  const request=++cameraRequest;updateCameraToggle(true);
  camMsg.hidden = true;
  $("egCameraState").textContent = "Starting camera";
  browserHint.hidden = true;
  try {
    await cam.start();
  } catch (e) {
    if(request!==cameraRequest||scanEl.hidden || !S.code)return;
    updateCameraToggle();
    viewport.classList.remove("hunting");
    renderCamTools();
    browserHint.hidden = false;
    if (e.kind === "denied") return camMessage("Camera blocked", "Allow camera access in browser settings, then tap Try again.", "Try again");
    if (e.kind === "none") return camMessage("No camera found", "Use Find by name or scan a photo from gallery.", "Try again");
    if (e.kind === "unsupported") return camMessage("Camera unavailable", "Open directly in Chrome or Safari (not inside Instagram/WhatsApp).", null);
    return camMessage("Camera didn't start", esc(e.message), "Try again");
  }
  if(request!==cameraRequest)return;
  if(scanEl.hidden || !S.code){cam.stop();updateCameraToggle();return;}
  updateCameraToggle();
  viewport.classList.add("hunting");
  $("egCameraState").textContent = "Camera active";
  renderCamTools();
  loop();
}

function renderCamTools() {
  const hasTorch = cam.running && cam.canTorch;
  $("torchBtn").hidden = !hasTorch;
  $("torchBtn").title = cam.torchOn ? "Turn Torch Off" : "Turn Torch On (Night Mode)";
  $("flipBtn").hidden = !cam.running || !cam.canFlip;
  $("torchBtn").setAttribute("aria-pressed", String(cam.torchOn));
  $("torchBtn").classList.toggle("active",cam.torchOn);
}

$("torchBtn").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  const on = await cam.torch();
  btn.setAttribute("aria-pressed", String(on));
  btn.classList.toggle("active", !!on);
  if (on) {
    btn.style.background = "linear-gradient(135deg, #F59E0B, #FBBF24)";
    btn.style.color = "#000";
    toast("Torch Turned ON 🔦");
  } else {
    btn.style.background = "";
    btn.style.color = "";
    toast("Torch OFF");
  }
});

$("flipBtn").addEventListener("click", async () => {
 const btn=$("flipBtn");if(btn.disabled||scanEl.hidden)return;btn.disabled=true;updateCameraToggle(true);
 try{await cam.flip();if(scanEl.hidden||!S.code){cam.stop();return;}renderCamTools();loop();}
 catch(e){if(!scanEl.hidden){viewport.classList.remove("hunting");renderCamTools();camMessage("Camera unavailable","Could not switch camera. Try again or use a photo.","Try again");}}
 finally{btn.disabled=false;updateCameraToggle();}
});
async function loop() {
  if (S.loopOn) return;
  S.loopOn = true;
  const video = $("video");
  while (cam.running && !scanEl.hidden) {
    // Battery optimization: only process frame when app is in foreground and scanner is not displaying an overlay
    if (document.visibilityState === "visible" && video.readyState >= 2 && !S.busy && overlay.hidden && !document.querySelector(".sheet-bg")) {
      try {
        const text = await decode(video);
        if (text) await handleText(text);
      } catch {}
      // 100ms interval provides instantaneous scanning (~10 FPS barcode scan rate, saving ~45% CPU vs 60 FPS requestAnimationFrame)
      await new Promise((r) => setTimeout(r, 100));
    } else {
      // Idle sleep when backgrounded or showing modal to conserve battery
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  S.loopOn = false;
}

// ── photo fallback ──
$("photo").addEventListener("change", async (e) => {
  const sessionCode=S.code;
  const f = e.target.files?.[0];
  e.target.value = "";
  if (!f) return;
  try {
    let source,url,text;
    try {
      if(typeof createImageBitmap==="function"){try{source=await createImageBitmap(f);}catch{}}
      if(!source){url=URL.createObjectURL(f);source=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;});}
      text=await decode(source,{maxSide:1400});
    } finally {source?.close?.();if(url)URL.revokeObjectURL(url);}
    if(scanEl.hidden||!S.code||S.code!==sessionCode)return;
    if (text) { S.last.token = null; await handleText(text); }
    else { sounds.warn(); showResultOverlay("warn", "No QR Found", "", null, "Get closer so the QR fills most of the picture."); }
  } catch { if(!scanEl.hidden&&S.code===sessionCode)showResultOverlay("warn", "Photo Error", "", null, "Couldn't read that photo. Try another one."); }
});

// ── find by name ──
$("findBtn").addEventListener("click", openFind);
function openFind() {
  if(document.querySelector(".sheet-bg")||scanEl.hidden)return;
  if(S.sessionId){showResultOverlay("warn","SESSION SCAN REQUIRED","",null,"Use the QR scanner for session admission. Manual attendee search is for main event entry.");return;}
  const searchCode=S.code;
  const bg = document.createElement("div");
  bg.className = "sheet-bg";
  bg.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="findT">
      <div class="sheet-top"><h2 class="head" id="findT" style="font-size:24px">Find by name</h2>
        <button class="icon-btn" type="button" id="closeFind" aria-label="Close">${I.x}</button></div>
      <p class="sub" style="margin-bottom:12px">For a dead phone or a cracked screen. Check their ID before you let them in.</p>
      <div class="search"><span>${I.search}</span><input class="input" id="q" placeholder="Type 2+ letters of their name" autocomplete="off" enterkeyhint="search"></div>
      <ul class="passlist" id="found" style="margin-top:12px"></ul>
    </div>`;
  document.body.append(bg);
  let t, seq = 0, confirmationTimer;
  const close = () => { clearTimeout(t);clearTimeout(confirmationTimer);seq++;bg.remove(); document.removeEventListener("keydown", onKey); if(!scanEl.hidden)$("findBtn").focus(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  bg.addEventListener("click", (e) => { if (e.target === bg) close(); });
  bg.querySelector("#closeFind").addEventListener("click", close);
  const q = bg.querySelector("#q"), list = bg.querySelector("#found");
  q.focus();
  q.addEventListener("input", () => {
    clearTimeout(t);clearTimeout(confirmationTimer);
    const mine = ++seq, query=q.value.trim();
    list.innerHTML = "";
    if(query.length<2)return;
    t = setTimeout(async () => {
      let rows = [];
      try { rows = await rpc("gp_gate_find", { p_code: searchCode, p_query: query }); } catch { if(mine===seq&&bg.isConnected)list.innerHTML = `<li><p class="err">Couldn't search. Check your connection.</p></li>`; return; }
      if (mine !== seq || !bg.isConnected || S.code!==searchCode || scanEl.hidden) return;
      if(!Array.isArray(rows))rows=[];
      list.innerHTML = rows.length ? rows.map((r) => {
        const tier = getTier(r);
        return `
        <li>
          <p class="pl-name">${esc(r.name)} <span class="mini-tier ${tier.cssClass}">${tier.icon} ${tier.shortLabel}</span></p>
          <p class="pl-meta">${esc(r.hint || "no contact")}${r.checked_in_at ? ` · <span style="color:var(--stop);font-weight:700">✓ In at ${esc(fmtTime(r.checked_in_at))} · ${esc(r.gate || "Gate")}</span>` : ` · <span style="color:#38BDF8">Not in yet</span>`}</p>
          <div class="pl-actions">
            ${r.checked_in_at 
              ? `<span style="font-size:11px;color:#FB7185;font-weight:700">Already In</span>` 
              : `<button class="btn small find-admit-btn" type="button" data-id="${esc(r.id)}" data-name="${esc(r.name)}">Admit</button>`
            }
          </div>
        </li>`;
      }).join("") : `<li><p class="pl-meta" style="grid-column:1/-1">Nobody by that name in this event.</p></li>`;
    }, 220);
  });

  list.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b||S.code!==searchCode||scanEl.hidden||S.busy) return;

    // Two-step confirmation: "Admit" -> "Check ID, then admit"
    if (!b.dataset.armed) {
      clearTimeout(confirmationTimer);
      list.querySelectorAll("button[data-armed]").forEach(other=>{delete other.dataset.armed;other.classList.remove("btn-confirm");other.textContent="Admit";});
      b.dataset.armed = "1";
      b.classList.add("btn-confirm");
      b.innerHTML = `Check ID, then admit`;
      confirmationTimer=setTimeout(() => {
        if (b && b.isConnected) {
          delete b.dataset.armed;
          b.classList.remove("btn-confirm");
          b.textContent = "Admit";
        }
      }, 15000);
      return;
    }

    b.disabled = true;b.textContent="Verifying…";S.busy=true;
    close();
    try { 
      const result=await rpc("gp_gate_admit",{p_code:searchCode,p_pass:b.dataset.id,p_gate:S.gate,p_device:S.device});
      if(S.code===searchCode&&!scanEl.hidden){if(result&&["ok","dup","event_closed","wrong_event","unknown","bad_code"].includes(result.status))showResult(result,"manual");else showResultOverlay("warn","ADMISSION NOT CONFIRMED",b.dataset.name,null,"No valid confirmation was received. Search again to verify their status before allowing entry.");} 
    } catch (err) { 
      if(S.code===searchCode&&!scanEl.hidden)showResultOverlay("warn", "COULDN'T ADMIT", b.dataset.name, null, err.code==="42725"||/gp_admit.*not unique/i.test(err.message||"") ? "Database admission upgrade required. Ask the organiser to run the manual admission SQL migration. No entry was confirmed." : err.offline ? "No connection. Reconnect and search again to confirm status before allowing entry." : esc(err.message||"Admission was not confirmed. Search again before allowing entry."));
    }finally{S.busy=false;}
  });
}

// ── join / leave ──
function showJoin(msg = "") {
  scanEl.hidden = true; joinEl.hidden = false;
  document.title="Gate Scanner · EntryGo";
  const err = $("joinErr");
  err.textContent = msg; err.hidden = !msg;
  if (msg && codeIn) codeIn.focus({ preventScroll: true });
}
function leave(msg = "") {
  cameraRequest++;cam.stop(); renderCamTools();updateCameraToggle();clearInterval(S.statsTimer);
  viewport.classList.remove("hunting");
  $("egCameraState").textContent = "Camera inactive";
  dismissResult();
  $("gateMilestone").replaceChildren();
  milestoneCounts.clear();
  S.code = null; S.event = null; store.del("gp.gate");
  if (location.hash) {
    history.replaceState(null, "", location.pathname);
  }
  showJoin(msg);
}
$("leaveBtn").addEventListener("click", (e) => {
  e.preventDefault();
  leave();
});

function showScanner() {
  joinEl.hidden = true; scanEl.hidden = false;
  $("gtUpdated").textContent="Not refreshed yet";$("egAdmissionCount").textContent="—";$("egRemainingCount").textContent="—";$("egAdmissionProgress").value=0;$("egAdmissionPct").textContent="Waiting for event counts";$("cNum").textContent="— / —";$("egConnection").textContent="Checking connection";$("connDot").className="conn-dot";
  S.last={token:null,seen:0,text:null,textSeen:0};updateCameraToggle();camMessage("Ready","Start the camera or use another verification method.",null);
  $("evName").textContent = typo(S.event.name);
  $("gateName").textContent = S.gate;
  let sessionControl=scanEl.querySelector("#egSessionControl");
  if(!sessionControl){sessionControl=document.createElement("label");sessionControl.id="egSessionControl";sessionControl.style.cssText="display:grid;gap:7px;padding:12px;margin:10px 0;border:1px solid #365869;border-radius:12px;background:#0d2431;color:#e2f4fa;font-size:13px";scanEl.prepend(sessionControl);}
  const sessions=Array.isArray(S.event?.sessions)?S.event.sessions:[];
  sessionControl.innerHTML='<strong>Admission checkpoint</strong><select id="egSessionSelect" class="input" aria-label="Select event entry or session checkpoint"><option value="">Main event admission</option>'+sessions.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.title)+'</option>').join("")+'</select><small>Session scanning requires prior main event check-in. A session QR can be admitted once per session.</small>';
  S.sessionId=null;
  sessionControl.querySelector("select").addEventListener("change",e=>{S.sessionId=e.target.value||null;S.last={token:null,seen:0,text:null,textSeen:0};camMessage("Checkpoint changed",S.sessionId?"Session admission active. Main event check-in is required.":"Main event admission active.",null);});
  document.title = `${S.gate} · ${typo(S.event.name)} · EntryGo`;
  $("recent").innerHTML = "<li>Waiting for event activity…</li>";
  setCounts(S.event.counts);
  loadStats();
  clearInterval(S.statsTimer);
  S.statsTimer = setInterval(() => { if (document.visibilityState === "visible") loadStats(); }, 5000);
}

async function join(code, gate, { auto = false } = {}) {
  const btn = $("joinBtn");
  btn.disabled = true;
  const label = btn.querySelector(".label");
  const previousLabel = label.textContent;
  label.textContent = "Connecting…";
  btn.setAttribute("aria-busy", "true");
  try {
    const ev = await rpc("gp_gate_join", { p_code: code });
    if (!ev) { if (auto) store.del("gp.gate"); return showJoin(auto ? "" : "No event has that code. Check it with the organiser; they may have made a new one."); }
    S.code = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase(); S.gate = gate; S.event = ev; S.sessionId=null;
    store.set("gp.gate", { code: S.code, gate });
    showScanner();
    let perm=null;try{perm=await navigator.permissions?.query?.({name:"camera"});}catch{}
    if(scanEl.hidden||!S.code)return;
    if (!auto || perm?.state === "granted") startCamera();
    else camMessage("Ready", "Tap to turn on the camera.", "Start camera");
  } catch (e) {
    showJoin(e.offline ? "No connection. Connect and try again." : e.paused ? PAUSED_MSG : e.message);
  } finally {
    btn.disabled = false;
    label.textContent = previousLabel;
    btn.removeAttribute("aria-busy");
  }
}

const codeIn = $("code");
codeIn.addEventListener("input", () => {
  const raw = codeIn.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8);
  codeIn.value = raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
  $("joinErr").hidden = true;
});
// ── Gate chips & custom gate toggle ──
const customRadio = $("gateCustomRadio");
const customBox = $("customGateBox");
const customInput = $("customGateInput");

document.querySelectorAll('input[name="gate"]').forEach(radio => {
  radio.addEventListener("change", () => {
    if (radio.value === "Custom") {
      customBox.hidden = false;
      customInput.focus();
    } else {
      customBox.hidden = true;
    }
  });
});

$("joinForm").addEventListener("submit", (e) => {
  e.preventDefault();
  unlockAudio();
  const raw = codeIn.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (raw.length !== 8) return showJoin("The gate code has 8 letters and numbers, like K7QM-2XPA.");
  
  let gate = new FormData(e.target).get("gate") || "Gate 1";
  if (gate === "Custom") {
    gate = (customInput.value.trim() || "Custom Gate").slice(0, 30);
  }
  join(raw, gate);
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.code) loadStats(); });

// ── boot ──
(function boot() {
  const fromHash = (location.hash || "").replace(/^#\/?/, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const saved = store.get("gp.gate");
  if (fromHash.length === 8) {
    codeIn.value = fmtCode(fromHash);
    history.replaceState(null, "", location.pathname);
    if (saved?.code === fromHash) return join(saved.code, saved.gate, { auto: true });
    return showJoin();
  }
  if (saved?.code) return join(saved.code, saved.gate || "Gate 1", { auto: true });
  showJoin();
})();
