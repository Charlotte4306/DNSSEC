const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.LAB_URL||'http://127.0.0.1:18768';
const out=process.env.SIM_ARTIFACTS||'C:/OPERATING_SYSTEM/DNS_Security/output/simulation-screen';
fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1366,height:768}});const errors=[];let posts=0;
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST')posts++;});
 // Browser-only API fixtures: no DNS/HTTP measurement or VPS state mutation.
 await page.route('**/api/**',r=>{
  const endpoint=new URL(r.request().url()).pathname;
  const data=endpoint==='/api/health'?{source:'live',ready:true,services:{}}:endpoint==='/api/state'?{source:'live',busy:false,actual_mode:'normal',revision:'screen-fixture',last_run_id:null}:null;
  return r.fulfill({status:data?200:409,contentType:'application/json',body:JSON.stringify(data||{error:{code:'LAB_BUSY',message:'Browser fixture: lab busy'}})});
 });
 await page.goto(base+'/#/simulation');await page.locator('#simulation-title').waitFor();
 assert(await page.locator('#simulation-view').isVisible());assert(await page.locator('#overview-view').isHidden());assert(await page.locator('#terminal-view').isHidden());
 assert.equal(await page.locator('.simulation-nav').getAttribute('aria-current'),'page');
 await page.locator('#sim3d-lesson-mode').click();await page.locator('[data-scene="4"]').click();
 await page.locator('#sim3d-seek').evaluate(el=>{el.value='950';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.screenshot({path:out+'/desktop.png',fullPage:true});
 await page.locator('.terminal-nav').click();assert(await page.locator('#simulation-view').isHidden());
 await page.locator('#terminal-input').fill('help');await page.locator('#terminal-input').press('Enter');
 await page.locator('.simulation-nav').click();assert.equal(await page.locator('[data-scene="4"]').getAttribute('aria-current'),'step');
 await page.locator('.overview-nav').click();assert(await page.locator('#overview-view').isVisible());assert(await page.locator('#simulation-view').isHidden());
 await page.locator('#simulation-tab').click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.screen),'simulation');
 await page.reload();assert(await page.locator('#simulation-view').isVisible());
 await page.goto(base+'/#simulation-diagram');assert(await page.locator('#simulation-view').isVisible());
 await page.locator('#sim3d-open-evidence').click();assert(await page.locator('#overview-view').isVisible());assert(await page.locator('#evidence').getAttribute('open')!==null);
 await page.locator('.simulation-nav').click();await page.locator('#sim3d-fullscreen').click();await page.locator('#sim3d-to-lab').click();
 await page.waitForFunction(()=>!document.fullscreenElement);assert(await page.locator('#overview-view').isVisible());
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});await page.locator('.simulation-nav').click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile overflow '+width);
  for(const name of ['overview','simulation','terminal'])assert(await page.locator('.'+name+'-nav').isVisible(),'mobile navigation '+name);
 }
 await page.screenshot({path:out+'/mobile.png',fullPage:true});
 assert.equal(posts,0,'navigation, help, lesson controls never POST');
 await page.locator('#sim3d-live-mode').click();await page.locator('.overview-nav').click();
 await page.evaluate(()=>{
  dispatchEvent(new CustomEvent('dnssec:run-start',{detail:{action:'baseline'}}));
  const common={run_id:'screen-fixture-run',timestamp:new Date().toISOString(),replayed:true};
  dispatchEvent(new CustomEvent('dnssec:event',{detail:{...common,sequence:1,kind:'dns.response',branch:'secure',data:{rcode:'NOERROR',ad:true,answers:['172.30.53.80']}}}));
 });
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.screen),'overview','run event does not navigate away from overview');
 await page.locator('.simulation-nav').click();assert.equal(await page.locator('#sim3d').getAttribute('data-run-id'),'screen-fixture-run');
 assert.match(await page.locator('#sim3d-live-secure [data-field=ad]').textContent(),/^1/);
 await page.waitForFunction(()=>!document.querySelector('#sim3d-run-live').disabled);
 await page.locator('#sim3d-run-live').click();
 await page.waitForFunction(()=>document.querySelector('#sim3d').dataset.liveStatus==='request-error');
 assert.equal(posts,1,'3D delegates one POST to shared job controller');
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.screen),'simulation');
 assert.match(await page.locator('#sim3d-live-error').textContent(),/Browser fixture/);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({result:'PASS',checks:['three-independent-screens','direct-link','legacy-link','reload','preserve-lesson','overview-results-retained','terminal-help','evidence-return','fullscreen-return','mobile-320-390','no-navigation-POST'],screenshots:out}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
