const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=process.env.LAB_URL||'http://127.0.0.1:18767',out=process.env.SIM_ARTIFACTS||path.join(require('node:os').tmpdir(),'dnssec-setup-review');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'msedge'});try{
 const p=await browser.newPage({viewport:{width:1366,height:768}});p.setDefaultTimeout(20000);let posts=0;const errors=[];
 p.on('request',r=>{if(r.method()==='POST')posts++;});p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/#simulation-diagram');await p.locator('#sim3d-setup-mode').click();
 await p.waitForFunction(()=>document.querySelector('#setup-status').textContent.startsWith('Đọc lúc'));
 const response=await p.request.get(base+'/api/setup'),data=await response.json();assert.equal(response.status(),200);
 assert.equal(data.zones.length,3);assert.equal(data.links.length,2);assert(data.links.every(l=>l.matches));assert(data.anchor.matches_root_dnskey);
 assert(data.zones.every(z=>z.keys.length===2&&z.verification.ok));assert.equal(data.private_keys,'not_mounted_not_read');assert(!JSON.stringify(data).includes('Private-key-format'));
 assert.equal(await p.locator('#setup-nav button').count(),6);
 for(let i=0;i<6;i++){await p.locator('#setup-nav button').nth(i).click();assert.equal(await p.locator('#setup-nav button').nth(i).getAttribute('aria-current'),'step');assert(await p.locator('#setup-title').textContent());assert.equal(await p.locator('#sim3d-packets circle').count(),0);}
 assert.equal(posts,0,'setup never submits measurements');
 await p.locator('#setup-nav button').nth(1).click();
 if(data.history.available&&data.history.matches_current_artifacts){assert.equal(data.history.journal.events.filter(e=>e.kind==='key.ready').length,6);assert(data.history.journal.events.filter(e=>e.kind==='key.ready').every(e=>e.data.action==='reused'));assert.match(await p.locator('#setup-artifacts').textContent(),/dùng lại khóa/);}
 await p.locator('#sim3d-fullscreen').click();await p.screenshot({path:path.join(out,'setup-keys-fullscreen.png')});
 assert(await p.locator('#setup-nav').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
 await p.locator('#setup-nav button').nth(3).click();await p.screenshot({path:path.join(out,'setup-ds-fullscreen.png')});
 await p.evaluate(()=>document.exitFullscreen());
 await p.locator('#setup-commands button').first().click();await p.waitForFunction(()=>document.documentElement.dataset.screen==='terminal');assert.match(await p.locator('#terminal-input').inputValue(),/^dig @root test\. DS/);assert.equal(posts,0,'prefill does not execute');
 await p.goto(base+'/#simulation-diagram');await p.locator('#sim3d-setup-mode').click();await p.waitForFunction(()=>document.querySelector('#setup-status').textContent.startsWith('Đọc lúc'));
 await p.setViewportSize({width:390,height:844});await p.locator('#setup-nav button').nth(4).click();await p.locator('#sim3d').screenshot({path:path.join(out,'setup-mobile.png')});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
 await p.emulateMedia({reducedMotion:'reduce'});await p.locator('#setup-nav button').nth(3).click();assert.equal(await p.locator('#sim3d-packets circle').count(),0);
 await p.route('**/api/setup',r=>r.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:{message:'Lab đang bận'}})}));await p.locator('#setup-refresh').click();await p.waitForFunction(()=>document.querySelector('#setup-status').textContent.includes('Chưa đọc được'));assert.equal(await p.locator('#setup-artifacts').textContent(),'');
 await p.unroute('**/api/setup');await p.locator('#setup-refresh').click();await p.waitForFunction(()=>document.querySelector('#setup-status').textContent.startsWith('Đọc lúc'));
 await p.locator('#setup-nav button').nth(5).click();await p.locator('#setup-to-live').click();assert.equal(await p.locator('#sim3d').getAttribute('data-view-mode'),'live');assert.equal(posts,0);
 assert.deepEqual(errors,[]);console.log('PASS actual setup artifacts, 6 steps, journal/key reuse, terminal prefill, fullscreen/mobile, reduced motion, 409/retry, no POST');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
