const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const {capture}=require('./ui-probe');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function run(api){
  const {launcher,root}=api;const checks=[],samples=[];
  const check=(name,value)=>{assert.ok(value,name);checks.push(name);};
  async function inspect(label,modal){
    const image=await capture(launcher,path.join(root,label+'.png'));
    const {width,height}=image.getSize(),bitmap=image.toBitmap();
    const metrics=await launcher.webContents.executeJavaScript(`(()=>{const bar=document.getElementById('titlebar').getBoundingClientRect();return {width:innerWidth,height:innerHeight,bar:bar.height,overlay:navigator.windowControlsOverlay.getTitlebarAreaRect().toJSON()}})()`);
    const scale=width/metrics.width;
    // Capture includes the native buttons. Sample both sides of their boundary,
    // away from glyphs, hover targets, rounded corners and dialog shadow.
    const pixel=(x,y)=>{const at=(Math.round(y)*width+Math.round(x))*4;return [...bitmap.subarray(at,at+3)];};
    const left=width*.5,right=width-120*scale;
    const colors={html:pixel(left,15*scale),native:pixel(right,15*scale)};
    check(label+': native buttons match titlebar background',colors.html.every((v,i)=>Math.abs(v-colors.native[i])<=1));
    const edgeRows=[];
    for(let y=Math.round(35*scale);y<Math.round(43*scale);y++)edgeRows.push({y,html:pixel(left,y),native:pixel(right,y)});
    check(label+': native and HTML bottom edges are level',edgeRows.every(row=>row.html.every((v,i)=>Math.abs(v-row.native[i])<=1)));
    if(modal)check(label+': titlebar is visibly dimmed',colors.native.every(v=>v<220));
    samples.push({label,width,height,scale,metrics,colors,edgeRows});
  }
  await inspect('01-restored',false);
  await launcher.webContents.executeJavaScript("document.getElementById('add').click()");await pause(200);
  await inspect('02-import',true);
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=editor]').click()");await pause(200);
  await inspect('03-dialog-closed',false);
  launcher.maximize();await pause(400);await inspect('04-maximized',false);
  await launcher.webContents.executeJavaScript("document.getElementById('settings').click()");await pause(200);
  await inspect('05-maximized-settings',true);
  await launcher.webContents.executeJavaScript("document.querySelector('[data-close=preferences]').click()");await pause(200);
  launcher.unmaximize();launcher.setSize(900,600);await pause(400);await inspect('06-restored-small',false);
  fs.writeFileSync(path.join(root,'report.json'),JSON.stringify({status:'PASS',checks,samples,limits:'Synthetic empty launcher only; own-window capture includes native controls. No user account data.'},null,2));
}
module.exports={run};
