/* Owner-only shadow comparison. NOT a booking or settlement API. */
const RS_ZONE = 'Asia/Tokyo';
const RS_EXPECTED_CALENDAR = 'レッスン296';
const RS_PUBLIC_URL = 'https://noritap.github.io/rhythmspeaker/data/class-sessions.public.json';
const RS_CLASS_NAMES = Object.freeze({
  'STEP🔰':'STEP 超初級','STEP 超初級':'STEP 超初級','STEP':'STEP',
  'STEP & 振付':'STEP & 振付','STEP🟡':'STEP🟡','TAP':'TAP',
  'TAP初級':'TAP初級','TAP応用🔵':'TAP応用🔵','STRETCH':'STRETCH',
  'ISOLATION':'ISOLATION','BAR':'BAR','BAR METHOD':'BAR METHOD','HIIT':'HIIT'
});
const RS_TEACHER_NAMES = Object.freeze({
  '古庄':'古庄里好','古庄里好':'古庄里好','本間':'本間茂樹','本間茂樹':'本間茂樹',
  '丹生':'丹生良彬','丹生良彬':'丹生良彬','奥平':'奥平崇史','奥平崇史':'奥平崇史',
  'MiFa':'MiFa-san','MiFa-san':'MiFa-san','さささ':'さささ','かっつん':'かっつん'
});

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Rhythm Speaker | 日程直読の比較')
    .addMetaTag('viewport','width=device-width, initial-scale=1');
}
function rsFail_(code) { throw new Error(code); }
function rsOwn_(obj,key) { return Object.prototype.hasOwnProperty.call(obj,key); }
function rsTeacher_(raw) {
  if (typeof raw !== 'string') rsFail_('UNKNOWN_TEACHER');
  if(raw === 'スタジオに確認') return raw;
  const names=raw.split('・').map(x=>x.trim());
  if(names.some(n=>!rsOwn_(RS_TEACHER_NAMES,n))) rsFail_('UNKNOWN_TEACHER');
  return names.map(n=>RS_TEACHER_NAMES[n]).join('・');
}
function rsClass_(raw) {
  if(typeof raw !== 'string' || !rsOwn_(RS_CLASS_NAMES,raw)) rsFail_('UNKNOWN_CLASS');
  return RS_CLASS_NAMES[raw];
}
function rsLocal_(iso) {
  if(typeof iso !== 'string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(iso)) rsFail_('INVALID_TIME');
  const time=Date.parse(iso);
  if(!Number.isFinite(time)) rsFail_('INVALID_TIME');
  const jst=new Date(time+9*3600000).toISOString();
  return {date:jst.slice(0,10),time:jst.slice(11,16),ms:time};
}
function rsWindow_(now) {
  const day=new Date(now.getTime()+9*3600000).toISOString().slice(0,10);
  return {start:day,end:new Date(Date.parse(day+'T00:00:00Z')+7*86400000).toISOString().slice(0,10)};
}
function rsTimeValid_(s) { return typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s); }
function rsDateValid_(s) { return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s+'T00:00:00Z')) && new Date(Date.parse(s+'T00:00:00Z')).toISOString().slice(0,10)===s; }
function rsOrder_(a,b) { return rsKey_(a).localeCompare(rsKey_(b),'en'); }
function rsKey_(r) { return JSON.stringify([r.date,r.start,r.end,r.className,r.instructorName,r.publicStatus]); }

