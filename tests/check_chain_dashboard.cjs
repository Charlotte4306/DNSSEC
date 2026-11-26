const {chromium}=require('playwright');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const base=process.env.LAB_URL||'http://127.0.0.1:18767';const out=process.env.LAYOUT_ARTIFACTS||path.join(require('node:os').tmpdir(),'dnssec-chain-dashboard');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'msedge'});try{
  const page=await browser.newPage({viewport:{width:1366,height:768}});page.setDefaultTimeout(20000);
  const errors=[];let posts=0;page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST')posts++;});
  await page.goto(base+'/#lab');await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  assert(await page.locator('#root-node').isVisible());assert(await page.locator('#tld-node').isVisible());
  assert(await page.locator('#story').count());assert(await page.locator('#results').count());assert(await page.locator('#terminal-input').count());
  const addresses=await page.evaluate(()=>window.DNSSEC_LAB);assert(addresses.root&&addresses.tld);
  await page.locator('#query-diagram').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'query-desktop.png')});
  await page.locator('#trust-tab').click();assert(await page.locator('#trust-diagram').isVisible());assert(await page.locator('#query-diagram').isHidden());
  await page.screenshot({path:path.join(out,'trust-desktop.png')});
  await page.locator('#trust-tab').press('ArrowLeft');assert.equal(await page.locator('#query-tab').getAttribute('aria-selected'),'true');
  await page.locator('#query-tab').press('ArrowRight');assert.equal(await page.locator('#trust-tab').getAttribute('aria-selected'),'true');
  assert.equal(posts,0,'diagram tabs and keyboard never launch jobs');
  await page.locator('[data-terminal-command="dig @root . DNSKEY +dnssec"]').click();
  await page.waitForFunction(()=>document.documentElement.dataset.screen==='terminal');
  assert.equal(await page.locator('#terminal-input').inputValue(),'dig @root . DNSKEY +dnssec');assert.equal(posts,0,'prefill never executes command');
  async function command(text){const count=await page.locator('.terminal-entry').count();await page.locator('#terminal-input').fill(text);await page.locator('#terminal-input').press('Enter');await page.waitForFunction(n=>document.querySelectorAll('.terminal-entry').length===n+1,count);return page.locator('.terminal-entry').last().textContent();}
  assert.match(await command('dig @root . DNSKEY +dnssec'),/status: NOERROR[\s\S]*DNSKEY/);
  assert.match(await command('dig @root test. DS +dnssec'),/status: NOERROR[\s\S]*DS/);
  assert.match(await command('dig @tld demo.test. DS +dnssec'),/status: NOERROR[\s\S]*DS/);
  await page.screenshot({path:path.join(out,'terminal-root-ds.png')});
  await page.locator('.terminal-heading a').click();await page.waitForFunction(()=>document.documentElement.dataset.screen==='overview');
  await page.locator('#query-tab').click();
  async function run(action){await page.locator(`input[value=${action}]`).check();await page.locator('#run').click();await page.waitForFunction(()=>{try{return JSON.parse(document.querySelector('#json').textContent).source==='live';}catch{return false;}},null,{timeout:130000});await page.waitForFunction(()=>!document.querySelector('#run').disabled);return JSON.parse(await page.locator('#json').textContent());}
  const attack=await run('attack');await page.locator('#query-tab').click();assert.equal(attack.results.plain.http.connected_ip,addresses['web-fake']);assert.equal(attack.results.secure.http.attempted,false);
  assert.match(await page.locator('#http-plain').getAttribute('d'),/V219 H980$/);assert(await page.locator('#http-plain').evaluate(e=>e.classList.contains('connected')));assert(!(await page.locator('#http-secure').evaluate(e=>e.classList.contains('connected'))));
  assert.match(await page.locator('#http-plain-label').textContent(),/web-fake/);
  await page.locator('#query-diagram').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'attack-query.png')});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#trust-tab').click();await page.screenshot({path:path.join(out,'trust-mobile.png')});
  const prior=posts;await page.locator('#query-tab').click();await page.locator('#root-node').focus();assert(await page.locator('#node-tip').isVisible());assert.equal(posts,prior);
  await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.documentElement.dataset.motion==='off');
  const recovery=await run('recovery');assert(recovery.results.secure.dns.ad);assert.equal(recovery.results.secure.http.connected_ip,addresses['web-good']);
  assert.match(await page.locator('#http-secure').getAttribute('d'),/V129 H980$/);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({result:'PASS',attack:attack.run_id,recovery:recovery.run_id,checks:['root-tld-present','trust-tabs-keyboard','prefill-no-POST','root-DNSKEY','parent-DS','actual-HTTP-target','secure-no-HTTP','mobile-no-overflow','reduced-motion'],screenshots:out}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
