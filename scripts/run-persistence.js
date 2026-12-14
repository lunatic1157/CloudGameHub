const {spawn}=require('node:child_process');const fs=require('node:fs');const path=require('node:path');
const {fixture}=require('../tests/fixture');
async function run(){
  const root=path.resolve('output',`persistence-${Date.now()}`);fs.mkdirSync(root,{recursive:true});
  const server=await fixture();const electron=require('electron');const phases=[];
  try{
    for(const phase of ['persist-write','persist-read','persist-logout','persist-check-logout']){
      const env={...process.env,CGH_PROBE:'1',CGH_PROBE_ROOT:root,CGH_PROBE_MODE:phase,CGH_FIXTURE_URL:server.url,CGH_PROBE_SKIP_NOTICE:'1'};delete env.ELECTRON_RUN_AS_NODE;
      await new Promise((resolve,reject)=>{
        const child=spawn(electron,['.'],{env,stdio:'inherit',windowsHide:true});
        const timer=setTimeout(()=>{child.kill();reject(new Error('Persistence phase timed out: '+phase));},45000);
        child.on('error',error=>{clearTimeout(timer);reject(error);});
        child.on('exit',code=>{clearTimeout(timer);if(code!==0||fs.existsSync(path.join(root,'failure.txt')))reject(new Error(fs.existsSync(path.join(root,'failure.txt'))?fs.readFileSync(path.join(root,'failure.txt'),'utf8'):'Electron exited '+code));else resolve();});
      });
      phases.push(JSON.parse(fs.readFileSync(path.join(root,phase+'.json'),'utf8')));
    }
    const report={status:'PASS',processLaunches:phases.length,phases,limits:'Synthetic website persistence only; real official login expiry is controlled by the provider.'};
    fs.writeFileSync(path.join(root,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
  }finally{server.close();console.log('Evidence:',root);}
}
run().catch(error=>{console.error(error);process.exitCode=1});
