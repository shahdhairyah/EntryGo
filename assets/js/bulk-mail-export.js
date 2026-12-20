// Mail-merge-ready CSV export. No messages are sent by EntryGo.
// ISO dates are unambiguous; event-local date/time is Asia/Kolkata until events
// support their own IANA time zone field.
import { toCsv, isEmail, isPhone } from "./csv.js";

export const BULK_MAIL_COLUMNS = Object.freeze([
  "name","email","event_name","event_date","event_time","venue","pass_link","organizer_name"
]);

const TZ = "Asia/Kolkata";
const clean = value => String(value ?? "").trim();
const fmt = (iso, options) => {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  return new Intl.DateTimeFormat("en-IN",{timeZone:TZ,...options}).format(new Date(iso));
};
const date = iso => fmt(iso,{day:"2-digit",month:"short",year:"numeric"});
const time = iso => fmt(iso,{hour:"2-digit",minute:"2-digit",hour12:true});
const validEmail = value => isEmail(clean(value));
const validPhone = value => isPhone(clean(value));

export function contactDetails(pass, registration = null) {
  const values = [pass?.contact,registration?.contact];
  const answers = registration?.answers;
  let email="",phone="";
  // Typed registration answers can have both contact channels; prefer explicit fields.
  if (answers && typeof answers === "object" && !Array.isArray(answers)) {
    for (const [key,value] of Object.entries(answers)) {
      if (typeof value !== "string") continue;
      const normalized=key.toLowerCase().replace(/[^a-z0-9]/g,"");
      const v=clean(value);
      if (!email && /email|mailaddress/.test(normalized) && validEmail(v)) email=v;
      if (!phone && /phone|mobile|whatsapp|contactnumber|mobileno|phoneno/.test(normalized) && validPhone(v)) phone=v;
    }
    // If a custom question has an unusual name, still recover valid contacts.
    for (const value of Object.values(answers)) {
      if (typeof value!=="string") continue;
      const v=clean(value);
      if (!email && validEmail(v)) email=v;
      // Do not treat numeric roll numbers or enrollment IDs as phone numbers.
    }
  }
  for (const item of values) {
    const v=clean(item);
    if (!email && validEmail(v)) email=v;
    if (!phone && validPhone(v)) phone=v;
  }
  return {email,phone};
}
// Exactly eight mail-merge fields, matching the confirmation email placeholders.
// Keep the existing operational CSV as a separate export in organiser.js.
export function bulkMailRows({passes,event,registrations=new Map(),passLink}) {
  const ev=event||{};
  const eventName=clean(ev.name),organizer=clean(ev.club),venue=clean(ev.venue);
  const eventDate=date(ev.starts_at),eventTime=time(ev.starts_at);
  const rows=[BULK_MAIL_COLUMNS];
  for(const pass of passes||[]){
    const {email}=contactDetails(pass,registrations.get(pass.id));
    rows.push([
      clean(pass.name),email,eventName,eventDate,eventTime,venue,
      pass.token&&typeof passLink==="function"?clean(passLink(pass.token)):"",organizer
    ]);
  }
  return rows;
}
export function bulkMailCsv(options){return "\\uFEFF"+toCsv(bulkMailRows(options));}
