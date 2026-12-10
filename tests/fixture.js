const http=require('node:http');
const html=`<!doctype html><meta charset="utf-8"><title>CloudGameHub lifecycle fixture</title><link rel="icon" href="/fixture-icon.ico">
<style>body{font:18px Segoe UI;background:#142631;color:#b9ecdb;padding:35px}button,input{padding:10px;margin:8px}video{width:420px;border:1px solid #73c7a9}small{display:block}</style>
<h1>本地生命周期验证页</h1><p>模拟登录、排队、认证弹窗与 WebRTC 视频，不是官方云游戏。</p>
<input id="user" placeholder="account"><button id="login">Login</button><button id="logout">Logout</button><button id="rtc">WebRTC video</button><button id="lock">Pointer lock</button><button id="fs">HTML fullscreen</button>
<form action="/auth" target="auth" method="POST"><input type="hidden" name="proof" value="post-preserved"><button id="auth">Authentication POST popup</button></form><video id="video" autoplay muted playsinline></video><small id="state"></small>
<script>
window.nonce=crypto.randomUUID();window.ticks=0;window.authResult='';window.keyLog=[];
document.addEventListener('keydown',e=>keyLog.push(e.key));
const source=new EventSource('/events');source.onmessage=()=>{ticks++;document.getElementById('state').textContent='Queue ticks: '+ticks+' / '+nonce};
const dbReady=new Promise(resolve=>{const r=indexedDB.open('fixture',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>resolve(r.result)});
window.dbWrite=async value=>{const db=await dbReady;return new Promise(resolve=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').put(value,'user');t.oncomplete=resolve})};
window.dbRead=async()=>{const db=await dbReady;return new Promise(resolve=>{const r=db.transaction('kv').objectStore('kv').get('user');r.onsuccess=()=>resolve(r.result||'')})};
document.getElementById('login').onclick=()=>{const user=document.getElementById('user').value;document.cookie='account='+user+'; Max-Age=604800; path=/; SameSite=Lax';localStorage.user=user;sessionStorage.user=user;dbWrite(user)};
document.getElementById('logout').onclick=()=>{document.cookie='account=; Max-Age=0; path=/';localStorage.clear();sessionStorage.clear();dbWrite('')};
window.addEventListener('message',event=>{if(event.origin===location.origin)authResult=event.data});
window.startRTC=async()=>{
 const canvas=document.createElement('canvas');canvas.width=400;canvas.height=220;const ctx=canvas.getContext('2d');let n=0;
 setInterval(()=>{ctx.fillStyle='#234956';ctx.fillRect(0,0,400,220);ctx.fillStyle='#b9ecdb';ctx.font='30px sans-serif';ctx.fillText('RTC frame '+n++,35,115)},30);
 window.pc1=new RTCPeerConnection();window.pc2=new RTCPeerConnection();pc1.onicecandidate=e=>e.candidate&&pc2.addIceCandidate(e.candidate);pc2.onicecandidate=e=>e.candidate&&pc1.addIceCandidate(e.candidate);
 pc2.ontrack=e=>document.getElementById('video').srcObject=e.streams[0];const stream=canvas.captureStream(30);stream.getTracks().forEach(t=>pc1.addTrack(t,stream));
 await pc1.setLocalDescription(await pc1.createOffer());await pc2.setRemoteDescription(pc1.localDescription);await pc2.setLocalDescription(await pc2.createAnswer());await pc1.setRemoteDescription(pc2.localDescription);
};
document.getElementById('rtc').onclick=startRTC;document.getElementById('lock').onclick=()=>document.body.requestPointerLock();document.getElementById('fs').onclick=()=>document.documentElement.requestFullscreen();
</script>`;
async function fixture() {
  let loads=0;const connections=new Set();
  const server=http.createServer((req,res)=>{
    if(req.url==='/fixture-icon.ico'){res.writeHead(200,{'Content-Type':'image/x-icon','Cache-Control':'no-store'});res.end(require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/ui/assets/cloud.ico')));return;}
    if(req.url==='/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});const t=setInterval(()=>res.write('data: tick\n\n'),100);connections.add(res);req.on('close',()=>{clearInterval(t);connections.delete(res)});return;}
    if(req.url==='/auth'){let body='';req.on('data',b=>body+=b);req.on('end',()=>{res.writeHead(200,{'Content-Type':'text/html'});res.end('<title>Auth fixture</title><p>POST received</p><script>window.received='+JSON.stringify(body)+'; window.opener.postMessage(window.received, location.origin)</script>')});return;}
    if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return;}
    if(req.url==='/releases'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify([{tag_name:'v9.9.9',draft:false,prerelease:true,html_url:'https://github.com/lunatic1157/CloudGameHub/releases/tag/v9.9.9',published_at:'2026-12-10T00:00:00Z'},{tag_name:'v9.9.8',draft:true,html_url:'https://github.com/lunatic1157/CloudGameHub/releases/tag/v9.9.8'}]));return;}
    loads++;res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {url:'http://127.0.0.1:'+server.address().port,loads:()=>loads,close:()=>{for(const c of connections)c.end();server.closeAllConnections();server.close();}};
}
module.exports={fixture};
