'use strict';
const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');const {spawnSync}=require('node:child_process');
async function run(){
  if(process.platform!=='win32')throw new Error('Run Windows x64 packaging on Windows (runtime download and resource stamping).');
  const repo=path.resolve(__dirname,'..');const pkg=require('../package.json');
  const runtime=require('../config/electron-checksums.json');
  if(runtime.version!==pkg.devDependencies.electron)throw Error('Update the official Electron checksums with the runtime version.');
  // Whitelist staging: never package working directory, output evidence or appData.
  fs.mkdirSync(path.join(repo,'output'),{recursive:true});
  const stage=fs.mkdtempSync(path.join(repo,'output','package-'));
  fs.cpSync(path.join(repo,'src'),path.join(stage,'src'),{recursive:true});
  fs.copyFileSync(path.join(repo,'LICENSE'),path.join(stage,'LICENSE'));
  fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:pkg.name,productName:pkg.productName,version:pkg.version,description:pkg.description,main:pkg.main,license:pkg.license}));
  const {packager}=await import('@electron/packager');
  const targets=await packager({dir:stage,out:path.join(repo,'app'),name:'CloudGameHub',platform:'win32',arch:'x64',
    electronVersion:pkg.devDependencies.electron,download:{checksums:runtime.checksums},asar:true,prune:false,icon:path.join(repo,'src/ui/assets/cloud.ico'),
    overwrite:true,win32metadata:{CompanyName:'CloudGameHub contributors',FileDescription:'Official web cloud game desktop host',ProductName:'CloudGameHub'}});
  const {listPackage}=await import('@electron/asar');
  const files=listPackage(path.join(targets[0],'resources','app.asar'));
  const unexpected=files.filter(f=>!/^[/\\](src([/\\]|$)|LICENSE$|package.json$)/.test(f));
  if(unexpected.length)throw new Error('Unexpected packaged content: '+unexpected.join(','));
  const documents=['README.md','SECURITY.md','CONTRIBUTING.md','CHANGELOG.md','docs/USER_GUIDE.md','docs/BUILD.md','docs/COMPATIBILITY.md','docs/DEPENDENCIES.md',
    ...fs.readdirSync(path.join(repo,'docs','screenshots')).filter(f=>f.endsWith('.png')).map(f=>'docs/screenshots/'+f)];
  for(const doc of documents){const destination=path.join(targets[0],doc);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.copyFileSync(path.join(repo,doc),destination);}
  fs.copyFileSync(path.join(repo,'LICENSE'),path.join(targets[0],'LICENSE.app.txt'));
  fs.mkdirSync(path.join(repo,'dist'),{recursive:true});
  const zip=path.join(repo,'dist',`CloudGameHub-${pkg.version}-win-x64.zip`);
  const quote=p=>"'"+p.replaceAll("'","''")+"'";
  const zipped=spawnSync('powershell.exe',['-NoProfile','-Command',`Compress-Archive -LiteralPath ${quote(targets[0])} -DestinationPath ${quote(zip)} -Force`],{stdio:'inherit',windowsHide:true});
  if(zipped.status!==0)throw new Error('ZIP creation failed');
  const sha=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
  fs.writeFileSync(path.join(repo,'dist','SHA256SUMS.txt'),`${sha}  ${path.basename(zip)}\n`);
  fs.copyFileSync(path.join(repo,'docs','releases',`v${pkg.version}.md`),path.join(repo,'dist','RELEASE_NOTES.md'));
  fs.writeFileSync(path.join(repo,'dist','package-audit.json'),JSON.stringify({version:pkg.version,electron:pkg.devDependencies.electron,electronArchiveSHA256:runtime.checksums[`electron-v${runtime.version}-win32-x64.zip`],arch:'x64',appAsarFiles:files,documents,staging:'source allowlist only',zip:path.basename(zip),sha256:sha},null,2));
  console.log('Application:',targets[0]);console.log('ZIP:',zip);console.log('SHA256:',sha);
}
run().catch(e=>{console.error(e);process.exitCode=1});
