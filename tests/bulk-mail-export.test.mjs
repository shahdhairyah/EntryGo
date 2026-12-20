import test from "node:test";
import assert from "node:assert/strict";
import { bulkMailRows, bulkMailCsv, contactDetails, BULK_MAIL_COLUMNS } from "../assets/js/bulk-mail-export.js";
import { parseTable } from "../assets/js/csv.js";

const event={id:"ev-123",name:"EntryGo Annual Summit",club:"EntryGo Club",starts_at:"2026-12-20T12:30:00Z",venue:"Conference Hall, Vadodara"};
const first={id:"p1",name:"Asha Patel",contact:"asha@example.com",tier:"VIP",token:"tok1"};
const second={id:"p2",name:"Ravi Singh",contact:"+919876543210",token:"tok2"};
const options={passes:[first,second],event,registrations:new Map([["p1",{answers:{Email:"asha@example.com",mobile_number:"9876543210"}}]]),passLink:t=>"https://entrygo.live/p/#"+t};
const EXPECTED=["name","email","event_name","event_date","event_time","venue","pass_url","organizer_name"];

test("Bulk-Mail has exactly the eight columns requested in the exact order",()=>{
 const rows=bulkMailRows(options);
 assert.deepEqual(BULK_MAIL_COLUMNS,EXPECTED);
 assert.deepEqual(rows[0],EXPECTED);
 assert.equal(rows.length,3);
 assert.ok(rows.every(row=>row.length===8));
 assert.deepEqual(rows[1],["Asha Patel","asha@example.com","EntryGo Annual Summit","20 Dec 2026","06:00 pm","Conference Hall, Vadodara","https://entrygo.live/p/#tok1","EntryGo Club"]);
});
test("Every placeholder in the organiser email maps to a nonempty export field",()=>{
 const template="{{name}} {{event_name}} {{event_date}} {{event_time}} {{venue}} {{pass_url}} {{organizer_name}}";
 const [headers,values]=bulkMailRows(options);
 const record=Object.fromEntries(headers.map((key,i)=>[key,values[i]]));
 for(const [,key] of template.matchAll(/{{([a-z_]+)}}/g)){assert.ok(Object.hasOwn(record,key),key);assert.ok(record[key],key);}
});
test("Missing participant email remains blank rather than fabricated",()=>{
 const record=bulkMailRows(options)[2];
 assert.equal(record[0],"Ravi Singh");
 assert.equal(record[1],"");
 assert.equal(record[6],"https://entrygo.live/p/#tok2");
});
test("Registration answer email is used if pass contains phone number",()=>{
 const contact=contactDetails({contact:"9876543210"},{answers:{registration_email:"asha@example.com",roll_number:"1234567890"}});
 assert.equal(contact.email,"asha@example.com");
 assert.equal(contact.phone,"9876543210");
});
test("Spreadsheet-safe CSV has exactly eight columns even with newlines and formula-like names",()=>{
 const csv=bulkMailCsv({...options,passes:[{...first,name:'=HYPERLINK("bad")',token:"tok1"}]});
 assert.ok(csv.startsWith("\uFEFF"));
 assert.match(csv,/^\uFEFFname,email,event_name,event_date,event_time,venue,pass_url,organizer_name\r\n/);
 const rows=parseTable(csv);
 assert.equal(rows.length,2);
 assert.ok(rows.every(row=>row.length===8));
 assert.equal(rows[1][0].startsWith("'=HYPERLINK"),true);
 assert.equal(rows[1][6],"https://entrygo.live/p/#tok1");
});

test("Downloaded CSV exposes the exact required pass_url header and keeps missing tokens blank",()=>{
 const [headers,firstRow,missingRow]=parseTable(bulkMailCsv({...options,passes:[first,{...second,token:null}]}));
 assert.deepEqual(headers,EXPECTED);
 const linkColumn=headers.indexOf("pass_url");
 assert.equal(linkColumn,6);
 assert.equal(firstRow[linkColumn],"https://entrygo.live/p/#tok1");
 assert.equal(missingRow[linkColumn],"");
 assert.equal(headers.includes("pass_link"),false);
});
