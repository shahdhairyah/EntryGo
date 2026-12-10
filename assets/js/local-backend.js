// Local Demo / Fallback Data Store for EntryGo
// Allows EntryGo to work 100% out-of-the-box in the browser even without an active Supabase project.

const STORAGE_KEY_EVENTS = "zx_demo_events";
const STORAGE_KEY_PASSES = "zx_demo_passes";
const STORAGE_KEY_SCANS = "zx_demo_scans";
const STORAGE_KEY_SESSIONS="zx_demo_sessions";

function getStorage(key, def) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : def;
  } catch {
    return def;
  }
}

function setStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.error("Storage error:", e);
  }
}

// Seed initial event if empty
export function initDemoData() {
  let events = getStorage(STORAGE_KEY_EVENTS, []);
  if (!events.length) {
    const defaultEvent = {
      id: "demo-event-1",
      name: "HackNova College Hackathon & Tech Fest",
      club: "Coding & Robotics Club",
      starts_at: new Date(Date.now() + 86400000 * 2).toISOString(),
      venue: "Main Auditorium, Campus Block 4",
      art: 5,
      gate_code: "ZX889900",
      created_at: new Date().toISOString()
    };
    events = [defaultEvent];
    setStorage(STORAGE_KEY_EVENTS, events);

    const defaultPasses = [
      {
        id: "p-1",
        event_id: "demo-event-1",
        name: "Dhruv Parmar",
        contact: "dhruv.parmar@gmail.com",
        tier: "VIP",
        token: "ZXDEMOTOKEN123456789012345678901",
        created_at: new Date(Date.now() - 3600000 * 5).toISOString()
      },
      {
        id: "p-2",
        event_id: "demo-event-1",
        name: "Ananya Sharma",
        contact: "9876543210",
        tier: "Backstage",
        token: "ZXDEMOTOKEN987654321098765432109",
        created_at: new Date(Date.now() - 3600000 * 4).toISOString()
      },
      {
        id: "p-3",
        event_id: "demo-event-1",
        name: "Rohan Varma",
        contact: "rohan.v@college.edu",
        tier: "Volunteer",
        token: "ZXDEMOTOKEN456789012345678901234",
        created_at: new Date(Date.now() - 3600000 * 3).toISOString()
      },
      {
        id: "p-4",
        event_id: "demo-event-1",
        name: "Pooja Patel",
        contact: "9823456789",
        tier: "Standard",
        token: "ZXDEMOTOKEN678901234567890123456",
        created_at: new Date(Date.now() - 3600000 * 2).toISOString()
      },
      {
        id: "p-5",
        event_id: "demo-event-1",
        name: "Siddharth Joshi",
        contact: "siddharth.j@gmail.com",
        tier: "Standard",
        token: "ZXDEMOTOKEN890123456789012345678",
        created_at: new Date(Date.now() - 3600000 * 1).toISOString()
      }
    ];
    setStorage(STORAGE_KEY_PASSES, defaultPasses);
    setStorage(STORAGE_KEY_SCANS, []);
  }
}

