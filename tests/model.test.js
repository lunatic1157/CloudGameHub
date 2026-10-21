const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {Store,validUrl,blockedShortcut}=require('../src/model');
test('blank catalog, import/edit/remove and display settings survive restart',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cgh-store-'));
  try {
    const s=new Store(root);assert.deepEqual(s.data.games,[]);
    s.upsert({name:'测试游戏',url:'https://example.com/cloud'});
    const id=s.data.games[0].id;
    s.upsert({id,name:'改名',url:'https://example.com/play'});
    s.data.settings.fullscreen=true;s.save();
    const next=new Store(root);assert.equal(next.data.games.length,1);assert.equal(next.data.games[0].id,id);assert.equal(next.data.games[0].name,'改名');assert.equal(next.data.settings.fullscreen,true);
    next.data.games=[];next.save();assert.equal(new Store(root).data.games.length,0);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('reject non-HTTPS, embedded credentials, dangerous protocols and invalid config without overwriting',()=>{
  for(const url of ['file:///C:/Windows','javascript:alert(1)','http://example.com','https://a:b@example.com']) assert.throws(()=>validUrl(url));
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cgh-corrupt-'));const file=path.join(root,'catalog.json');
  try {fs.writeFileSync(file,'{bad');assert.throws(()=>new Store(root));assert.equal(fs.readFileSync(file,'utf8'),'{bad');}
  finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('suppress browser shortcuts while keeping clipboard, IME, escape and OS switching',()=>{
  const key=(key,extra={})=>blockedShortcut({key,...extra});
  for(const k of ['r','l','+','-','0','p']) assert.equal(key(k,{control:true}),true);
  for(const k of ['c','v','x','a','z']) assert.equal(key(k,{control:true}),false);
  assert.equal(key('F5'),true);assert.equal(key('F12'),true);
  assert.equal(key('Escape'),false);assert.equal(key('Tab',{alt:true}),false);assert.equal(key('Process'),false);
});
test('favicon cache survives restart and name edits but cannot cross website origins',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cgh-icons-'));
  try{
    const s=new Store(root);s.upsert({name:'图标测试',url:'https://example.com/cloud'});const game=s.data.games[0];
    const icon='data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../src/ui/assets/cloud.png')).toString('base64');
    assert.equal(s.setIcon(game.id,game.url,icon),true);
    assert.equal(new Store(root).data.games[0].icon,icon);
    assert.equal(s.setIcon(game.id,game.url,'https://bad.example/icon.png'),false);
    assert.equal(s.setIcon(game.id,'https://other.example/',icon),false);
    s.upsert({id:game.id,name:'改名',url:'https://example.com/changed'});assert.equal(s.data.games[0].icon,icon);
    s.upsert({id:game.id,name:'换网站',url:'https://other.example/'});assert.equal(s.data.games[0].icon,undefined);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
