import test from "node:test";
import assert from "node:assert/strict";
import { bulkMailRows, bulkMailCsv, contactDetails, BULK_MAIL_COLUMNS } from "../assets/js/bulk-mail-export.js";
import { parseTable } from "../assets/js/csv.js";

const event={id:"ev-123",name:"EntryGo Annual Summit",club:"EntryGo Club",starts_at:"2026-12-20T12:30:00Z",ends_at:"2026-12-20T15:30:00Z",venue:"Conference Hall, Vadodara"};
const p1={id:"p1",name:"Asha Patel",contact:"asha@example.com",tier:"HOD & TEACHER",token:"tok1"};
const p2={id:"p2",name:"Ravi Singh",contact:"+919876543210",tier:"Student",token:"tok2"};
const options={passes:[p1,p2],event,scans:new Map([["p1",{}]]),registrations:new Map([["p1",{answers:{Email:"asha@example.com",mobile_number:"9876543210"}}]]),passLink:t=>"https://entrygo.live/p/#"+t};
test("Bulk-Mail includes separate email and phone, pass details, event schedule and venue",()=>{
 const rows=bulkMailRows(options);
 assert.deepEqual(rows[0],BULK_MAIL_COLUMNS);
 assert.equal(rows.length,3);
 const row=Object.fromEntries(rows[0].map((k,i)=>[k,rows[1][i]]));
 assert.equal(row.name,"Asha Patel");
 assert.equal(row.attendee_name,"Asha Patel");
 assert.equal(row.email,"asha@example.com");
 assert.equal(row.phone_number,"9876543210");
 assert.equal(row.pass_type,"HOD & TEACHER");
 assert.equal(row.pass_url,"https://entrygo.live/p/#tok1");
 assert.equal(row.pass_link,row.pass_url);
 assert.equal(row.event_name,event.name);
 assert.equal(row.event_location,event.venue);
 assert.equal(row.event_date,"20 Dec 2026");
 assert.equal(row.event_start_time,"06:00 pm");
 assert.equal(row.event_end_time,"09:00 pm");
 assert.equal(row.event_timezone,"Asia/Kolkata");
 assert.equal(row.event_start_iso,event.starts_at);
 assert.equal(row.check_in_status,"Checked in");
 assert.match(row.email_body,/Conference Hall, Vadodara/);
 assert.match(row.email_body,/https:\/\/entrygo.live\/p\/#tok1/);
});
test("Phone-only attendees are not assigned fabricated emails",()=>{
 const rows=bulkMailRows(options);
 const record=Object.fromEntries(rows[0].map((k,i)=>[k,rows[2][i]]));
 assert.equal(record.email,"");
 assert.equal(record.phone_number,"+919876543210");
 assert.equal(record.check_in_status,"Not checked in");
});
test("Custom form contact fields and existing pass contact are reconciled safely",()=>{
 const result=contactDetails({contact:"support@example.com"},{answers:{participant_phone:"9876543210",additional_email:"attendee@example.com"}});
 assert.deepEqual(result,{email:"attendee@example.com",phone:"9876543210"});
});
test("CSV escapes formula injection, quotes and newlines, includes UTF-8 BOM",()=>{
 const csv=bulkMailCsv({...options,passes:[{...p1,name:'=HYPERLINK("bad")',tier:'VIP, Speaker'}]});
 assert.ok(csv.startsWith("\uFEFF"));
 assert.match(csv,/\uFEFFname,attendee_name,email,phone_number/);
 assert.match(csv,/'=HYPERLINK/);
 const records=parseTable(csv);
 assert.equal(records.length,2);
 assert.equal(records[1][0].startsWith("'=HYPERLINK"),true);
 assert.equal(records[1][4],"VIP, Speaker");
 assert.equal(records[1][5],records[1][6]);
 assert.match(records[1][21],/\n/);
});

test("Numeric roll numbers do not become phone numbers",()=>{
 const details=contactDetails({contact:"roll@example.com"},{answers:{roll_number:"1234567890",enrollment_id:"9876543210"}});
 assert.deepEqual(details,{email:"roll@example.com",phone:""});
});
