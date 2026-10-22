const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {Menu}=require('electron');
const {fixture}=require('./fixture');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){const end=Date.now()+10000;while(Date.now()<end){if(await check())return;await pause(50);}throw Error('Keyboard probe timed out');}
async function run(api){
  const f=await fixture();const childFixture=await fixture();const checks=[];const traces=[];
  const check=(name,passed)=>{assert.ok(passed,name);checks.push(name);fs.writeFileSync(path.join(api.root,'progress.json'),JSON.stringify(checks,null,2));};
  try{
    api.store.upsert({name:'Keyboard fixture',url:f.url});
    const r=api.select(api.store.data.games[0].id);const wc=r.view.webContents;
    const js=code=>wc.executeJavaScript(code);
    await until(()=>!wc.isLoading()&&wc.getURL()===f.url+'/');
    const host=api.launchRecord(r);await pause(400);host.win.focus();wc.focus();
    await until(()=>js('document.hasFocus()'));await pause(100);
    check('application has no browser menu commands',Menu.getApplicationMenu()===null);
    await js(`history.pushState({},'', '/previous');history.pushState({},'', '/current');
      window.keyboardEvents=[];
      for(const type of ['keydown','keyup'])window.addEventListener(type,e=>keyboardEvents.push({type,key:e.key,ctrl:e.ctrlKey,shift:e.shiftKey,alt:e.altKey,trusted:e.isTrusted,prevented:e.defaultPrevented}));
      document.activeElement.blur();`);
    const nonce=await js('nonce');const url=wc.getURL();const zoom=wc.getZoomFactor();
    let found=0;wc.on('found-in-page',()=>found++);
    const cases=[{key:'A',modifiers:[]},
      ...['F5','F12','Escape'].map(key=>({key,modifiers:[]})),
      ...['Left','Right','Home'].map(key=>({key,modifiers:['alt']})),
      ...['R','L','N','T','W','P','S','O','F','H','J','U','-','=','0','numadd','numsub'].map(key=>({key,modifiers:['control']})),
      {key:'+',modifiers:['control','shift']},
      ...['R','N','T','W','I','J','C'].map(key=>({key,modifiers:['control','shift']}))
    ];
    for(const {key,modifiers} of cases){
      await js('keyboardEvents=[]');
      wc.sendInputEvent({type:'keyDown',keyCode:key,modifiers});
      wc.sendInputEvent({type:'keyUp',keyCode:key,modifiers});
      await pause(70);
      const events=await js('keyboardEvents');const label=[...modifiers,key].join('+');
      traces.push({label,events});
      fs.writeFileSync(path.join(api.root,'keyboard-events.json'),JSON.stringify(traces,null,2));
      check(`${label} delivers trusted keydown and keyup`,events.length===2&&events[0].type==='keydown'&&events[1].type==='keyup'&&events.every(e=>e.key&&e.trusted&&!e.prevented&&e.ctrl===modifiers.includes('control')&&e.shift===modifiers.includes('shift')&&e.alt===modifiers.includes('alt')));
      check(`${label} preserves page, URL, zoom and window`,await js('nonce')===nonce&&wc.getURL()===url&&wc.getZoomFactor()===zoom&&!host.win.isDestroyed()&&!wc.isDevToolsOpened()&&api.games.size===1&&r.popups.size===0&&found===0);
    }
    // Input editing still works without reintroducing menu accelerators.
    await js("document.getElementById('user').value='editable';document.getElementById('user').focus()");
    wc.sendInputEvent({type:'keyDown',keyCode:'A',modifiers:['control']});wc.sendInputEvent({type:'keyUp',keyCode:'A',modifiers:['control']});
    await pause(100);
    check('Ctrl+A still selects text in website inputs',await js("document.getElementById('user').selectionEnd-document.getElementById('user').selectionStart===8"));
    api.launcher.hide();
    wc.sendInputEvent({type:'keyDown',keyCode:'L',modifiers:['control','shift']});wc.sendInputEvent({type:'keyUp',keyCode:'L',modifiers:['control','shift']});
    await until(()=>api.launcher.isVisible());check('Ctrl+Shift+L restores launcher without closing game',!host.win.isDestroyed());
    host.win.focus();wc.focus();await js("document.getElementById('user').focus()");await until(()=>js('document.hasFocus()'));
    // Cross-origin game frames receive the original events too, without injected
    // DOM cancellation or a privileged bridge in the website.
    await js(`(()=>{const frame=document.createElement('iframe');frame.id='keyboard-frame';frame.src=${JSON.stringify(childFixture.url)};document.body.append(frame)})()`);
    await until(()=>wc.mainFrame.frames.some(frame=>frame.url===childFixture.url+'/'));
    const frame=wc.mainFrame.frames.find(frame=>frame.url===childFixture.url+'/');
    await until(()=>frame.executeJavaScript("typeof nonce==='string'"));
    await js("document.getElementById('keyboard-frame').focus()");
    await until(()=>frame.executeJavaScript('document.hasFocus()'));
    const childNonce=await frame.executeJavaScript('nonce');
    for(const [key,modifiers] of [['F5',[]],['R',['control']],['W',['control']],['C',['control','shift']]]){
      await frame.executeJavaScript('keyLog=[]');
      wc.sendInputEvent({type:'keyDown',keyCode:key,modifiers});wc.sendInputEvent({type:'keyUp',keyCode:key,modifiers});await pause(100);
      check(`${[...modifiers,key].join('+')} reaches cross-origin game frame without reload`,await frame.executeJavaScript('keyLog.length===1')&&await frame.executeJavaScript('nonce')===childNonce&&await js('nonce')===nonce);
    }
    await js("document.getElementById('keyboard-frame').remove()");wc.focus();
    wc.sendInputEvent({type:'keyDown',keyCode:'F11'});wc.sendInputEvent({type:'keyUp',keyCode:'F11'});
    await until(()=>host.win.isFullScreen());check('F11 retains application fullscreen control',true);
    wc.sendInputEvent({type:'keyDown',keyCode:'F11'});wc.sendInputEvent({type:'keyUp',keyCode:'F11'});
    await until(()=>!host.win.isFullScreen());await pause(500);
    fs.writeFileSync(path.join(api.root,'report.json'),JSON.stringify({status:'PASS',versions:process.versions,checks,limits:['Local synthetic input events; official cloud-game forwarding, physical browser/media keys and Windows system shortcuts are not acceptance-tested.']},null,2));
    host.win.close();
  }finally{f.close();childFixture.close();}
}
module.exports={run};
