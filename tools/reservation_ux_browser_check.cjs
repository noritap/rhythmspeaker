'use strict';
// Isolated browser fixtures only. No Calendar/DB writes or real message sending.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.RESERVATION_BASE_URL||'http://127.0.0.1:8020/';
const evidence='ux-evidence/reservation-v3';fs.mkdirSync(evidence,{recursive:true});
const source=JSON.parse(fs.readFileSync('data/class-sessions.public.json','utf8'));
function fixture(){const v=structuredClone(source);v.lastSuccessfulSyncAt='2026-11-02T08:18:40+09:00';v.dataState='ready';v.sessions=v.sessions.slice(0,2).map((s,i)=>({...s,id:'session-ux-fixture-'+i,date:'2026-11-02',start:i?'14:00':'12:30',end:i?'15:00':'13:30',publicStatus:'OPEN',bookingCountStatus:'unknown',confirmedBookingCount:null,bookingCountSource:null}));return v;}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});const report={widths:[],scenarios:[],errors:[]};
 try{
  if(process.env.RESERVATION_BEFORE_URL){
   const before=await browser.newPage({viewport:{width:390,height:740}});await before.clock.install({time:new Date('2026-11-02T08:35:00+09:00')});
   await before.route('**/data/class-sessions.public.json*',r=>r.fulfill({json:fixture()}));
   await before.goto(process.env.RESERVATION_BEFORE_URL+'schedule/');await before.locator('[data-cf-detail]').first().click();
   await before.screenshot({path:`${evidence}/before-detail-390.png`});await before.locator('#cf-join-apply').click();await before.screenshot({path:`${evidence}/before-compose-390.png`});await before.close();
  }
  for(const width of [320,375,390,430,768,1440]){
   const context=await browser.newContext({viewport:{width,height:740},permissions:['clipboard-read','clipboard-write']});
   const page=await context.newPage();let payload=fixture(),fail=false,requests=0,hold=false,release;
   page.on('pageerror',e=>report.errors.push(e.message));
   await page.clock.install({time:new Date('2026-11-02T08:35:00+09:00')});
   await page.route('**/data/class-sessions.public.json*',async r=>{requests++;if(hold)await new Promise(resolve=>release=resolve);if(fail)return r.abort();await r.fulfill({json:payload});});
   const contactRequests=[];await context.route('https://lin.ee/**',r=>{contactRequests.push(r.request().url());return r.abort();});
   await page.goto(base+'schedule/');await page.locator('[data-cf-detail]').first().waitFor();
   if (width === 320) {
     const trialLink = page.getByRole('link', {name: '初回体験を申し込む →', exact: true});
     await trialLink.scrollIntoViewIfNeeded();
     assert(await trialLink.evaluate(link => {
       const {x, y, width, height} = link.getBoundingClientRect();
       const center = document.elementFromPoint(x + width / 2, y + height / 2);
       return link.getClientRects().length === 1 && link.contains(center);
     }), 'trial link has one clickable area at 320px');
     assert(await page.locator('html').evaluate(html => html.scrollWidth <= html.clientWidth), 'schedule overflows at 320px');

     await trialLink.click();
     await page.waitForURL(new URL('trial/apply/', base).href);
     await page.goBack();
     await trialLink.press('Enter');
     await page.waitForURL(new URL('trial/apply/', base).href);
     await page.goBack();
     await page.locator('[data-cf-detail]').first().waitFor();
     report.scenarios.push('320px trial link opens the form from its center and with Enter');
   }
   if(width===390){
     // Calendar-only primary journey, alternate enquiry and rolling two-month limits.
     assert.equal(await page.locator('#cf-content + .cf-offer').count(), 1,
       'scheduled classes precede the alternative enquiry');
     assert.equal(await page.locator('[data-cf-mode="join"]').isHidden(),true);
     assert.equal(await page.locator('[data-cf-mode="request"]').isVisible(),true);
     assert.equal(await page.locator('#cf-prev').isDisabled(),true);
     assert.equal(await page.locator('[data-cf-date="2026-11-01"]').isDisabled(),true);
     assert.equal(await page.locator('[data-cf-date="2026-11-02"]').isEnabled(),true);
     await page.locator('[data-cf-mode="request"]').click();
     await page.locator('#cf-request-date').waitFor();
     assert.equal(await page.locator('.cf-offer + #cf-content').count(), 1,
       'the return link precedes the enquiry form');
     assert.equal(await page.locator('[data-cf-mode="request"]').isHidden(),true);
     await page.locator('[data-cf-mode="join"]').click();
     await page.locator('#cf-calendar').waitFor();
     await page.locator('#cf-next').click();
     assert.match(await page.locator('#cf-month').innerText(),/2026年 12月/);
     await page.locator('#cf-next').click();
     assert.match(await page.locator('#cf-month').innerText(),/2027年 1月/);
     assert.equal(await page.locator('#cf-next').isDisabled(),true);
     assert.equal(await page.locator('[data-cf-date="2027-01-03"]').isDisabled(),true);
     await page.locator('#cf-clear-date').click();
     assert.match(await page.locator('#cf-month').innerText(),/2026年 11月/);
     // A day without scheduled lessons still offers a contextual class request,
     // but does not advertise the studio as available or guarantee a booking.
     await page.locator('[data-cf-date="2026-11-03"]').click();
     assert(await page.locator('#cf-day-invite').isVisible());
     await page.locator('#cf-request-day').click();
     assert.equal(await page.locator('#cf-request-date').inputValue(),'2026-11-03');
     assert.match(await page.locator('#cf-request-title').innerText(),/空き時間にレッスンを希望する/);
     await page.locator('#cf-request-start').fill('10:00');
     await page.locator('#cf-request-form button[type="submit"]').click();
     assert.match(await page.locator('#cf-message').inputValue(),/2026-11-03 10:00/);
     assert.match(await page.locator('#cf-request-form').innerText(),/予約は確定しません/);
     await page.locator('[data-cf-mode="join"]').click();
     await page.locator('#cf-clear-date').click();
     await page.locator('[data-cf-detail]').first().waitFor();
   }
   assert(await page.locator('#cf-refresh').isHidden(),'normal retry must be hidden');assert.equal(await page.locator('img').evaluateAll(es=>es.filter(e=>e.complete&&e.naturalWidth===0).length),0,'preview image failure');
   await page.locator('[data-cf-detail]').first().click();await page.locator('#cf-join-apply').waitFor();
   assert.equal(await page.locator('#detail a[href$="classes/"]').count(),0,'no forced class-page departure');
   await page.getByText('このクラスについて詳しく',{exact:true}).click();
   assert(await page.locator('#detail').innerText().then(t=>t.includes('料金・参加方法')));
   await page.screenshot({path:`${evidence}/detail-${width}.png`});
   await page.locator('#cf-join-apply').click();
   const generated=await page.locator('#cf-message').inputValue();assert(generated.includes('session-ux-fixture-0'));
   const edited=generated+'\n参加経験について相談したいです。';await page.locator('#cf-message').fill(edited);
   await page.locator('#cf-back-detail').click();await page.locator('#cf-join-apply').click();assert.equal(await page.locator('#cf-message').inputValue(),edited);
   await page.goBack();await page.locator('#cf-join-apply').waitFor();await page.goForward();await page.locator('#cf-message').waitFor();assert.equal(await page.locator('#cf-message').inputValue(),edited);
   assert(!page.url().includes('相談'),'draft must not enter URL');
   await page.locator('#cf-copy').click();await page.getByText('コピーしました。次は公式LINEに貼り付けて送信してください。',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),edited);
   assert((await page.locator('#cf-line').getAttribute('class')).includes('primary'));
   const mail=new URL(await page.locator('#cf-mail').getAttribute('href'));assert.equal(mail.searchParams.get('body'),edited);
   await page.screenshot({path:`${evidence}/compose-${width}.png`});
   // Layout/focus: modal fits even at 320px; all controls remain scroll reachable.
   assert(await page.locator('html').evaluate(e=>e.scrollWidth<=e.clientWidth),width+' page overflow');
   assert(await page.locator('#detail').evaluate(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight+1&&e.scrollWidth<=e.clientWidth+1;}),width+' modal bounds');
   await page.locator('#cf-line').scrollIntoViewIfNeeded();assert(await page.locator('#cf-line').isVisible());
   await page.keyboard.press('Escape');assert(!(await page.locator('#detail').isVisible()));
   await page.waitForFunction(()=>document.activeElement?.dataset.cfDetail==='session-ux-fixture-0');
   await page.locator('[data-cf-detail]').first().click();await page.locator('#cf-join-apply').click();assert.equal(await page.locator('#cf-message').inputValue(),edited);
   await page.locator('#cf-change-class').click();await page.locator('[data-cf-detail]').nth(1).click();await page.locator('#cf-join-apply').click();
   const other=await page.locator('#cf-message').inputValue();assert(other.includes('session-ux-fixture-1'));assert(!other.includes('session-ux-fixture-0'));assert(!other.includes('参加経験について相談'));
   if(width===390){
    // Observe the outbound navigation intent without contacting LINE or sending.
    const popupPromise=page.waitForEvent('popup');await page.locator('#cf-line').click();const popup=await popupPromise;await popup.close();assert.equal(contactRequests[0],'https://lin.ee/zC5YLe7');
    assert((await page.locator('#cf-handoff-status').innerText()).includes('予約はまだ確定していません'));
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const accessibility=await page.evaluate(async()=>{const r=await axe.run('#detail',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}});return r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}));});
    assert.deepEqual(accessibility,[],'modal WCAG automated checks');
    await page.setViewportSize({width:390,height:430});await page.locator('#cf-message').focus();await page.locator('#cf-message').scrollIntoViewIfNeeded();assert(await page.locator('#detail').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1));await page.setViewportSize({width:390,height:740});
    // Denied clipboard never reports success; normal LINE remains available.
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(Error('denied'))}}));
    await page.locator('#cf-copy').click();assert((await page.locator('#cf-copy-status').innerText()).includes('手動でコピー'));
    assert(await page.locator('#cf-line').isVisible());
    // Revalidation preserves dirty drafts and blocks a changed status.
    const keep=other+'\n保持テスト';await page.locator('#cf-message').fill(keep);
    payload.sessions[1].publicStatus='CLOSE';
    await page.evaluate(()=>cfRefreshPublished(true));await page.locator('[data-flow="UNAVAILABLE"]').waitFor();
    assert.equal(await page.locator('#cf-message').inputValue(),keep);assert.equal(await page.locator('#cf-copy').count(),0);
    assert((await page.locator('#detail').innerText()).includes('追加申し込みは受け付けていません'));
    // Reopen -> same draft when the status is restored; dates unchanged.
    payload.sessions[1].publicStatus='OPEN';await page.locator('#cf-retry-selection').click();await page.locator('#cf-copy').waitFor();assert.equal(await page.locator('#cf-message').inputValue(),keep);
    // Successful same-data refresh must not replace the textarea / cursor.
    await page.locator('#cf-message').focus();await page.evaluate(()=>{document.querySelector('#cf-message').setSelectionRange(4,4)});await page.evaluate(()=>cfRefreshPublished(true));assert.equal(await page.locator('#cf-message').inputValue(),keep);assert.equal(await page.locator('#cf-message').evaluate(e=>e.selectionStart),4);
    // Calendar metadata changes require explicit regeneration, never silently rewrite.
    payload.sessions[1].start='16:00';payload.sessions[1].end='17:00';await page.evaluate(()=>cfRefreshPublished(true));await page.locator('[data-flow="UNAVAILABLE"]').waitFor();assert.equal(await page.locator('#cf-message').inputValue(),keep);
    page.once('dialog',d=>d.accept());await page.locator('#cf-review-updated').click();await page.locator('#cf-join-apply').click();assert((await page.locator('#cf-message').inputValue()).includes('16:00'));assert(!(await page.locator('#cf-message').inputValue()).includes('保持テスト'));
    for(const state of ['CANCELLED','INQUIRY_ONLY']){payload.sessions[1].publicStatus=state;await page.evaluate(()=>cfRefreshPublished(true));assert(await page.locator('[data-flow="UNAVAILABLE"]').isVisible());payload.sessions[1].publicStatus='OPEN';await page.locator('#cf-retry-selection').click();await page.locator('#cf-copy').waitFor();}
    payload.sessions[1].bookingCountStatus='known';payload.sessions[1].bookingCountSource='fixture';payload.sessions[1].confirmedBookingCount=payload.sessions[1].capacity;await page.evaluate(()=>cfRefreshPublished(true));assert(await page.locator('[data-flow="UNAVAILABLE"]').isVisible());payload=fixture();await page.locator('#cf-retry-selection').click();
    // Fresh direct URL, missing class, missed-daily-sync (>30h), network failure.
    await page.goto(base+'schedule/?class=session-ux-fixture-0&step=apply');await page.locator('#cf-message').waitFor();assert.equal(await page.locator('#cf-back-detail').count(),1);
    payload.sessions=[];await page.evaluate(()=>cfRefreshPublished(true));assert(await page.locator('[data-flow="UNAVAILABLE"]').isVisible());
    payload=fixture();payload.lastSuccessfulSyncAt='2026-10-31T00:00:00+09:00';await page.locator('#cf-retry-selection').click();assert(await page.locator('[data-flow="UNAVAILABLE"]').isVisible());
    payload=fixture();await page.locator('#cf-retry-selection').click();await page.locator('#cf-message').waitFor();fail=true;await page.evaluate(()=>cfRefreshPublished(true));assert(await page.locator('[data-flow="UNAVAILABLE"]').isVisible());assert(await page.getByRole('link',{name:'スタジオ公式LINEで相談する ↗'}).isVisible());
    fail=false;await page.locator('#cf-retry-selection').click();await page.locator('#cf-copy').waitFor();
    // A second click must not escape while first-click revalidation is pending.
    await page.clock.fastForward(61_000);hold=true;payload.sessions[0].publicStatus='CLOSE';const attemptsBefore=contactRequests.length;
    await page.locator('#cf-line').click();await page.waitForTimeout(100);await page.locator('#cf-line').click();
    assert.equal(contactRequests.length,attemptsBefore,'pending revalidation blocks a second handoff click');hold=false;release?.();await page.locator('[data-flow="UNAVAILABLE"]').waitFor();
    payload.sessions[0].publicStatus='OPEN';await page.locator('#cf-retry-selection').click();await page.locator('#cf-copy').waitFor();
    // Single-flight and hourly budget, including forced retries.
    const countBefore=requests;hold=true;const pending=page.evaluate(()=>Promise.all([cfRefreshPublished(true),cfRefreshPublished(true)]));await page.waitForTimeout(100);hold=false;release?.();await pending;assert.equal(requests,countBefore+1);
    const beforeBurst=requests,used=await page.evaluate(()=>cfChecks.length);await page.evaluate(async()=>{for(let i=0;i<30;i++)await cfRefreshPublished(true)});assert.equal(requests-beforeBurst,20-used,'refresh budget must cap per-hour attempts in the current document');const capped=requests;await page.evaluate(()=>cfRefreshPublished(true));assert.equal(requests,capped);
    assert(await page.getByRole('link',{name:'スタジオ公式LINEで相談する ↗'}).isVisible(),'budget exhaustion offers a usable direct consultation route');
    assert.equal(await page.locator('#cf-line').count(),0,'normal handoff does not loop on exhausted budget');
    report.scenarios.push('pending double-click blocked; exhausted budget offers consultation; baseline clock fixed');
    report.scenarios.push('A–N: draft/history/class isolation/copy failure/metadata change/CLOSE/CANCELLED/INQUIRY_ONLY/full/disappearance/stale/network/single-flight/budget');
   }
   report.widths.push({width,status:'PASS'});await context.close();
  }
  assert.equal(report.errors.length,0);fs.writeFileSync(`${evidence}/report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
