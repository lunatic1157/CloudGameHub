const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const {desktopCapturer,screen}=require('electron');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function capture(win,file){
  win.show();win.focus();await pause(500);
  const [width,height]=win.getSize();const scale=screen.getDisplayMatching(win.getBounds()).scaleFactor;
  const sources=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:Math.round(width*scale),height:Math.round(height*scale)}});
  const own=sources.find(s=>s.id===win.getMediaSourceId());
  if(!own||own.thumbnail.isEmpty())throw new Error('Own-window screenshot unavailable');
  fs.writeFileSync(file,own.thumbnail.toPNG());
  return own.thumbnail;
}
async function run(api){
  const {launcher,root,store}=api;const checks=[];const check=(name,value)=>{assert.ok(value,name);checks.push(name);};
  await capture(launcher,path.join(root,'01-empty.png'));
  check('empty catalog stays empty',store.data.games.length===0);
  const metrics=await launcher.webContents.executeJavaScript(`(()=>{const rail=document.querySelector('aside').getBoundingClientRect();const bar=document.getElementById('titlebar').getBoundingClientRect();return {rail:rail.width,bar:bar.height,background:getComputedStyle(document.body).backgroundColor,windowOverlay:!!navigator.windowControlsOverlay}})()`);
  check('compact rail is 64 DIP',metrics.rail===64);check('single title bar is 40 DIP',metrics.bar===40);check('native window controls overlay API available',metrics.windowOverlay);
  for(const [name,url]of [['云·终末地','https://endfield.hypergryph.com/cloud'],['云·鸣潮','https://mc.kurogames.com/cloud/']]){
    store.upsert({name,url});const game=store.data.games.at(-1);const record=api.select(game.id);
    const deadline=Date.now()+30000;while(Date.now()<deadline&&(!store.data.games.find(g=>g.id===game.id)?.icon||record.view.webContents.isLoading()))await pause(250);
    if(!store.data.games.find(g=>g.id===game.id)?.icon){
      const diagnostics={name,title:record.view.webContents.getTitle(),icons:await record.view.webContents.executeJavaScript("[...document.querySelectorAll('link[rel*=icon]')].map(l=>l.href)")};
      fs.writeFileSync(path.join(root,'icon-diagnostics.json'),JSON.stringify(diagnostics,null,2));
    }
    check(name+' official favicon cached',!!store.data.games.find(g=>g.id===game.id)?.icon);
  }
  api.select(store.data.games[0].id);await pause(1000);
  const names=await launcher.webContents.executeJavaScript(`[...document.querySelectorAll('.game-item')].map(b=>({text:b.textContent,tooltip:b.title,src:b.querySelector('img').src}))`);
  check('rail displays icons without names or URLs',names.every(b=>b.text===''));
  check('rail keeps accessible game names as tooltips',names.every(b=>!!b.tooltip));
  check('icons rendered from cached PNG data only',names.every(b=>b.src.startsWith('data:image/png;base64,')));
  const bounds=api.drafts.get(store.data.games[0].id).view.getBounds();const {width:w,height:h}=launcher.contentView.getBounds();
  check('official page gets full remaining client area',bounds.x===64&&bounds.y===40&&bounds.width===w-64&&bounds.height===h-40);
  const pictured=api.select(store.data.games[1].id);let screenshotReady=false;
  const screenshotDeadline=Date.now()+25000;
  while(Date.now()<screenshotDeadline){
    screenshotReady=await pictured.view.webContents.executeJavaScript("document.body.innerText.includes('开始游戏')");
    if(screenshotReady)break;await pause(300);
  }
  check('public screenshot waits for official page controls',screenshotReady);await pause(800);
  await capture(launcher,path.join(root,'02-official-page.png'));
  api.select(store.data.games[0].id);
  await launcher.webContents.executeJavaScript("document.getElementById('add').click()");await pause(200);
  check('import dialog hides native embedded page',!api.drafts.get(store.data.games[0].id).view.getVisible());
  check('launcher title bar remains visible during dialog state updates',await launcher.webContents.executeJavaScript("document.getElementById('titlebar').getBoundingClientRect().height===40"));
  await capture(launcher,path.join(root,'03-import.png'));
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=editor]').click()");await pause(200);
  launcher.setSize(900,600);await pause(250);await capture(launcher,path.join(root,'04-small-window.png'));
  check('small window keeps title bar action controls clear of native buttons',await launcher.webContents.executeJavaScript("document.getElementById('launch').getBoundingClientRect().right <= innerWidth-144"));
  launcher.maximize();
  let fits=false;const end=Date.now()+3000;let maxW,maxH,maxBounds;
  // Native View bounds round at fractional Windows DPI. A returned DIP can differ by one.
  while(Date.now()<end){await pause(100);const area=launcher.contentView.getBounds();maxW=area.width;maxH=area.height;maxBounds=api.drafts.get(store.data.games[0].id).view.getBounds();if(launcher.isMaximized()&&maxBounds.x===64&&maxBounds.y===40&&Math.abs(maxBounds.width-(maxW-64))<=1&&Math.abs(maxBounds.height-(maxH-40))<=1){fits=true;break;}}
  fs.writeFileSync(path.join(root,'maximize-bounds.json'),JSON.stringify({maxW,maxH,maxBounds,isMaximized:launcher.isMaximized(),contentSize:launcher.getContentSize(),scale:screen.getDisplayMatching(launcher.getBounds()).scaleFactor},null,2));
  check('native maximize updates webpage bounds',fits);
  launcher.unmaximize();launcher.setSize(1280,850);await pause(200);
  await launcher.webContents.executeJavaScript("document.getElementById('settings').click()");await pause(200);
  const dataSettings=await launcher.webContents.executeJavaScript(`(()=>{const root=document.getElementById('data-root');return {version:document.getElementById('version').textContent,root:root?root.textContent:'',section:!!document.getElementById('data-section'),open:!!document.getElementById('open-data-dir'),clear:!!document.getElementById('clear-login-data'),reset:!!document.getElementById('reset-all-data'),notice:!!document.getElementById('view-notice'),details:!!document.querySelector('#preferences details')}})()`);
  check('settings show version and the safety/data section',dataSettings.version===`CloudGameHub ${require('../package.json').version}`&&dataSettings.section&&dataSettings.root===api.root&&dataSettings.open&&dataSettings.clear&&dataSettings.reset&&dataSettings.notice&&!dataSettings.details);
  await capture(launcher,path.join(root,'05-settings.png'));
  const draftBeforeTheme=api.drafts.get(store.data.games[0].id);
  const wcBeforeTheme=draftBeforeTheme.view.webContents.id;
  const themeControls=await launcher.webContents.executeJavaScript(`(() => ({
    section: !!document.getElementById('theme-section'),
    modes: [...document.querySelectorAll('input[name="theme-mode"]')].map(el => el.value),
    swatches: [...document.querySelectorAll('.swatch[data-accent]')].map(el => el.dataset.accent),
    custom: !!document.getElementById('theme-custom')
  }))()`);
  check('settings expose theme mode and accent controls',themeControls.section&&themeControls.modes.length===3&&themeControls.swatches.length===6&&themeControls.custom);
  await launcher.webContents.executeJavaScript("document.querySelector('input[name=\"theme-mode\"][value=\"dark\"]').click(); document.querySelector('button.swatch[data-accent=\"pink\"]').click();");
  await pause(250);
  check('theme change updates DOM without reloading any official page',
    await launcher.webContents.executeJavaScript("document.documentElement.dataset.theme==='dark'") &&
    api.drafts.get(store.data.games[0].id).view.webContents.id===wcBeforeTheme &&
    store.data.settings.theme.mode==='dark' && store.data.settings.theme.accent==='pink');
  await capture(launcher,path.join(root,'06-dark-settings.png'));
  await launcher.webContents.executeJavaScript("document.querySelector('input[name=\"theme-mode\"][value=\"system\"]').click()");
  await pause(150);
  api.setProbeSystemDark(true);
  await pause(150);
  check('system mode follows dark system updates without reloading pages',
    await launcher.webContents.executeJavaScript("document.documentElement.dataset.theme==='dark'") &&
    api.drafts.get(store.data.games[0].id).view.webContents.id===wcBeforeTheme);
  api.setProbeSystemDark(false);
  await pause(150);
  check('system mode follows light system updates without reloading pages',
    await launcher.webContents.executeJavaScript("document.documentElement.dataset.theme==='light'") &&
    api.drafts.get(store.data.games[0].id).view.webContents.id===wcBeforeTheme);
  api.setProbeSystemDark(null);
  await launcher.webContents.executeJavaScript("window.hub.command('settings', { theme: { mode: 'light', accent: 'ink' } })");
  await pause(150);
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=preferences]').click()");await pause(200);
  launcher.minimize();await pause(150);check('native minimize remains available',launcher.isMinimized());launcher.restore();await pause(150);check('native restore retains launcher',launcher.isVisible()&&!launcher.isMinimized());
  const restoredArea=launcher.contentView.getBounds();const restoredDraft=api.drafts.get(api.snapshot().selected);
  check('native restore keeps the live draft sized to the client area',!!restoredDraft&&restoredDraft.view.getVisible()&&
    restoredDraft.view.getBounds().width===restoredArea.width-64&&restoredDraft.view.getBounds().height===restoredArea.height-40);
  fs.writeFileSync(path.join(root,'report.json'),JSON.stringify({status:'PASS',checks,metrics,limits:'Anonymous official homepage and favicon inspection only. No login or gameplay acceptance.'},null,2));
}
module.exports={run,capture};
