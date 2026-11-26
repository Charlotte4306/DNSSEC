const {chromium}=require('playwright');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const base=process.env.LAB_URL||'http://127.0.0.1:18767',out=process.env.SIM_ARTIFACTS||path.join(require('node:os').tmpdir(),'dnssec-live-3d');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1366,height:768}});page.setDefaultTimeout(20000);const errors=[];let jobPosts=0;
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/jobs'))jobPosts++;});
 await page.addInitScript(()=>{
  window.livePulseHistory=[];
  addEventListener('DOMContentLoaded',()=>{const target=document.querySelector('#sim3d-packets');new MutationObserver(()=>{if(target.dataset.route){const row={route:target.dataset.route,sequence:Number(target.dataset.eventSequence)};if(!window.livePulseHistory.some(x=>x.sequence===row.sequence))window.livePulseHistory.push(row);}}).observe(target,{attributes:true,attributeFilter:['data-route','data-event-sequence']});});
 });
 await page.goto(base+'/#lab');await page.waitForFunction(()=>!document.querySelector('#run').disabled);
 assert.equal(await page.locator('#sim3d').getAttribute('data-view-mode'),'live');
 async function run(action,inside){
  const before=jobPosts;
  if(inside){await page.locator('#sim3d-scenario').selectOption(action);await page.locator('#sim3d-run-live').click();}
  else{await page.locator(`input[name=scenario][value=${action}]`).check();await page.locator('#run').click();assert.equal(await page.evaluate(()=>document.documentElement.dataset.screen),'overview');await page.locator('.simulation-nav').click();}
  await page.waitForFunction(()=>!document.querySelector('#simulation-diagram').hidden);
  await page.waitForFunction(()=>{const root=document.querySelector('#sim3d');try{const result=JSON.parse(document.querySelector('#json').textContent);return root.dataset.liveStatus==='completed'&&root.dataset.runId===result.run_id&&document.querySelector('#sim3d-replay-live').disabled===false;}catch{return false;}},null,{timeout:130000});
  const data=JSON.parse(await page.locator('#json').textContent());assert.equal(jobPosts,before+1,'one click sends exactly one job');
  assert.equal(await page.locator('#sim3d').getAttribute('data-run-id'),data.run_id);
  for(const branch of ['plain','secure']){
    assert.equal(await page.locator(`#sim3d-live-${branch} [data-field=dns]`).textContent(),data.results[branch].dns.rcode);
    if(data.results[branch].http.connected_ip)assert.equal(await page.locator(`#sim3d-live-${branch} [data-field=connected]`).textContent(),data.results[branch].http.connected_ip);
  }
  console.log('PASS 3D live '+action+' '+data.run_id);return data;
 }
 const baseline=await run('baseline',false);assert(baseline.results.secure.dns.ad);
 assert.match(await page.locator('#sim3d-live-secure [data-field=ad]').textContent(),/^1/);
 assert.match(await page.locator('#sim3d-live-secure [data-field=evidence]').textContent(),/Access log/);
 let disconnected=false;await page.route('**/api/jobs/*?after=*',r=>{if(!disconnected){disconnected=true;return r.abort();}return r.continue();});
 await page.evaluate(()=>window.livePulseHistory=[]);const attack=await run('attack',true);await page.unroute('**/api/jobs/*?after=*');assert(disconnected);
 assert.equal(attack.results.secure.http.attempted,false);assert.match(await page.locator('#sim3d-live-secure [data-field=http]').textContent(),/Không gửi HTTP/);
 assert.match(await page.locator('#sim3d-live-plain [data-field=http]').textContent(),/HTTP 200.*training-fake/);
 const pulses=await page.evaluate(()=>window.livePulseHistory);assert(pulses.some(x=>x.route==='client→fake'));assert(!pulses.some(x=>/root|tld|tamper|authority/.test(x.route)),'no invented upstream pulses');
 const events=await page.locator('#event-timeline li details pre').allTextContents();const rows=events.map(JSON.parse);
 for(const pulse of pulses){const e=rows.find(e=>e.sequence===pulse.sequence);assert(e);assert(['dns.started','dns.response','http.connected'].includes(e.kind));if(pulse.route==='client→fake')assert.equal(e.kind,'http.connected');}
 assert.equal(rows.some(e=>e.kind==='http.connected'&&e.branch==='secure'),false);
 await page.locator('#sim3d-fullscreen').click();await page.screenshot({path:path.join(out,'live-attack-fullscreen.png')});await page.evaluate(()=>document.exitFullscreen());
 const count=rows.length,beforeReload=jobPosts;await page.reload();await page.locator('.simulation-nav').click();
 await page.waitForFunction(id=>document.querySelector('#sim3d').dataset.runId===id&&document.querySelector('#sim3d').dataset.liveStatus==='completed',attack.run_id);
 assert.match(await page.locator('#sim3d-live-count').textContent(),new RegExp('^'+count+' mốc'));
 assert.equal(jobPosts,beforeReload,'reload never sends another job');assert.equal((await page.evaluate(()=>window.livePulseHistory)).length,0,'restored events do not animate a stale backlog');
 await page.locator('#sim3d-replay-live').click();await page.waitForFunction(()=>document.querySelector('#sim3d-replay-live').disabled===false);
 assert.equal(jobPosts,beforeReload,'replaying observations does not query the lab');assert.equal(await page.locator('#sim3d').getAttribute('data-replaying'),'true');
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.documentElement.dataset.motion==='off');await page.evaluate(()=>window.livePulseHistory=[]);
 const recovery=await run('recovery',true);assert(recovery.results.secure.dns.ad);assert.equal((await page.evaluate(()=>window.livePulseHistory)).length,0);
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('#sim3d').screenshot({path:path.join(out,'live-mobile.png'),style:'.masthead,.skip-link{visibility:hidden!important}'});
 await page.setViewportSize({width:1366,height:768});
 const restoreCount=await page.locator('#event-timeline li').count(),restorePosts=jobPosts;
 await page.locator('#sim3d-open-evidence').click();await page.locator('#restore').click();
 await page.waitForFunction(({id,count})=>document.querySelector('#sim3d').dataset.runId===id&&document.querySelector('#sim3d-live-count').textContent.startsWith(count+' mốc'),{id:recovery.run_id,count:restoreCount});
 assert.equal(jobPosts,restorePosts,'restoring the same run does not create a new job');
 await page.locator('.simulation-nav').click();
 await page.route('**/api/jobs',r=>r.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:{code:'LAB_BUSY',message:'Test: lab busy'}})}));
 await page.locator('#sim3d-run-live').click();await page.waitForFunction(()=>document.querySelector('#sim3d').dataset.liveStatus==='request-error');
 assert.equal(await page.locator('#sim3d').getAttribute('data-run-id'),'');assert.match(await page.locator('#sim3d-live-error').textContent(),/Test: lab busy/);await page.unroute('**/api/jobs');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({result:'PASS',realRuns:[baseline.run_id,attack.run_id,recovery.run_id],checks:['one-job-per-click','same-run-id','event-backed-pulses','no-upstream-telemetry-invention','secure-no-HTTP','poll-reconnect','reload-dedup','restore-same-run','replay-no-POST','reduced-motion','mobile','409-no-fallback'],screenshots:out}));
 // Explicit synthetic event regression, isolated from real acceptance above.
 const unit=await browser.newPage();await unit.route('**/api/**',r=>r.abort());await unit.goto(base+'/#simulation-diagram');
 let seq=0;async function event(kind,data={},branch='secure',run='test-events'){await unit.evaluate(e=>window.dispatchEvent(new CustomEvent('dnssec:event',{detail:e})),{run_id:run,sequence:++seq,kind,data,branch,replayed:true,timestamp:new Date().toISOString()});}
 await event('dns.response',{rcode:'NOERROR',ad:true,answers:['172.31.53.80']});await event('http.connecting',{ip:'172.31.53.80'});
 assert.equal(await unit.locator('#sim3d-live-secure [data-field=connected]').textContent(),'Chưa kết nối');
 await event('http.error',{error:'connection refused'});assert.equal(await unit.locator('#sim3d-live-secure [data-field=dns]').textContent(),'NOERROR');assert.match(await unit.locator('#sim3d-live-secure [data-field=http]').textContent(),/connection refused/);
 seq=0;await event('dns.response',{rcode:'NXDOMAIN',ad:true,answers:[]},'secure','new-events');assert.equal(await unit.locator('#sim3d-live-secure').getAttribute('data-state'),'validated');
 await event('http.skipped',{reason:'NXDOMAIN'},'secure','new-events');await event('job.failed',{message:'Test failed'},null,'new-events');assert.equal(await unit.locator('#sim3d').getAttribute('data-live-status'),'failed');
 const old=await unit.locator('#sim3d-live-count').textContent();await event('http.connected',{ip:'172.31.53.90'},'secure','test-events');assert.equal(await unit.locator('#sim3d-live-count').textContent(),old,'retired run cannot mutate current model');
 seq=0;await event('dns.response',{rcode:'NOERROR',ad:true,answers:['172.31.53.80']},'secure','http-404');
 await event('http.connected',{ip:'172.31.53.80'},'secure','http-404');await event('http.response',{status:404,site_id:'legitimate'},'secure','http-404');
 assert.match(await unit.locator('#sim3d-live-secure [data-field=http]').textContent(),/HTTP 404/);assert.equal(await unit.locator('#sim3d-live-secure').getAttribute('data-state'),'validated','HTTP error does not overwrite authenticated DNS');
 const beforeDuplicate=await unit.locator('#sim3d-live-count').textContent();
 await unit.evaluate(()=>window.dispatchEvent(new CustomEvent('dnssec:event',{detail:{run_id:'http-404',sequence:3,kind:'http.response',branch:'secure',data:{status:200},replayed:true}})));
 assert.equal(await unit.locator('#sim3d-live-count').textContent(),beforeDuplicate);assert.match(await unit.locator('#sim3d-live-secure [data-field=http]').textContent(),/HTTP 404/);
 seq=0;await event('dns.error',{error:'test timeout'},'secure','dns-timeout');await event('http.skipped',{reason:'DNS_ERROR'},'secure','dns-timeout');
 assert.equal(await unit.locator('#sim3d-live-secure [data-field=ad]').textContent(),'Chưa biết');assert.match(await unit.locator('#sim3d-live-secure [data-field=http]').textContent(),/Không gửi HTTP/);
 console.log('PASS isolated DNS/HTTP failure, NXDOMAIN and retired-run event regression');await unit.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