// A deliberately stricter preview allowlist. Unknown, private and tentative rows
// fail the whole direct observation rather than leaking titles or hiding a lesson.
function rsProjection_(events,window) {
  if(!Array.isArray(events)) rsFail_('INVALID_CALENDAR_RESULT');
  const rows=[]; let excluded=0;
  const seen=new Set();
  for(const e of events) {
    if(!e || typeof e !== 'object') rsFail_('INVALID_CALENDAR_EVENT');
    if(e.status==='cancelled'){excluded++;continue;}
    if(['private','confidential'].includes(e.visibility)) rsFail_('PRIVATE_EVENT_PRESENT');
    if(e.status!=='confirmed') rsFail_('UNCONFIRMED_EVENT');
    if(typeof e.summary!=='string'||e.summary.length>180||/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|https?:\/\//i.test(e.summary)) rsFail_('INVALID_TITLE');
    if(/(?:^|[|｜\s])CANCELLED\s*$/i.test(e.summary)){excluded++;continue;}
    const p=e.summary.split(/[|｜]/).map(x=>x.trim());
    const status=/^CLOSE$/i.test(p[p.length-1])?'CLOSE':'OPEN';
    if(/^(OPEN|CLOSE)$/i.test(p[p.length-1]))p.pop();
    const duration=/^\d{2,3}\s*m$/i;
    let name,teacher,admission=status;
    if(p.length===3 && Number(duration.test(p[1]))+Number(duration.test(p[2]))===1){
      name=p[0];teacher=rsTeacher_(duration.test(p[1])?p[2]:p[1]);
    }else if(p.length===2 && duration.test(p[1])){
      name=p[0];teacher='スタジオに確認';admission='INQUIRY_ONLY';
    }else rsFail_('UNKNOWN_TITLE_FORMAT');
    const start=rsLocal_(e.start?.dateTime),end=rsLocal_(e.end?.dateTime);
    if(start.date!==end.date||end.ms<=start.ms)rsFail_('INVALID_TIME_RANGE');
    if(start.date<window.start||start.date>=window.end)continue;
    // Real Google responses always include event IDs. Test connector input may omit
    // IDs but no opaque production ID is emitted or inferred from time/title.
    if(e.id){if(seen.has(e.id))rsFail_('DUPLICATE_EVENT_ID');seen.add(e.id);}
    rows.push({date:start.date,start:start.time,end:end.time,className:rsClass_(name),instructorName:teacher,publicStatus:admission});
  }
  return {rows:rows.sort(rsOrder_),excluded};
}
function rsPublicProjection_(data,window,now) {
  if(!data||data.version!=='class-reservation-v1.3'||data.sourceMode!=='live'||data.dataState!=='ready'||data.timezone!==RS_ZONE||!Array.isArray(data.sessions))rsFail_('INVALID_PUBLIC_FEED');
  const stamp=data.lastSuccessfulSyncAt;
  const observed=rsLocal_(stamp);
  const age=Math.floor((now.getTime()-observed.ms)/60000);
  if(age < -1)rsFail_('FUTURE_PUBLIC_STAMP');
  const seen=new Set();
  const rows=[];
  for(const e of data.sessions){
    if(!e||!rsDateValid_(e.date))rsFail_('INVALID_PUBLIC_ROW');
    if(e.date<window.start||e.date>=window.end)continue;
    if(!rsTimeValid_(e.start)||!rsTimeValid_(e.end)||e.end<=e.start||!['OPEN','CLOSE','INQUIRY_ONLY','CANCELLED'].includes(e.publicStatus)||typeof e.id!=='string'||seen.has(e.id))rsFail_('INVALID_PUBLIC_ROW');
    seen.add(e.id);
    rows.push({date:e.date,start:e.start,end:e.end,className:rsClass_(e.className),instructorName:rsTeacher_(e.instructorName),publicStatus:e.publicStatus});
  }
  return {rows:rows.sort(rsOrder_),stamp,age};
}
function rsCompare_(direct,legacy){
  const cells=new Map();
  const add=(r,side)=>{
    const k=rsKey_(r);
    if(!cells.has(k))cells.set(k,{lesson:r,direct:0,legacy:0});
    cells.get(k)[side]++;
  };
  direct.forEach(r=>add(r,'direct'));
  legacy.forEach(r=>add(r,'legacy'));
  const diff=[...cells.values()].filter(x=>x.direct!==x.legacy).sort((a,b)=>rsOrder_(a.lesson,b.lesson));
  return {differentSlots:new Set(diff.map(x=>x.lesson.date+' '+x.lesson.start)).size,rows:diff};
}
function rsGetCalendar_(window){
  const configured=PropertiesService.getScriptProperties().getProperty('RS_LESSON_CALENDAR_ID');
  if(!configured)rsFail_('CALENDAR_NOT_CONFIGURED');
  const c=Calendar.CalendarList.get(configured);
  if(c.id!==configured||(c.summaryOverride||c.summary)!==RS_EXPECTED_CALENDAR||c.timeZone!==RS_ZONE||!['reader','writer','owner'].includes(c.accessRole))rsFail_('CALENDAR_IDENTITY_MISMATCH');
  let items=[],pageToken,seen=new Set();
  do{
    const request={singleEvents:true,showDeleted:false,orderBy:'startTime',timeZone:RS_ZONE,
      timeMin:window.start+'T00:00:00+09:00',timeMax:window.end+'T00:00:00+09:00',maxResults:250,
      fields:'accessRole,nextPageToken,items(id,summary,status,visibility,start(dateTime,date),end(dateTime,date))'};
    if(pageToken)request.pageToken=pageToken;
    const page=Calendar.Events.list(configured,request);
    if(!['reader','writer','owner'].includes(page.accessRole)||!Array.isArray(page.items))rsFail_('INVALID_CALENDAR_RESULT');
    items=items.concat(page.items);
    pageToken=page.nextPageToken;
    if(pageToken){if(seen.has(pageToken)||seen.size>=20)rsFail_('PAGINATION_ERROR');seen.add(pageToken);}
  }while(pageToken);
  return rsProjection_(items,window);
}
function rsGetLegacy_(window,now){
  const r=UrlFetchApp.fetch(RS_PUBLIC_URL+'?rs_preview='+now.getTime(),{
    method:'get',headers:{'Cache-Control':'no-cache'},muteHttpExceptions:true,followRedirects:false
  });
  if(r.getResponseCode()!==200)rsFail_('PUBLIC_HTTP_ERROR');
  return rsPublicProjection_(JSON.parse(r.getContentText()),window,now);
}
const RS_SAFE_ERRORS = new Set(['CALENDAR_NOT_CONFIGURED','CALENDAR_IDENTITY_MISMATCH','INVALID_CALENDAR_RESULT','INVALID_CALENDAR_EVENT','PRIVATE_EVENT_PRESENT','UNCONFIRMED_EVENT','INVALID_TITLE','UNKNOWN_TITLE_FORMAT','UNKNOWN_TEACHER','UNKNOWN_CLASS','INVALID_TIME','INVALID_TIME_RANGE','DUPLICATE_EVENT_ID','PAGINATION_ERROR','INVALID_PUBLIC_FEED','FUTURE_PUBLIC_STAMP','INVALID_PUBLIC_ROW','PUBLIC_HTTP_ERROR']);
function rsError_(e){return RS_SAFE_ERRORS.has(e?.message)?e.message:'SOURCE_UNAVAILABLE';}
function readComparison(){
  const start=new Date(),window=rsWindow_(start);let direct,legacy;
  try{const p=rsGetCalendar_(window);direct={ok:true,observedAt:new Date().toISOString(),rows:p.rows,excluded:p.excluded};}
  catch(e){direct={ok:false,error:rsError_(e)};}
  try{const p=rsGetLegacy_(window,new Date());legacy={ok:true,observedAt:new Date().toISOString(),rows:p.rows,stamp:p.stamp,age:p.age};}
  catch(e){legacy={ok:false,error:rsError_(e)};}
  return {window,direct,legacy,comparison:direct.ok&&legacy.ok?rsCompare_(direct.rows,legacy.rows):null,
    checkedAt:new Date().toISOString(),elapsedMs:Date.now()-start.getTime()};
}
