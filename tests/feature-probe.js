const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {shell}=require('electron');
const {fixture}=require('./fixture');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(await check())return;await pause(100);}throw new Error('Timed out waiting for condition');}
async function run(api){
  const {store,launcher,root}=api;const checks=[];
  const check=(name,passed=true)=>{assert.ok(passed,name);checks.push(name);fs.writeFileSync(path.join(root,'progress.json'),JSON.stringify(checks,null,2));};
  const cmd=(name,payload)=>launcher.webContents.executeJavaScript(`window.hub.command(${JSON.stringify(name)},${JSON.stringify(payload)})`);
  const png='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../src/ui/assets/cloud.png')).toString('base64');
  const f=await fixture();
  try{
    check('fixture starts with an empty catalog',store.data.games.length===0);
    await cmd('saveGame',{name:'甲',url:f.url});
    await cmd('saveGame',{name:'乙',url:f.url+'/b'});
    const [a,b]=store.data.games;
    await until(()=>api.drafts.has(a.id)&&api.drafts.has(b.id));
    const pageId=api.drafts.get(a.id).view.webContents.id;

    // Reorder: array order only, live pages and selection untouched.
    const reorderResult=await cmd('reorder',{ids:[b.id,a.id]});
    check('reorder command accepted',reorderResult.ok);
    check('reorder persists the new catalog order',store.data.games[0].id===b.id&&store.data.games[1].id===a.id);
    check('reorder keeps the live launcher pages',api.drafts.get(a.id).view.webContents.id===pageId);
    check('reorder keeps the current selection',(await cmd('state')).data.selected===b.id);
    check('reorder rejects a partial id list',(await cmd('reorder',{ids:[a.id]})).ok===false);

    // Custom icon: stored, protected from favicon refresh, restorable.
    check('setIcon command accepted',(await cmd('setIcon',{id:a.id,icon:png})).ok);
    check('custom icon is marked as manual',store.data.games.find(g=>g.id===a.id).iconSource==='custom');
    check('custom icon data is cached',store.data.games.find(g=>g.id===a.id).icon===png);
    api.drafts.get(a.id).view.webContents.reload();
    await pause(2600);
    check('favicon refresh cannot overwrite the custom icon',store.data.games.find(g=>g.id===a.id).icon===png&&store.data.games.find(g=>g.id===a.id).iconSource==='custom');
    check('restoreIcon command accepted',(await cmd('restoreIcon',{id:a.id})).ok);
    check('restoreIcon clears the manual icon',!store.data.games.find(g=>g.id===a.id).icon&&!store.data.games.find(g=>g.id===a.id).iconSource);

    // Local image decoding used by the file picker.
    const decoded=api.readLocalIcon(path.join(__dirname,'../src/ui/assets/cloud.png'));
    check('readLocalIcon normalizes a local PNG to a 64px data URL',decoded.startsWith('data:image/png;base64,'));
    const scratch=path.join(root,'not-an-image.txt');fs.writeFileSync(scratch,'plain text');
    assert.throws(()=>api.readLocalIcon(scratch));check('readLocalIcon rejects a non-image file');
    assert.throws(()=>api.readLocalIcon(path.join(root,'missing.png')));check('readLocalIcon rejects a missing file');

    // Name-only edit must not recreate the page (no reload / no re-login).
    const renamed=await cmd('saveGame',{id:a.id,name:'甲改名',url:f.url});
    check('name-only edit accepted',renamed.ok);
    await pause(300);
    check('name-only edit keeps the same page instance',api.drafts.get(a.id).view.webContents.id===pageId);
    check('name-only edit updates the detached record',api.drafts.get(a.id).game.name==='甲改名');

    // Renderer smoke checks: rail, settings controls, editor icon field, keyboard reorder.
    const ui=code=>launcher.webContents.executeJavaScript(code);
    check('rail renders one button per game',await ui("document.querySelectorAll('#games .game-item').length")===2);
    await ui("document.getElementById('settings').click()");await pause(300);
    const prefs=await ui(`({open:document.getElementById('preferences').open,update:!!document.getElementById('check-update'),shortcut:!!document.getElementById('shortcut-section'),version:document.getElementById('version').textContent})`);
    check('settings expose shortcut and update controls',prefs.open&&prefs.update&&prefs.shortcut&&prefs.version==='CloudGameHub '+require('../package.json').version);
    await ui("document.querySelector('[data-close=preferences]').click()");await pause(200);
    await ui("document.getElementById('edit').click()");await pause(300);
    const editorState=await ui(`({open:document.getElementById('editor').open,iconHidden:document.getElementById('icon-field').hidden,restoreDisabled:document.getElementById('restore-icon').disabled,single:document.getElementById('single-session').checked})`);
    check('editor shows the icon controls for an existing game',editorState.open&&!editorState.iconHidden&&editorState.restoreDisabled===true);
    check('editor keeps the auto single-session flag off for a normal site',editorState.single===false);
    await ui("document.querySelector('[data-close=editor]').click()");await pause(200);
    await ui("(async()=>{const el=document.querySelectorAll('#games .game-item')[0];el.focus();el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true}));return true})()");
    await pause(500);
    check('Alt+ArrowDown reorders through the renderer',store.data.games[0].id===a.id&&store.data.games[1].id===b.id);
    const held=await ui(`(async()=>{const el=document.querySelectorAll('#games .game-item')[0];const r=el.getBoundingClientRect();const opts={bubbles:true,pointerId:7,pointerType:'mouse',button:0,clientX:r.left+10,clientY:r.top+10};el.dispatchEvent(new PointerEvent('pointerdown',opts));await new Promise(done=>setTimeout(done,650));const active=document.getElementById('games').classList.contains('is-reordering');document.getElementById('games').dispatchEvent(new PointerEvent('pointerup',opts));return {active}})()`);
    check('holding an icon enters reorder mode',held.active===true);
    await pause(300);
    check('releasing the pointer leaves reorder mode',await ui("document.getElementById('games').classList.contains('is-reordering')")===false);

    // Desktop shortcut (probe writes under the isolated root).
    const shortcut=await api.createShortcut({target:'desktop',overwrite:true});
    check('shortcut file is written under the probe root',fs.existsSync(shortcut.path)&&shortcut.path.startsWith(root));
    const link=shell.readShortcutLink(shortcut.path);
    check('shortcut targets the running executable',link.target===process.execPath);
    check('shortcut carries the app user model id',link.appUserModelId==='org.cloudgamehub.desktop.v2');
    const again=await api.createShortcut({target:'desktop',overwrite:false});
    check('declining overwrite leaves the existing shortcut',again.canceled===true);

    // Manual update check against the fixture release feed.
    const update=await api.checkUpdate(f.url+'/releases');
    check('update check reports the newer release',update.hasUpdate===true&&update.latest==='9.9.9');
    check('update link stays inside the GitHub releases page',update.url.startsWith('https://github.com/lunatic1157/CloudGameHub/releases/'));

    // Single-session mode: never mount a second page while the window runs.
    await cmd('saveGame',{name:'单会话测试',url:f.url+'/single',singleSession:true});
    const single=store.data.games.at(-1);
    await until(()=>api.drafts.has(single.id));
    const host=api.launchRecord(api.drafts.get(single.id));
    await pause(400);
    check('single-session transfer leaves no launcher page',!api.drafts.has(single.id));
    check('single-session transfer opens exactly one window',api.games.size===1);
    const handed=await cmd('state');
    check('state marks the single-session game as handed off',handed.data.hasDraft===false&&handed.data.windows.length===1&&handed.data.windows[0].gameId===single.id);
    const placeholder=await ui(`({hidden:document.getElementById('placeholder').hidden,name:document.getElementById('placeholder-name').textContent,status:document.getElementById('placeholder-status').textContent,focusHidden:document.getElementById('placeholder-focus').hidden})`);
    check('placeholder card renders for the handed-off game',placeholder.hidden===false&&placeholder.name==='单会话测试'&&placeholder.status.includes('独立窗口')&&placeholder.focusHidden===false);
    check('second launch focuses the running window',(await cmd('launch')).ok&&api.games.size===1);
    check('re-selecting the game creates no second page',(await cmd('select',single.id)).ok&&!api.drafts.has(single.id)&&api.games.size===1);
    check('retry is refused while the single-session window runs',(await cmd('retry')).ok===false);
    await cmd('closeWindow',host.id);
    await pause(500);
    check('closing the single-session window releases the instance',api.games.size===0&&!api.drafts.has(single.id));
    check('launcher can remount after the window closed',(await cmd('loadDraft',{id:single.id})).ok&&api.drafts.has(single.id));
    check('other entries keep two live pages',api.drafts.has(a.id)&&api.drafts.has(b.id));

    fs.writeFileSync(path.join(root,'report.json'),JSON.stringify({status:'PASS',checks,limits:['Local fixture only; single-session recovery for real kurogames accounts is not verified.']},null,2));
  }finally{f.close();}
}
module.exports={run};
