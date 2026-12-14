const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {fixture}=require('./fixture');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(await check())return;await pause(100);}throw new Error('Timed out waiting for condition');}
async function loaded(r){await until(()=>!r.view.webContents.isLoading()&&r.view.webContents.getURL()!=='');}
const js=(r,code,gesture=false)=>r.view.webContents.executeJavaScript(code,gesture).catch(e=>{throw new Error(`${e.message}\nFixture evaluation: ${code}`)});
async function run(api){
  const {app,store,launcher,root}=api;const checks=[];const check=(name,passed=true)=>{assert.ok(passed,name);checks.push(name);fs.writeFileSync(path.join(root,'progress.json'),JSON.stringify(checks,null,2));};
  launcher.webContents.on('console-message',event=>{if(event.level==='error')console.error('UI:',event.message)});
  if(process.env.CGH_PROBE_MODE === 'trust')return require('./trust-probe').host(api);
  if(process.env.CGH_PROBE_MODE === 'routing')return require('./routing-probe').host(api);
  if(process.env.CGH_PROBE_MODE?.startsWith('persist-'))return require('./electron-persistence').run(api);
  if(process.env.CGH_PROBE_MODE==='ui')return require('./ui-probe').run(api);
  if(process.env.CGH_PROBE_MODE==='chrome')return require('./chrome-probe').run(api);
  if(process.env.CGH_PROBE_MODE==='keyboard')return require('./keyboard-probe').run(api);
  if(process.env.CGH_PROBE_MODE==='features')return require('./feature-probe').run(api);
  for(const evt of ['hide','show','minimize','close']) launcher.on(evt,()=>fs.appendFileSync(path.join(root,'visibility.txt'),`${evt}: ${new Error().stack}\n`));
  await pause(500);
  check('first run: empty catalog',store.data.games.length===0);
  fs.writeFileSync(path.join(root,'launcher-empty.png'),(await launcher.webContents.capturePage()).toPNG());
  if(process.env.CGH_PROBE_MODE==='official')return official(api);
  const f=await fixture();
  try{
    // Exercise the same IPC surface used by the UI.
    const cmd=(name,payload)=>launcher.webContents.executeJavaScript(`window.hub.command(${JSON.stringify(name)},${JSON.stringify(payload)})`);
    const result=await cmd('saveGame',{name:'生命周期测试',url:f.url});check('UI import via validated IPC',result.ok);
    const g=store.data.games[0];const r=api.drafts.get(g.id);await loaded(r);
    await until(()=>!!store.data.games[0].icon);check('official ICO favicon is decoded and cached as PNG',store.data.games[0].icon.startsWith('data:image/png;base64,'));
    await js(r,"document.getElementById('user').value='A'; document.getElementById('login').click(); dbWrite('A')");
    const nonce=await js(r,'nonce');const wcId=r.view.webContents.id;
    await js(r,'startRTC()',true);await until(async()=>await js(r,"pc1.connectionState==='connected' && document.getElementById('video').currentTime>0"));
    const t0=await js(r,"document.getElementById('video').currentTime");
    await js(r,"document.getElementById('auth').click()",true);await until(()=>r.popups.size===1);
    await until(async()=>await js(r,"authResult==='proof=post-preserved'"));
    const popup=[...r.popups][0];check('native authentication popup preserves POST/opener/session',popup.webContents.session===r.session);
    const host=api.launchRecord(r);await pause(600);const replacement=api.drafts.get(g.id);await loaded(replacement);
    host.win.on('close',()=>fs.appendFileSync(path.join(root,'game-close.txt'),new Error('first game close').stack+'\n'));
    fs.appendFileSync(path.join(root,'visibility.txt'),`after first transfer: ${launcher.isVisible()}\n`);
    check('transfer preserves WebContents identity',r.view.webContents.id===wcId);
    check('transfer preserves DOM/JS state',await js(r,'nonce')===nonce);
    check('replacement reuses the same persistent game session',replacement.session===r.session);
    check('replacement retains cookie/localStorage/IndexedDB without copying',await js(replacement,"(async()=>document.cookie==='account=A' && localStorage.user==='A' && !sessionStorage.user && (await dbRead())==='A')()"));
    await js(replacement,"document.getElementById('user').value='B';document.getElementById('login').click();dbWrite('B')");
    check('manual website account change is shared by same-game pages',await js(r,"(async()=>document.cookie==='account=B' && localStorage.user==='B' && (await dbRead())==='B')()"));
    await js(replacement,"document.getElementById('logout').click();dbWrite('')");
    check('manual website logout updates shared cookie and storage',await js(r,"(async()=>document.cookie==='' && !localStorage.user && sessionStorage.user==='A' && (await dbRead())==='')()"));
    check('reused session has only one download handler',r.session.listenerCount('will-download')===1);
    check('queue SSE survived without reconnect/reload',await js(r,'ticks>4')&&f.loads()===2);
    check('existing WebRTC peer/video continues across reparent',await js(r,`pc1.connectionState==='connected' && document.getElementById('video').currentTime>${t0}`));
    await popup.webContents.executeJavaScript("window.opener.postMessage('after-transfer',location.origin)");
    await until(async()=>await js(r,"authResult==='after-transfer'"));check('pre-existing popup still reaches same opener after transfer');
    fs.writeFileSync(path.join(root,'game-window.png'),(await r.view.webContents.capturePage()).toPNG());
    fs.appendFileSync(path.join(root,'visibility.txt'),`after game capture: ${launcher.isVisible()}\n`);
    await cmd('settings',{fullscreen:true});const host2=api.launchRecord(replacement);await pause(500);
    fs.appendFileSync(path.join(root,'visibility.txt'),`after full screen: ${launcher.isVisible()}\n`);
    check('native fullscreen is not maximize',host2.win.isFullScreen());
    host2.win.focus();replacement.view.webContents.focus();await js(replacement,'keyLog=[]');
    replacement.view.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});replacement.view.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await pause(300);
    check('Escape reaches the game without leaving native fullscreen',host2.win.isFullScreen()&&await js(replacement,"keyLog.includes('Escape')"));
    replacement.view.webContents.sendInputEvent({type:'keyDown',keyCode:'F11'});replacement.view.webContents.sendInputEvent({type:'keyUp',keyCode:'F11'});await until(()=>!host2.win.isFullScreen());check('F11 exits fullscreen from remote page focus');
    const before=await js(r,'nonce');r.view.webContents.focus();r.view.webContents.sendInputEvent({type:'keyDown',keyCode:'F5'});r.view.webContents.sendInputEvent({type:'keyUp',keyCode:'F5'});await pause(250);check('F5 cannot reload gameplay',await js(r,'nonce')===before);
    const third=api.drafts.get(g.id);await loaded(third);const launcherState=await cmd('state');
    fs.writeFileSync(path.join(root,'launcher-debug.json'),JSON.stringify({visible:launcher.isVisible(),minimized:launcher.isMinimized(),ipc:launcherState},null,2));
    check('launcher stays visible and receives IPC while games exist',launcher.isVisible()&&launcherState.ok);
    host.win.show();host.win.focus();r.view.webContents.focus();
    await js(r,'document.body.requestPointerLock()',true);await until(async()=>await js(r,'!!document.pointerLockElement'));
    check('synthetic pointer lock can be acquired');
    r.view.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});r.view.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    await until(async()=>await js(r,'!document.pointerLockElement'));check('Escape releases synthetic pointer lock');
    launcher.show();launcher.focus();third.view.webContents.focus();
    await js(third,'document.documentElement.requestFullscreen()',true);
    await until(()=>api.games.size===3);const htmlHost=[...api.games.values()].find(h=>h.record===third);
    check('official-style HTML fullscreen request transfers the live embedded page',!!htmlHost&&third.owner===htmlHost.win);
    await until(()=>htmlHost.win.isFullScreen());
    htmlHost.win.focus();third.view.webContents.focus();
    third.view.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});third.view.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await pause(300);
    check('Escape after HTML fullscreen keeps desktop fullscreen',htmlHost.win.isFullScreen());
    await js(third,'document.fullscreenElement ? document.exitFullscreen() : Promise.resolve()');await pause(200);
    check('website leaving HTML fullscreen does not change desktop mode',htmlHost.win.isFullScreen());
    third.view.webContents.sendInputEvent({type:'keyDown',keyCode:'F11'});third.view.webContents.sendInputEvent({type:'keyUp',keyCode:'F11'});await until(()=>!htmlHost.win.isFullScreen());
    check('F11 exits desktop fullscreen after website fullscreen ends');
    check('HTML fullscreen does not take over launcher',!launcher.isFullScreen()&&launcher.isVisible());
    htmlHost.win.close();
    host2.win.close();await pause(150);check('closing one game preserves other and launcher',!host.win.isDestroyed()&&!launcher.isDestroyed());
    launcher.close();check('closing launcher with a game hides it without stopping game',!launcher.isDestroyed()&&!launcher.isVisible()&&!host.win.isDestroyed());
    await cmd('showLauncher');check('launcher recovers while game runs',launcher.isVisible());
    check('launcher recovery preserves detached game',!host.win.isDestroyed());
    const edited=await cmd('saveGame',{id:g.id,name:'编辑后',url:f.url+'/edited'});check('edit command succeeds',edited.ok);await loaded(api.drafts.get(g.id));check('editing catalog leaves detached game alive',!host.win.isDestroyed());
    await cmd('removeGame',g.id);check('removing catalog leaves detached game alive',store.data.games.length===0&&!host.win.isDestroyed());
    const {Store}=require('../src/model');check('configuration persisted outside app',new Store(root,true).data.settings.fullscreen===true);
    check('remote page has no Node/preload bridge',await js(r,"typeof require==='undefined' && typeof window.hub==='undefined'"));
    fs.writeFileSync(path.join(root,'web-preferences.json'),JSON.stringify(r.view.webContents.getLastWebPreferences(),null,2));
    r.view.webContents.openDevTools();await pause(100);
    check('DevTools disabled',!r.view.webContents.isDevToolsOpened());
    check('background throttling disabled',r.view.webContents.getBackgroundThrottling()===false);
    check('game session persists outside the project',r.session.isPersistent()&&r.session.getStoragePath().startsWith(root));
    host.win.close();check('closing last game leaves launcher available',!launcher.isDestroyed());
    const report={status:'PASS',versions:process.versions,checks,gpu:app.getGPUFeatureStatus(),limits:['Synthetic local RTC video only; no official login, gameplay, hardware video decode, audio listening, IME or provider concurrency acceptance.']};
    fs.writeFileSync(path.join(root,'report.json'),JSON.stringify(report,null,2));
  }finally{f.close();}
}
async function official(api){
  const rows=[];
  for(const [name,url] of [['云·终末地','https://endfield.hypergryph.com/cloud'],['云·鸣潮','https://mc.kurogames.com/cloud/'],['云·星穹铁道','https://sr.mihoyo.com/cloud/'],['云·二重螺旋','https://dna.yingxiong.com/cloudgame/']]){
    api.store.upsert({name,url});const game=api.store.data.games.at(-1);const r=api.select(game.id);
    await Promise.race([loaded(r),pause(35000)]);await pause(3500);
    const wc=r.view.webContents;
    const row={name,url,status:r.status,landedOrigin:new URL(wc.getURL()||url).origin,title:wc.getTitle(),login:'NOT_TESTED',streaming:'NOT_TESTED',concurrency:'NOT_TESTED'};
    try{
      row.publicText=await js(r,'document.body.innerText.slice(0,1600)');
      // Only inspect public download UI; never trigger an installer or account action.
      row.downloadClicked=await js(r,"(()=>{const e=[...document.querySelectorAll('button,a,span,div')].reverse().find(e=>['下载','下载游戏'].includes(e.textContent.trim())&&e.getBoundingClientRect().width>0);if(e){e.click();return true}return false})()",true);
      await pause(800);row.downloadPublicText=await js(r,'document.body.innerText.slice(0,2200)');
      fs.writeFileSync(path.join(api.root,game.id+'-download.png'),(await wc.capturePage()).toPNG());
      await wc.loadURL(url);await pause(1500);
      row.startClicked=await js(r,"(()=>{const e=[...document.querySelectorAll('button,a,span,div')].reverse().find(e=>e.textContent.trim()==='开始游戏'&&e.getBoundingClientRect().width>0);if(e){e.click();return true}return false})()",true);
      await pause(1800);row.afterStart={origin:originOf(wc.getURL()),popupCount:r.popups.size,publicText:await js(r,'document.body.innerText.slice(-2000)')};
      fs.writeFileSync(path.join(api.root,game.id+'-start.png'),(await wc.capturePage()).toPNG());
    }catch(e){row.error=e.message;}
    rows.push(row);
  }
  fs.writeFileSync(path.join(api.root,'report.json'),JSON.stringify({versions:process.versions,rows},null,2));
}
function originOf(url){try{return new URL(url).origin}catch{return ''}}
module.exports={run};
