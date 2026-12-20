// Mail-merge-ready CSV export. No messages are sent by EntryGo.
// ISO dates are unambiguous; event-local date/time is Asia/Kolkata until events
// support their own IANA time zone field.
import { toCsv, isEmail, isPhone } from "./csv.js";

export const BULK_MAIL_COLUMNS = Object.freeze([
  "name","attendee_name","email","phone_number","pass_type","pass_url","pass_link",
  "event_name","event_host","event_date","event_start_time","event_end_date",
  "event_end_time","event_timezone","event_start_iso","event_end_iso",
  "event_location","event_time","venue","organizer_name","event_id","pass_id","check_in_status",
  "email_subject","email_body"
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
export function bulkMailRows({passes,event,scans=new Map(),registrations=new Map(),passLink}) {
  const ev=event||{};
  const eventName=clean(ev.name),host=clean(ev.club),place=clean(ev.venue);
  const start=clean(ev.starts_at),end=clean(ev.ends_at);
  const eventDate=date(start),startTime=time(start),endDate=date(end),endTime=time(end);
  const rows=[BULK_MAIL_COLUMNS];
  for (const p of passes||[]) {
    const {email,phone}=contactDetails(p,registrations.get(p.id));
    const name=clean(p.name),tier=clean(p.tier)||"Standard";
    const link=p.token?clean(passLink(p.token)):"";
    const subject="Your "+eventName+" entry pass";
    const schedule=[eventDate,startTime].filter(Boolean).join(" at ")||"To be announced";
    const mail=[
      "Hello "+(name||"Attendee")+",",
      "",
      "Your entry pass for "+(eventName||"the event")+" is ready.",
      "Pass type: "+tier,
      "Event date and time: "+schedule+" ("+TZ+")",
      ...(end?["Event ends: "+[endDate,endTime].filter(Boolean).join(" at ")+" ("+TZ+")"]:[]),
      "Location: "+(place||"To be announced"),
      ...(host?["Organised by: "+host]:[]),
      "Your personal pass link: "+(link||"Not yet issued"),
      "",
      "Please present the QR code on your pass at the entrance. Do not share this personal link.",
      "Thank you."
    ].join("\n");
    rows.push([
      name,name,email,phone,tier,link,link,eventName,host,eventDate,startTime,endDate,endTime,
      TZ,start,end,place,startTime,place,host,clean(ev.id),clean(p.id),scans.has(p.id)?"Checked in":"Not checked in",subject,mail
    ]);
  }
  return rows;
}
export function bulkMailCsv(options) {return "\uFEFF"+toCsv(bulkMailRows(options));}
