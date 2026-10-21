'use strict';
const $=id=>document.getElementById(id);
let state={},editing=null,railSignature='',lastNotice='';
async function command(name,payload){
  const result=await window.hub.command(name,payload);
  if(!result.ok){notify(result.error);throw new Error(result.error);}
  return result.data;
}
function button(text,action){const b=document.createElement('button');b.textContent=text;b.onclick=()=>action().catch(()=>{});return b;}
async function openDialog(id){await command('overlay',true);if(!$(id).open)$(id).showModal();}
async function closeDialog(id){$(id).close();if(!document.querySelector('dialog[open]'))await command('overlay',false);}
function notify(message){$('feedback-message').textContent=message;openDialog('feedback').catch(()=>{});}
function render(s){
  state=s;document.body.classList.toggle('is-game',!!s.gameWindow);document.body.classList.toggle('is-fullscreen',!!(s.gameWindow&&s.fullscreen));
  for(const e of document.querySelectorAll('.launcher-only'))e.hidden=!!s.gameWindow;
  for(const e of document.querySelectorAll('.game-only'))e.hidden=!s.gameWindow;
  $('launcher').hidden=!!s.gameWindow;
  if(s.gameWindow){$('title').textContent=s.name;return;}
  const signature=JSON.stringify([s.selected,s.games]);
  if(railSignature!==signature){
    railSignature=signature;$('games').replaceChildren();
    for(const game of s.games){
      const b=button('',()=>command('select',game.id));b.className='game-item'+(game.id===s.selected?' active':'');b.title=game.name;b.setAttribute('aria-label',game.name);b.setAttribute('aria-pressed',String(game.id===s.selected));
      const icon=document.createElement('img');icon.src=game.icon||'assets/cloud.svg';icon.alt='';icon.draggable=false;if(!game.icon)icon.className='fallback';
      icon.onerror=()=>{if(icon.className!=='fallback'){icon.className='fallback';icon.src='assets/cloud.svg';}};b.append(icon);$('games').append(b);
    }
  }
  const g=s.games.find(game=>game.id===s.selected);$('empty').hidden=!!g;$('launch').disabled=!g;
  for(const id of ['external','retry','edit','page-indicator'])$(id).hidden=!g;
  const status=s.pageStatus||'正在加载官网…';$('page-indicator').title=status;$('page-indicator').dataset.status=status.includes('失败')||status.includes('退出')?'error':status.includes('正在')?'loading':'ready';
  $('full').checked=s.settings.fullscreen;$('windowed').checked=!s.settings.fullscreen;$('version').textContent=`CloudGameHub ${s.version}`;
  $('windows').hidden=s.windows.length===0;$('window-count').textContent=s.windows.length;$('windows').title=`已打开窗口 · ${s.windows.length}`;
  $('running').replaceChildren();
  for(const w of s.windows){const row=document.createElement('div');row.className='run-row';const name=document.createElement('span');name.textContent=w.name;row.append(name,button('切回',()=>command('focusWindow',w.id)),button('关闭',()=>command('closeWindow',w.id)));$('running').append(row);}
  if(!s.windows.length){const empty=document.createElement('p');empty.textContent='暂无游戏窗口';$('running').append(empty);}
  if(s.notice!==lastNotice){lastNotice=s.notice;if(s.notice&&!s.notice.startsWith('当前网页'))notify(s.notice);}
}
async function editor(game=null){
  editing=game?.id||null;$('name').value=game?.name||'';$('url').value=game?.url||'';$('remove').hidden=!game;$('form-error').textContent='';$('editor-title').textContent=game?'编辑游戏':'导入游戏';await openDialog('editor');$('name').focus();
}
for(const id of ['add','first-add'])$(id).onclick=()=>editor().catch(()=>{});
$('edit').onclick=()=>editor(state.games.find(g=>g.id===state.selected)).catch(()=>{});
$('settings').onclick=()=>openDialog('preferences').catch(()=>{});
$('windows').onclick=()=>openDialog('window-list').catch(()=>{});
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>closeDialog(b.dataset.close).catch(()=>{});
for(const d of document.querySelectorAll('dialog'))d.addEventListener('cancel',event=>{event.preventDefault();closeDialog(d.id).catch(()=>{});});
$('game-form').onsubmit=async event=>{event.preventDefault();try{await command('saveGame',{id:editing,name:$('name').value,url:$('url').value});await closeDialog('editor');}catch(error){$('form-error').textContent=error.message;}};
$('remove').onclick=async()=>{$('editor').close();await openDialog('confirm-remove');};
$('confirm-delete').onclick=async()=>{await command('removeGame',editing);await closeDialog('confirm-remove');};
for(const id of ['full','windowed'])$(id).onchange=()=>command('settings',{fullscreen:$('full').checked}).catch(()=>{});
for(const [id,cmd]of [['launch','launch'],['retry','retry'],['external','external'],['fullscreen','fullscreen'],['show-launcher','showLauncher']])$(id).onclick=()=>command(cmd).catch(()=>{});
window.hub.onState(render);command('state').then(render).catch(()=>{});
