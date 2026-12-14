const {spawn}=require('node:child_process');const path=require('node:path');const fs=require('node:fs');
const mode=process.argv[2]||'integration';
const root=path.resolve('output',`${mode}-${Date.now()}`);fs.mkdirSync(root,{recursive:true});
const electron=require('electron');
const env={...process.env,CGH_PROBE:'1',CGH_PROBE_ROOT:root,CGH_PROBE_MODE:mode,CGH_PROBE_SKIP_NOTICE:'1'};delete env.ELECTRON_RUN_AS_NODE;
const child=spawn(electron,['.'],{env,stdio:'inherit',windowsHide:true});
const timer=setTimeout(()=>{fs.writeFileSync(path.join(root,'failure.txt'),'Probe timed out');child.kill();console.error('Probe timed out:',root);},mode==='official'?240000:90000);
child.on('exit',code=>{clearTimeout(timer);for(const f of ['report.json','failure.txt']){const p=path.join(root,f);if(fs.existsSync(p))console.log(fs.readFileSync(p,'utf8'));}console.log('Evidence:',root);process.exitCode=fs.existsSync(path.join(root,'failure.txt'))?1:code;});
