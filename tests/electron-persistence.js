const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function ready(record){
  for(let i=0;i<150;i++){
    if(!record.view.webContents.isLoading()&&await record.view.webContents.executeJavaScript("typeof dbRead==='function'").catch(()=>false))return;
    await pause(100);
  }
  throw new Error('Persistence fixture did not load');
}
async function run(api){
  const phase=process.env.CGH_PROBE_MODE;const checks=[];
  const check=(name,value)=>{assert.ok(value,name);checks.push(name);};
  let game=api.store.data.games[0];
  if(phase==='persist-write'){
    check('fresh persistence test root',!game);
    api.store.upsert({name:'登录持久化测试',url:process.env.CGH_FIXTURE_URL});
    game=api.store.data.games[0];
  }
  assert.ok(game,'Imported game retained across process restart');
  const record=api.drafts.get(game.id)||api.select(game.id);await ready(record);
  const js=code=>record.view.webContents.executeJavaScript(code);
  if(phase==='persist-write'){
    await js("document.getElementById('user').value='remembered';document.getElementById('login').click();dbWrite('remembered')");
    check('website creates persistent login data',await js("(async()=>document.cookie==='account=remembered' && localStorage.user==='remembered' && (await dbRead())==='remembered')()"));
  }else if(phase==='persist-read'){
    check('persistent cookie restored after full process restart',await js("document.cookie==='account=remembered'"));
    check('localStorage restored after full process restart',await js("localStorage.user==='remembered'"));
    check('IndexedDB restored after full process restart',await js("dbRead()") === 'remembered');
    check('sessionStorage remains page-scoped',await js("!sessionStorage.user"));
    api.store.upsert({name:'不同条目同源测试',url:process.env.CGH_FIXTURE_URL});
    const other=api.select(api.store.data.games.at(-1).id);await ready(other);
    check('different imported games keep separate sessions',other.session!==record.session);
    check('same-origin different game entry does not inherit login',await other.view.webContents.executeJavaScript("document.cookie==='' && !localStorage.user"));
  }else if(phase==='persist-logout'){
    check('login survives a second restart',await js("document.cookie==='account=remembered'"));
    await js("document.getElementById('logout').click();dbWrite('')");
    check('manual website logout clears login data',await js("(async()=>document.cookie==='' && !localStorage.user && (await dbRead())==='')()"));
  }else if(phase==='persist-check-logout'){
    check('manual logout remains logged out after restart',await js("(async()=>document.cookie==='' && !localStorage.user && (await dbRead())==='')()"));
  }else throw new Error('Unexpected persistence phase');
  check('session uses disk storage outside application code',record.session.isPersistent()&&record.session.getStoragePath().startsWith(api.root));
  // main.js must flush storage and cookies and exit before the next phase is spawned.
  fs.writeFileSync(path.join(api.root,phase+'.json'),JSON.stringify({phase,status:'PASS',checks},null,2));
}
module.exports={run};