function localEventClosed(ev){if(["draft","archived"].includes(ev.lifecycle_mode))return ev.lifecycle_mode;return ev.ends_at&&Date.parse(ev.ends_at)<=Date.now()?"completed":"";}
export const localBackend = {
  isDemoSession() {
    return localStorage.getItem("zx_demo_active") === "true";
  },
  setDemoSession(active) {
    if (active) localStorage.setItem("zx_demo_active", "true");
    else localStorage.removeItem("zx_demo_active");
  },
  
  getEvents() {
    return getStorage(STORAGE_KEY_EVENTS, []);
  },

  getEvent(id) {
    return this.getEvents().find(e => e.id === id);
  },

  saveEvent(ev) {
    const events = this.getEvents();
    const merged={...(ev.id?this.getEvent(ev.id):{}),...ev};
    if(merged.max_attendees!=null&&(!Number.isInteger(merged.max_attendees)||merged.max_attendees<1||merged.max_attendees>1000000||this.getPasses(ev.id).length>merged.max_attendees))throw new Error("Capacity cannot be lower than issued passes or outside 1–1,000,000.");
    if(ev.id&&this.getSessions(ev.id).some(s=>Date.parse(s.starts_at)<Date.parse(merged.starts_at)||(merged.ends_at&&Date.parse(s.ends_at)>Date.parse(merged.ends_at))))throw new Error("Adjust existing sessions before changing the event schedule.");
    if (!ev.id) {
      ev.id = "e-" + Math.random().toString(36).substring(2, 10);
      ev.gate_code = Math.random().toString(36).substring(2, 10).toUpperCase();
      ev.created_at = new Date().toISOString();
      events.unshift(ev);
    } else {
      const idx = events.findIndex(e => e.id === ev.id);
      if (idx !== -1) events[idx] = { ...events[idx], ...ev };
    }
    localStorage.setItem(STORAGE_KEY_EVENTS,JSON.stringify(events));
    return ev;
  },

  deleteEvent(id) {
    const events = this.getEvents().filter(e => e.id !== id);
    setStorage(STORAGE_KEY_EVENTS, events);
    setStorage(STORAGE_KEY_SESSIONS,getStorage(STORAGE_KEY_SESSIONS,[]).filter(s=>s.event_id!==id));
  },

  getSessions(id){return getStorage(STORAGE_KEY_SESSIONS,[]).filter(s=>s.event_id===id);},
  saveSession(row){const ev=this.getEvent(row.event_id);if(!ev||!row.title?.trim()||row.title.length>120||!Number.isFinite(Date.parse(row.starts_at))||!Number.isFinite(Date.parse(row.ends_at))||Date.parse(row.ends_at)<=Date.parse(row.starts_at)||Date.parse(row.starts_at)<Date.parse(ev.starts_at)||(ev.ends_at&&Date.parse(row.ends_at)>Date.parse(ev.ends_at)))throw new Error("Invalid session or outside event schedule.");const all=getStorage(STORAGE_KEY_SESSIONS,[]);if(row.id){const i=all.findIndex(s=>s.id===row.id&&s.event_id===row.event_id);if(i<0)throw new Error("Session unavailable.");all[i]={...all[i],...row};}else{row={...row,id:"s-"+Math.random().toString(36).slice(2)};all.push(row);}localStorage.setItem(STORAGE_KEY_SESSIONS,JSON.stringify(all));return row;},
  deleteSession(eventId,id){localStorage.setItem(STORAGE_KEY_SESSIONS,JSON.stringify(getStorage(STORAGE_KEY_SESSIONS,[]).filter(s=>s.event_id!==eventId||s.id!==id)));},

  getPasses(eventId) {
    return getStorage(STORAGE_KEY_PASSES, []).filter(p => p.event_id === eventId);
  },

  addPasses(newPasses) {
    const passes = getStorage(STORAGE_KEY_PASSES, []);
    const counts=new Map();for(const p of newPasses){const ev=this.getEvent(p.event_id);if(!ev)throw new Error("Event unavailable.");const n=(counts.get(p.event_id)||passes.filter(x=>x.event_id===p.event_id).length)+1;counts.set(p.event_id,n);if(ev.max_attendees!=null&&n>ev.max_attendees)throw new Error("Event capacity reached. No more passes can be issued.");}
    for (const p of newPasses) {
      if (!p.id) p.id = "p-" + Math.random().toString(36).substring(2, 10);
      if (!p.token) p.token = "ZX" + Array.from(crypto.getRandomValues(new Uint8Array(15)), b => b.toString(16).padStart(2, "0")).join("");
      if (!p.tier) p.tier = "Standard";
      if (!p.created_at) p.created_at = new Date().toISOString();
      passes.push(p);
    }
    localStorage.setItem(STORAGE_KEY_PASSES,JSON.stringify(passes));
    return newPasses;
  },

  savePass(pass) {
    const passes = getStorage(STORAGE_KEY_PASSES, []);
    const idx = passes.findIndex(x => x.id === pass.id);
    if (idx !== -1) {
      passes[idx] = { ...passes[idx], ...pass };
      setStorage(STORAGE_KEY_PASSES, passes);
    }
  },

  getScans(eventId) {
    return getStorage(STORAGE_KEY_SCANS, []).filter(s => s.event_id === eventId);
  },

  getPassByToken(token) {
    const passes = getStorage(STORAGE_KEY_PASSES, []);
    const p = passes.find(x => x.token === token);
    if (!p) return null;
    const ev = this.getEvent(p.event_id);
    const scans = getStorage(STORAGE_KEY_SCANS, []).filter(s => s.pass_id === p.id && s.accepted);
    const firstScan = scans[0];
    
    return {
      id: p.id,
      name: p.name,
      contact: p.contact,
      tier: p.tier || "Standard",
      token: p.token,
      checked_in_at: firstScan ? firstScan.scanned_at : null,
      gate: firstScan ? firstScan.gate : null,
      event: ev
    };
  },

  scanToken(code, token, gate, device) {
    const events = this.getEvents();
    const cleanCode = (code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const ev = events.find(e => (e.gate_code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase() === cleanCode);
    if (!ev) return { status: "bad_code" };

    const passes = getStorage(STORAGE_KEY_PASSES, []);
    const p = passes.find(x => x.token === token);
    if (!p) return { status: "unknown" };
    if (p.event_id !== ev.id) return { status: "wrong_event" };
    const closed=localEventClosed(ev);if(closed)return {status:"event_closed",lifecycle:closed};

    const scans = getStorage(STORAGE_KEY_SCANS, []);
    const existing = scans.find(s => s.pass_id === p.id && s.accepted);

    if (existing) {
      scans.push({
        event_id: ev.id,
        pass_id: p.id,
        token,
        gate,
        device,
        scanned_at: new Date().toISOString(),
        accepted: false
      });
      setStorage(STORAGE_KEY_SCANS, scans);
      return {
        status: "dup",
        name: p.name,
        tier: p.tier || "Standard",
        first_at: existing.scanned_at,
        first_gate: existing.gate,
        repeats: scans.filter(s => s.pass_id === p.id && !s.accepted).length,
        same_device: existing.device === device
      };
    }

    const now = new Date().toISOString();
    scans.push({
      event_id: ev.id,
      pass_id: p.id,
      token,
      gate,
      device,
      scanned_at: now,
      accepted: true
    });
    setStorage(STORAGE_KEY_SCANS, scans);
    return {
      status: "ok",
      name: p.name,
      tier: p.tier || "Standard",
      scanned_at: now
    };
  },

  gateStats(code) {
    const cleanCode = (code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const ev = this.getEvents().find(e => (e.gate_code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase() === cleanCode);
    if (!ev) return null;
    const passes = this.getPasses(ev.id);
    const scans = this.getScans(ev.id);
    const checkedInIds = new Set(scans.filter(s => s.accepted).map(s => s.pass_id));
    const checkedInCount = checkedInIds.size;
    const recent = scans.slice(-8).reverse().map(s => {
      const p = passes.find(x => x.id === s.pass_id);
      return {
        id: s.pass_id,
        token: p ? p.token : null,
        name: p ? p.name : "Attendee",
        tier: p ? (p.tier || "Standard") : "Standard",
        scanned_at: s.scanned_at,
        gate: s.gate || null,
        accepted: s.accepted,
        is_first: s.accepted  // first (accepted) scan = green, repeat = red
      };
    });
    return {
      counts: { total: passes.length, checked: checkedInCount, checked_in: checkedInCount },
      recent
    };
  },

  gateJoin(code) {
    const cleanCode = (code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const ev = this.getEvents().find(e => (e.gate_code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase() === cleanCode);
    if (!ev) return null;
    const passes = this.getPasses(ev.id);
    const scans = this.getScans(ev.id);
    const checkedInCount = new Set(scans.filter(s => s.accepted).map(s => s.pass_id)).size;
    return {
      id: ev.id,
      name: ev.name,
      club: ev.club,
      starts_at: ev.starts_at,
      ends_at: ev.ends_at || null,
      lifecycle_mode: ev.lifecycle_mode || "published",
      venue: ev.venue,
      counts: { total: passes.length, checked: checkedInCount, checked_in: checkedInCount }
    };
  },

  findByName(code, query) {
    const cleanCode = (code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const ev = this.getEvents().find(e => (e.gate_code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase() === cleanCode);
    if (!ev) return [];
    const q = (query || "").toLowerCase().trim();
    if (q.length < 2) return [];
    const passes = this.getPasses(ev.id);
    const scans = getStorage(STORAGE_KEY_SCANS, []);
    return passes
      .filter(p => (p.name || "").toLowerCase().includes(q))
      .map(p => {
        const firstScan = scans.find(s => s.pass_id === p.id && s.accepted);
        const contact = p.contact || "";
        const masked = contact.includes("@")
          ? contact.replace(/^(.{2}).*(@.*)$/, "$1\u2022\u2022\u2022$2")
          : contact.replace(/^(.{0})(\d*)(\d{4})$/, (_, a, b, c) => `\u2022\u2022\u2022${c}`);
        return {
          id: p.id,
          name: p.name,
          tier: p.tier || "Standard",
          hint: masked || null,
          checked_in_at: firstScan ? firstScan.scanned_at : null,
          gate: firstScan ? firstScan.gate : null
        };
      });
  },

  admitPass(code, passId, gate, device) {
    const cleanCode=(code||"").replace(/[^a-zA-Z0-9]/g,"").toUpperCase();
    const ev=this.getEvents().find(e=>(e.gate_code||"").replace(/[^a-zA-Z0-9]/g,"").toUpperCase()===cleanCode);
    if(!ev)return {status:"bad_code"};
    const p=this.getPasses(ev.id).find(x=>x.id===passId);
    if(!p)return {status:"unknown"};
    // Both admission methods share the same single-entry logic and repeat logging.
    const result=this.scanToken(code,p.token,gate,device);
    return {...result,gate:result.gate||gate,counts:this.gateStats(code)?.counts};

  }
};
