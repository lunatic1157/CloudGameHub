// Render the repository-native SVG into Windows icon sizes; no image generation service.
const fs=require('node:fs');const path=require('node:path');
if(!process.versions.electron){
  const {spawnSync}=require('node:child_process');const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  const run=spawnSync(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true});process.exitCode=run.status;
}else{
  const {app,BrowserWindow}=require('electron');
  const assets=path.resolve(__dirname,'../src/ui/assets');
  const output=path.resolve(__dirname,'../output/icon-render');fs.mkdirSync(output,{recursive:true});app.setPath('userData',output);
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({show:false,width:256,height:256,webPreferences:{sandbox:true,contextIsolation:true,offscreen:true}});
    await win.loadURL('data:text/html,<meta charset="utf-8">');
    const svg='data:image/svg+xml;base64,'+fs.readFileSync(path.join(assets,'cloud.svg')).toString('base64');
    const sizes=[16,24,32,48,64,128,256];
    const urls=await win.webContents.executeJavaScript(`(async()=>{const img=new Image();img.src=${JSON.stringify(svg)};await img.decode();return ${JSON.stringify(sizes)}.map(s=>{const c=document.createElement('canvas');c.width=c.height=s;c.getContext('2d').drawImage(img,0,0,s,s);return c.toDataURL('image/png')})})()`);
    const buffers=urls.map(url=>Buffer.from(url.split(',')[1],'base64'));
    fs.writeFileSync(path.join(assets,'cloud.png'),buffers.at(-1));
    const head=Buffer.alloc(6+sizes.length*16);head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4);let offset=head.length;
    buffers.forEach((b,i)=>{const p=6+i*16;head[p]=head[p+1]=sizes[i]===256?0:sizes[i];head.writeUInt16LE(1,p+4);head.writeUInt16LE(32,p+6);head.writeUInt32LE(b.length,p+8);head.writeUInt32LE(offset,p+12);offset+=b.length;});
    fs.writeFileSync(path.join(assets,'cloud.ico'),Buffer.concat([head,...buffers]));win.destroy();app.quit();
  }).catch(error=>{console.error(error);app.exit(1)});
}
