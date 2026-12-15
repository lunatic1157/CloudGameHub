'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const repo=path.resolve(__dirname,'..');
const files=execFileSync('git',['ls-files','--cached','-z'],{cwd:repo,encoding:'utf8'}).split('\0').filter(Boolean);
if(!files.length)throw Error('Stage the intended public files before running the publication audit.');
const allowed=/^(src\/|tests\/|scripts\/|installer\/|\.github\/|AGENTS\.md$|config\/electron-checksums\.json$|docs\/(screenshots\/[^/]+\.png$|releases\/v[\d.]+\.md$|(?:BUILD|USER_GUIDE|COMPATIBILITY|DEPENDENCIES|DECISIONS|DESIGN_SIMPLICITY_v01|FEEDBACK|PRODUCT_PLAN_v01|PROJECT_STATUS)\.md$|milestones\/[^/]+\.md$|handoffs\/[^/]+\.md$)|(?:README|SECURITY|CONTRIBUTING|CHANGELOG)\.md$|LICENSE$|package(?:-lock)?\.json$|\.gitignore$|\.gitattributes$)/;
const errors=[];let links=0;
for(const file of files){
 if(!allowed.test(file))errors.push('Unexpected public file: '+file);
 if(/\.(png|ico)$/.test(file))continue;
 const text=execFileSync('git',['show',':'+file],{cwd:repo,encoding:'utf8'});
 if(/(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(text))errors.push('Potential credential in '+file);
 if(/(?:[A-Z]:[\\/](?:Users|CloudGameHub|CloudGameHub_Backups)[\\/])/.test(text))errors.push('Machine-specific path in '+file);
 if(file.endsWith('.md')){
  const targets=[...text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)|(?:src|href)="([^"]+)"/g)];
  for(const match of targets){const target=(match[1]||match[2]).split('#')[0];if(!target||/^(?:https?:|mailto:)/.test(target))continue;links++;const resolved=path.resolve(repo,path.dirname(file),target);if(!resolved.startsWith(repo+path.sep)||!fs.existsSync(resolved))errors.push('Broken local link: '+file+' -> '+target);}
 }
}
if(errors.length)throw Error(errors.join('\n'));
console.log(`Public source audit passed: ${files.length} files, ${links} local links, no unexpected paths or credential patterns.`);
