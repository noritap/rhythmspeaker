const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const text=fs.readFileSync(path.join(__dirname,'Code.gs'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'appsscript.json'),'utf8'));
const now=new Date('2030-01-01T15:01:00Z');
const win={start:'2030-01-02',end:'2030-01-09'};
const event=(over={})=>({id:'synthetic-1',summary:'STEP🔰｜60m｜古庄｜OPEN',start:{dateTime:'2030-01-02T09:00:00+09:00'},end:{dateTime:'2030-01-02T10:00:00+09:00'},status:'confirmed',...over});
const publicRow=(over={})=>({id:'session-test',date:'2030-01-02',start:'09:00',end:'10:00',className:'STEP 超初級',instructorName:'古庄里好',publicStatus:'OPEN',...over});
const feed=(rows=[publicRow()],over={})=>({version:'class-reservation-v1.3',sourceMode:'live',dataState:'ready',timezone:'Asia/Tokyo',lastSuccessfulSyncAt:'2030-01-01T15:00:00Z',sessions:rows,...over});
const ctx=vm.createContext({Date,console});vm.runInContext(text,ctx);
const clean=x=>JSON.parse(JSON.stringify(x));
const project=(es,w=win)=>clean(ctx.rsProjection_(es,w));
const legacy=(x,w=win,n=now)=>clean(ctx.rsPublicProjection_(x,w,n));
const compare=(x,y)=>clean(ctx.rsCompare_(x,y));
test('JST window including midnight, exclusive seven-day end',()=>a.deepEqual(clean(ctx.rsWindow_(now)),win));
test('real semantically equivalent title orders and co-teachers match',()=>{
 let r=project([event({summary:'STEP🔰|古庄|60m|OPEN'})]);
 a.deepEqual(r.rows,[{date:'2030-01-02',start:'09:00',end:'10:00',className:'STEP 超初級',instructorName:'古庄里好',publicStatus:'OPEN'}]);
 a.equal(compare(r.rows,legacy(feed()).rows).differentSlots,0);
 a.equal(project([event({summary:'STEP & 振付｜60m｜古庄里好・MiFa-san｜OPEN'})]).rows[0].instructorName,'古庄里好・MiFa-san');
});
test('substitute and CLOSE changes show differences at the same slot',()=>{
 let r=project([event({summary:'STEP🔰｜60m｜丹生｜CLOSE'})]);
 a.equal(compare(r.rows,legacy(feed()).rows).differentSlots,1);
 a.equal(compare(r.rows,legacy(feed()).rows).rows.length,2);
});
test('time moved counts old and new slots',()=>{
 let r=project([event({start:{dateTime:'2030-01-02T11:00:00+09:00'},end:{dateTime:'2030-01-02T12:00:00+09:00'}})]);
 a.equal(compare(r.rows,legacy(feed()).rows).differentSlots,2);
});
test('cancelled by title or API removed; genuine empty is healthy',()=>{
 a.deepEqual(project([event({summary:'STEP🔰｜60m｜古庄｜CANCELLED'}),event({status:'cancelled'})]),{rows:[],excluded:2});
 a.deepEqual(project([]),{rows:[],excluded:0});
 a.equal(compare(project([]).rows,legacy(feed()).rows).differentSlots,1);
});
test('nonstandard unknown, missing teacher, private and tentative fail safely',()=>{
 a.throws(()=>project([event({summary:'Internal notes'})]),/UNKNOWN_TITLE_FORMAT/);
 a.throws(()=>project([event({summary:'Unknown｜60m｜古庄｜OPEN'})]),/UNKNOWN_CLASS/);
 a.throws(()=>project([event({summary:'STEP🔰｜60m｜Unknown｜OPEN'})]),/UNKNOWN_TEACHER/);
 a.throws(()=>project([event({visibility:'private'})]),/PRIVATE_EVENT_PRESENT/);
 a.throws(()=>project([event({visibility:'confidential'})]),/PRIVATE_EVENT_PRESENT/);
 a.throws(()=>project([event({status:'tentative'})]),/UNCONFIRMED_EVENT/);
 a.equal(project([event({summary:'STEP🔰｜60m'})]).rows[0].publicStatus,'INQUIRY_ONLY');
});
test('bad time, duplicate raw identity rejected; no ID/description leak',()=>{
 a.throws(()=>project([event(),event()]),/DUPLICATE_EVENT_ID/);
 a.throws(()=>project([event({start:{dateTime:'2030-01-02T12:00:00'},end:{dateTime:'2030-01-02T13:00:00Z'}})]),/INVALID_TIME/);
 a.throws(()=>project([event({end:{dateTime:'2030-01-03T10:00:00+09:00'}})]),/INVALID_TIME_RANGE/);
 const result=JSON.stringify(project([event({description:'private-example',attendees:['secret'],location:'irrelevant'})]));
 a(!result.includes('synthetic-1')&&!result.includes('private-example')&&!result.includes('secret')&&!result.includes('irrelevant'));
});
test('invalid feed or future timestamp is not a healthy empty; stale is measured',()=>{
 a.throws(()=>legacy(feed([],{dataState:'error'})),/INVALID_PUBLIC_FEED/);
 a.throws(()=>legacy(feed([],{lastSuccessfulSyncAt:'2030-01-01T15:30:00Z'})),/FUTURE_PUBLIC_STAMP/);
 a.equal(legacy(feed([],{lastSuccessfulSyncAt:'2030-01-01T14:00:00Z'})).age,61);
 a.throws(()=>legacy(feed([publicRow(),publicRow()])),/INVALID_PUBLIC_ROW/);
});
test('read-only access, strict owner-only manifest and no settlement fields',()=>{
 a.equal(manifest.webapp.access,'MYSELF');a.equal(manifest.webapp.executeAs,'USER_DEPLOYING');
 a(manifest.oauthScopes.filter(s=>s.includes('calendar')).every(s=>s.endsWith('.readonly')));
 a(!text.includes('RS_SESSION_ID_KEY'));
});
test('live adapter pages, checks exact calendar and fails mismatched identity before events access',()=>{
 let calls=0,eventsCalls=0;
 ctx.PropertiesService={getScriptProperties:()=>({getProperty:()=> 'test-opaque-calendar'})};
 ctx.Calendar={CalendarList:{get:()=>({id:'test-opaque-calendar',summary:'レッスン296',timeZone:'Asia/Tokyo',accessRole:'reader'})},
   Events:{list:(id,p)=>{eventsCalls++;a.equal(id,'test-opaque-calendar');a.equal(p.singleEvents,true);a(!p.fields.includes('description'));
     return ++calls===1?{accessRole:'reader',items:[event()],nextPageToken:'next'}:{accessRole:'reader',items:[event({id:'synthetic-2'})]};}}};
 a.equal(ctx.rsGetCalendar_(win).rows.length,2);a.equal(calls,2);
 ctx.Calendar.CalendarList.get=()=>({id:'different',summary:'レッスン296',timeZone:'Asia/Tokyo',accessRole:'reader'});
 a.throws(()=>ctx.rsGetCalendar_(win),/CALENDAR_IDENTITY_MISMATCH/);a.equal(eventsCalls,2);
});
test('transport failures independently preserve unknown rather than zero',()=>{
 ctx.PropertiesService={getScriptProperties:()=>({getProperty:()=>null})};
 ctx.UrlFetchApp={fetch:()=>{throw new Error('secret: do not return')}};let r=ctx.readComparison();
 a.equal(r.direct.ok,false);a.equal(r.direct.error,'CALENDAR_NOT_CONFIGURED');a.equal(r.legacy.ok,false);a.equal(r.legacy.error,'SOURCE_UNAVAILABLE');a.equal(r.comparison,null);
 a(!JSON.stringify(r).includes('secret'));
});
test('actual data supplied externally, no private source committed', {skip:!process.env.RS_COMPARE_ACTUAL},()=>{
 const input=JSON.parse(fs.readFileSync(process.env.RS_COMPARE_ACTUAL,'utf8'));
 const raw=JSON.parse(fs.readFileSync(process.env.RS_COMPARE_PUBLIC,'utf8'));
 const observed=new Date(process.env.RS_COMPARE_AT);
 const window=clean(ctx.rsWindow_(observed));
 const direct=project(input,window),current=legacy(raw,window,observed);
 const diff=compare(direct.rows,current.rows);
 console.log(JSON.stringify({window,direct:direct.rows.length,legacy:current.rows.length,differentSlots:diff.differentSlots,legacySync:current.stamp,legacyAgeMinutes:current.age,observation:observed.toISOString()}));
 a.equal(diff.differentSlots,0);
});
