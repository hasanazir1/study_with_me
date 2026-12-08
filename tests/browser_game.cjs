/* Exercise the actual game entry point with a deterministic native bridge. */
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {spawn} = require('node:child_process');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = spawn(process.env.PYTHON || 'python',['tests/preview_server.py','8767'],{
  cwd:path.resolve(__dirname,'..'),windowsHide:true,stdio:'pipe'
});
let browser;
(async()=>{
  await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);});
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE});
  const page=await browser.newPage({viewport:{width:393,height:852}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const loc=s=>page.locator(s);
  const target=id=>loc('.room-target[data-id="'+id+'"]');
  const screenshot=async name=>{if(process.env.SAKIN_SCREENSHOTS){
    fs.mkdirSync(process.env.SAKIN_SCREENSHOTS,{recursive:true});
    await page.screenshot({path:path.join(process.env.SAKIN_SCREENSHOTS,'sakin-1.6.0-'+name+'.png')});
  }};
  await page.goto('http://127.0.0.1:8767');
  await loc('html[data-game=ready]').waitFor();
  await page.setViewportSize({width:320,height:568});
  assert.equal(await loc('#beginSession').isEnabled(),true);
  assert.match(await loc('#setupPrayer').textContent(),/مدينتك/);
  await loc('#beginSession').click();
  await loc('#gameRoom[data-plate=study_notebook]').waitFor();
  await loc('#dockDuration').click();
  for(const invalid of ['', '0','241','1.5']){
    await loc('#newFocusMinutes').fill(invalid);
    await loc('#newFocusForm .primary').click();
    assert(await loc('#newFocusDialog').isVisible());
    assert.equal(await page.evaluate(()=>__preview.timer.focusMinutes),25);
  }
  await loc('#newFocusDialog [data-close]').click();
  await loc('#newFocusDialog').waitFor({state:'hidden'});
  await target('drawer').click();
  await loc('#endSession').click();
  await loc('#sessionSetup').waitFor();
  await page.setViewportSize({width:393,height:852});
  await loc('#setupPrayer').click();
  await loc('#prayerCity').selectOption('hebron');
  await loc('#viewCityPrayers').click();
  await loc('#prayersDialog').waitFor();
  assert.equal(await loc('#prayerRows .prayer-row').count(),5);
  await loc('#prayersDialog [data-close]').click();
  await loc('[data-setup-preset="50"]').click();
  assert.equal(await loc('[data-setup-preset="50"]').getAttribute('aria-pressed'),'true');
  await loc('#setupGoal').fill('الفصل الثاني');
  await loc('#setupCustom').click();
  await loc('#focusMinutes').fill('1');await loc('#breakMinutes').fill('1');
  await loc('#customForm button').click();
  await screenshot('setup');
  await loc('#beginSession').click();
  await page.setViewportSize({width:844,height:390});
  await loc('#gameRoom[data-plate=study_notebook]').waitFor();
  await page.waitForTimeout(950);
  await screenshot('focus');
  const initialSound = await page.evaluate(()=>__preview.settings.sound);
  const painted = new Set();
  for (const mood of ['rain','autumn','sea']) {
    await target('window').click();
    await loc('[data-room-choice="'+mood+'"]').click();
    await loc('#roomDialog [data-close]').click();
    await loc('#roomDialog').waitFor({state:'hidden'});
    const active = loc('#windowView .window-'+mood);
    await active.evaluate(image=>image.decode());
    await page.waitForFunction(id=>{
      const view=document.querySelector('#windowView .window-'+id);
      return getComputedStyle(view).opacity==='1';
    },mood);
    assert.equal(await page.evaluate(()=>__preview.settings.sound),initialSound);
    painted.add((await loc('#windowView').screenshot()).toString('base64'));
    await screenshot(mood);
  }
  assert.equal(painted.size,3,'the three choices must paint different window views');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert(await loc('.water-glint').isHidden());
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert(await target('paper').isHidden());
  assert.equal(await page.evaluate(()=>__preview.settings.task),'الفصل الثاني');
  for(const [w,h] of [[1280,576],[844,390],[800,360],[768,432],[1024,768],[568,320]]){
    await page.setViewportSize({width:w,height:h});
    for(const id of ['timer','window','book','device','lamp','drawer']){
      const b=target(id);await b.click({trial:true,timeout:4000});
      const box=await b.boundingBox();assert(box.width>=47.9&&box.height>=47.9,id);
    }
  }
  assert.equal(await target('drawer').evaluate(el=>getComputedStyle(el,'::after').content),'none');
  await loc('#sessionMenu').click();await loc('#toolsDialog').waitFor();
  await loc('#toolsDialog [data-close]').click();await loc('#toolsDialog').waitFor({state:'hidden'});
  await target('book').click();await loc('#journalDialog').waitFor();
  await loc('#journalDialog [data-close]').click();
  await target('device').click();await loc('#audioDialog').waitFor();await loc('#audioDialog [data-close]').click();
  await target('window').click();await loc('[data-room-choice=night]').click();await loc('#roomDialog [data-close]').click();
  await target('lamp').click();await loc('#lampLevel').fill('72');await loc('#lampLevel').dispatchEvent('change');
  assert.equal(await page.evaluate(()=>__preview.settings.lampLevel),72);await loc('#lampDialog [data-close]').click();
  await target('drawer').click();await loc('#toolsDialog [data-control=openPrayers]').click();
  await loc('#prayersDialog').waitFor();await loc('#prayersDialog [data-close]').click();
  await target('timer').click();assert.equal(await page.evaluate(()=>__preview.timer.status),'paused');
  await target('timer').click();await page.evaluate(()=>__preview.advance(60000));
  await loc('#sessionNotice').waitFor();await page.evaluate(()=>__preview.advance(5100));
  await loc('#gameRoom[data-plate=empty]').waitFor();await target('paper').click();await loc('#prayersDialog [data-close]').click();
  await target('window').click();await loc('[data-room-choice=sea]').click();
  await loc('#roomDialog [data-close]').click();
  await loc('#gameRoom[data-mood=sea][data-plate=empty]').waitFor();
  await loc('#roomDialog').waitFor({state:'hidden'});
  await screenshot('break');
  await loc('#dockPrimary').click();
  await loc('#gameRoom[data-plate=study_notebook]').waitFor();
  assert.equal(await loc('#dockPhase').textContent(),'تركيز');
  await loc('#dockPrimary').click();
  assert.equal(await page.evaluate(()=>__preview.timer.status),'paused');
  await loc('#dockDuration').click();
  await loc('[data-duration="50,10"]').click();
  await loc('#newFocusForm .primary').click();
  assert.deepEqual(await page.evaluate(()=>[__preview.timer.focusMinutes,__preview.timer.breakMinutes,__preview.timer.status]),[50,10,'running']);
  await loc('#sessionDock [data-control=openAudio]').click();
  await loc('#miniSound').click();
  assert.equal(await page.evaluate(()=>JSON.parse(Sakin.getSnapshot()).soundPlaying),true);
  await loc('#audioDialog [data-close]').click();
  await loc('#sessionDock [data-control=openPrayers]').click();
  await loc('#prayersDialog [data-close]').click();
  await target('drawer').click();await loc('#endSession').click();await loc('#sessionSetup').waitFor();
  await loc('#sessionSetup [data-control=openSettings]').click();
  await loc('.cal-settings summary').click();await loc('#calStart').click();
  await loc('#calObject').selectOption('timer');const handle=loc('#calMap circle').first();
  const b=await handle.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
  await page.mouse.down();await page.mouse.move(b.x+b.width/2+9,b.y+b.height/2);await page.mouse.up();
  await loc('#calExport').click();const exported=JSON.parse(await loc('#calJson').inputValue());assert.notEqual(exported.anchors.laptop.quad[0][0],650);
  await loc('#calDialog [data-close]').click();await loc('#calDone').click();await loc('#sessionSetup').waitFor();
  assert.deepEqual(errors,[]);console.log('PASS game: setup, five layouts, room objects, timer phases, saved settings, prayer access and calibration.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.kill();});
