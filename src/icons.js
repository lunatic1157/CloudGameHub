'use strict';
const {app,nativeImage}=require('electron');
const fs=require('node:fs');const path=require('node:path');const {randomUUID}=require('node:crypto');
const {validIcon}=require('./model');
const MAX_BYTES=1024*1024;
async function fetchIcon(ses, url, allowed, debug=()=>{}) {
  if (!allowed(url)) return null;
  const parsed=new URL(url);if(parsed.username||parsed.password||url.length>4096)return null;
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6000);
  try{
    // No third-party favicon lookup service and no account cookies in icon requests.
    let current=url,response;
    for(let redirects=0;redirects<=3;redirects++){
      const target=new URL(current);
      if(!allowed(current)||target.username||target.password)return null;
      response=await ses.fetch(current,{credentials:'omit',redirect:'manual',signal:controller.signal});
      const location=response.headers.get('location');
      if([301,302,303,307,308].includes(response.status)&&location){current=new URL(location,current).href;continue;}
      break;
    }
    if(!response.ok||Number(response.headers.get('content-length'))>MAX_BYTES){debug('HTTP '+response.status);return null;}
    const chunks=[];let size=0;
    for await(const chunk of response.body){size+=chunk.length;if(size>MAX_BYTES){controller.abort();return null;}chunks.push(Buffer.from(chunk));}
    const buffer=Buffer.concat(chunks);let icon=nativeImage.createFromBuffer(buffer);
    // On Windows, ICO decoding is supported by createFromPath, not createFromBuffer.
    if(icon.isEmpty()&&buffer.length>=6&&buffer.readUInt32LE(0)===0x00010000){
      const work=path.join(app.getPath('userData'),'icon-work');fs.mkdirSync(work,{recursive:true});
      const file=path.join(work,randomUUID()+'.ico');
      try{fs.writeFileSync(file,buffer);icon=nativeImage.createFromPath(file);}finally{try{fs.unlinkSync(file);}catch{}}
    }
    if(icon.isEmpty()){debug('Image decoder returned empty');return null;}
    const data=icon.resize({width:64,height:64,quality:'best'}).toDataURL();
    return validIcon(data)?data:null;
  }catch(error){debug(error.message);return null;}finally{clearTimeout(timer);}
}
module.exports={fetchIcon};
