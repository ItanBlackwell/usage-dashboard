/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 * Source: https://github.com/ItanBlackwell/usage-dashboard
 */
'use strict';

// Main-process only. Never pass release payloads or local paths to the GUI.
const REPO='ItanBlackwell/usage-dashboard';
const API='https://api.github.com/repos/'+REPO+'/releases/latest';
const DOWNLOAD='https://github.com/'+REPO+'/releases/download/';
const DAY=86400000;
const MODES=['notify','auto','manual'];

const MAX_ARCHIVE=20*1024*1024;
function version(value){
  const m=typeof value==='string'&&/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-preview\.([1-9]\d{0,8}))?$/.exec(value);
  return m?[+m[1],+m[2],+m[3],m[4]?+m[4]:Infinity]:null;
}
function newer(a,b){
  const x=version(a),y=version(b);
  if(!x||!y)return false;
  for(let i=0;i<4;i++)if(x[i]!==y[i])return x[i]>y[i];
  return false;
}
function selectRelease(raw,current){
  if(!raw||raw.draft!==false||raw.prerelease!==false||typeof raw.tag_name!=='string'||!raw.tag_name.startsWith('v'))return null;
  const next=raw.tag_name.slice(1);
  if(next.includes('-')||!newer(next,current))return null;
  const name='Usage-Dashboard-Portable-'+next+'.zip';
  const prefix=DOWNLOAD+'v'+next+'/';
  const assets=Array.isArray(raw.assets)?raw.assets:[];
  const find=n=>assets.filter(a=>a?.name===n&&a.state==='uploaded'&&a.browser_download_url===prefix+n);
  const zip=find(name),sum=find('SHA256SUMS.txt');
  if(zip.length!==1||sum.length!==1||!Number.isSafeInteger(zip[0].size)||zip[0].size<1||zip[0].size>MAX_ARCHIVE)throw Error('missing_release_assets');
  return {version:next,name,zip:prefix+name,checksum:prefix+'SHA256SUMS.txt',size:zip[0].size,digest:typeof zip[0].digest==='string'?zip[0].digest:null};
}
function checksumFor(text,name){
  const matches=text.split(/\r?\n/).map(line=>/^([a-f0-9]{64}) [ *]([A-Za-z0-9._-]+)$/i.exec(line)).filter(m=>m&&m[2]===name);
  if(matches.length!==1)throw Error('invalid_checksum');
  return matches[0][1].toLowerCase();
}
function allowedUrl(value){
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return false;
  if(u.hostname==='api.github.com')return u.href===API;
  if(u.hostname==='github.com')return u.href.startsWith(DOWNLOAD);
  return ['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname);
}
// Bound the entire transfer, including redirects, streaming reads and cleanup.
// AbortSignal alone is cooperative: a stalled transport or reader.cancel()
// can ignore it. The deadline also settles the caller and prevents late data
// from reaching the package verifier or installer.
const CHECK_TIMEOUT_MS=15000;
const DOWNLOAD_TIMEOUT_MS=60000;
async function download(url,limit,fetcher=globalThis.fetch,timeoutMs=DOWNLOAD_TIMEOUT_MS){
  const controller=new AbortController(),signal=controller.signal;
  let timer,activeReader=null;
  const cancel=target=>{
    if(!target)return;
    try{Promise.resolve(target.cancel()).catch(()=>{});}catch{/* Best effort. */}
  };
  function active(){if(signal.aborted)throw Error('download_timeout');}
  const transfer=async()=>{
    for(let hops=0;hops<5;hops++){
      active();
      if(!allowedUrl(url))throw Error('invalid_download_origin');
      const response=await fetcher(url,{signal,redirect:'manual',credentials:'omit',headers:{'User-Agent':'Usage-Dashboard-Updater','Accept':url===API?'application/vnd.github+json':'application/octet-stream'}});
      if(signal.aborted){cancel(response.body);active();}
      if([301,302,303,307,308].includes(response.status)){
        const target=response.headers.get('location');cancel(response.body);
        if(!target)throw Error('invalid_redirect');
        url=new URL(target,url).href;continue;
      }
      if(!response.ok||!response.body){cancel(response.body);throw Error('download_failed');}
      if(Number(response.headers.get('content-length'))>limit){cancel(response.body);throw Error('download_too_large');}
      const reader=response.body.getReader(),chunks=[];let length=0;
      activeReader=reader;
      try{
        while(true){
          active();
          const {done,value}=await reader.read();active();if(done)break;
          length+=value.byteLength;if(length>limit)throw Error('download_too_large');
          chunks.push(Buffer.from(value));
        }
        return Buffer.concat(chunks,length);
      }finally{
        if(activeReader===reader)activeReader=null;
        cancel(reader);
        try{reader.releaseLock();}catch{/* The underlying read may still be pending. */}
      }
    }
    throw Error('too_many_redirects');
  };
  const deadline=new Promise((_,reject)=>{
    timer=setTimeout(()=>{
      // Reject before attempting best-effort cleanup, which must not block.
      reject(Error('download_timeout'));controller.abort();cancel(activeReader);
    },timeoutMs);
  });
  try{return await Promise.race([transfer(),deadline]);}
  finally{clearTimeout(timer);}
}
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const SCHEMA='usage-dashboard-rune-portable-v1';
const GUI='usage-dashboard-placement-test',BACKEND='usage-dashboard-rune-backend';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const fail=()=>{throw Error('invalid_update_package');};
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
const allowedFile=(kind,n)=>kind==='gui'
  ? /^(?:[a-z][a-z0-9-]*\.js|plugin\.toml|locales\/[a-z]{2,3}\.json)$/.test(n)&&n!=='bridge-token.js'
  : /^(?:[a-z][a-z0-9-]*\.(?:cjs|mjs)|package\.json)$/.test(n);
function validateManifest(m,v){
  if(!plain(m)||m.schema!==SCHEMA||m.contract!=='1.21'||m.version!==v||!version(v))fail();
  for(const [kind,id,required] of [['gui',GUI,['init.js','plugin.toml','locales/en.json']],['backend',BACKEND,['server.mjs','auto-update.cjs','package.json']]]){
    const p=m[kind],f=p?.files;
    if(p?.id!==id||p.version!==v||!plain(f)||Object.keys(f).length>200||required.some(n=>!Object.hasOwn(f,n)))fail();
    for(const [n,h] of Object.entries(f))if(!allowedFile(kind,n)||typeof h!=='string'||! /^[a-f0-9]{64}$/.test(h))fail();
  }
  return m;
}
function validatePayload(manifest,files){
  for(const kind of ['gui','backend']){
    const expected=manifest[kind].files,entries=files[kind];
    if(Object.keys(entries).length!==Object.keys(expected).length)fail();
    for(const [name,hash] of Object.entries(expected))if(!Buffer.isBuffer(entries[name])||sha(entries[name])!==hash)fail();
  }
  // The updater cannot expand GUI permissions, change the entry point or
  // install a new server package. Such migrations require the manual installer.
  const fields=Object.create(null);
  for(const line of files.gui['plugin.toml'].toString('utf8').split(/\r?\n/)){
    if(!line.trim()||line.trimStart().startsWith('#'))continue;
    const m=/^([a-z]+)\s*=\s*(.+)$/.exec(line);
    if(!m||Object.hasOwn(fields,m[1])||!['id','name','version','contract','description','entry','capabilities'].includes(m[1]))fail();
    fields[m[1]]=JSON.parse(m[2]);
  }
  if(fields.id!==GUI||fields.version!==manifest.version||fields.contract!=='1.21'||fields.entry!=='init.js'||JSON.stringify(fields.capabilities)!=='["server-write"]')fail();
  const pkg=JSON.parse(files.backend['package.json'].toString('utf8'));
  if(pkg.name!==BACKEND||pkg.version!==manifest.version||pkg.type!=='module'||pkg.private!==true||JSON.stringify(pkg.exports)!=='{"./server":"./server.mjs"}'||pkg.scripts||pkg.dependencies||pkg.optionalDependencies)fail();
}
// Only bounded, explicitly manifest-listed payload files are extracted.
function readPortable(zip,v){
  if(!Buffer.isBuffer(zip)||zip.length<22||zip.length>MAX_ARCHIVE)fail();
  const end=zip.length-22;
  if(zip.readUInt32LE(end)!==0x06054b50||zip.readUInt16LE(end+4)||zip.readUInt16LE(end+6)||zip.readUInt16LE(end+20))fail();
  const count=zip.readUInt16LE(end+10),start=zip.readUInt32LE(end+16);
  if(count!==zip.readUInt16LE(end+8)||count>512||start+zip.readUInt32LE(end+12)!==end)fail();
  const all=new Map(),seen=new Set();let pos=start,total=0;
  for(let i=0;i<count;i++){
    if(pos+46>end||zip.readUInt32LE(pos)!==0x02014b50)fail();
    const flags=zip.readUInt16LE(pos+8),method=zip.readUInt16LE(pos+10),compressed=zip.readUInt32LE(pos+20),size=zip.readUInt32LE(pos+24);
    const len=zip.readUInt16LE(pos+28),next=pos+46+len+zip.readUInt16LE(pos+30)+zip.readUInt16LE(pos+32),offset=zip.readUInt32LE(pos+42);
    const name=zip.subarray(pos+46,pos+46+len).toString('utf8'),unixMode=zip.readUInt32LE(pos+38)>>>16;
    if(next>end||zip.readUInt16LE(pos+34)||!name||name.includes('\\')||name.includes(':')||name.startsWith('/')||name.split('/').some(n=>n==='.'||n==='..')||seen.has(name.toLowerCase())||(unixMode&0xf000)===0xa000)fail();
    seen.add(name.toLowerCase());pos=next;
    if(name.endsWith('/'))continue;
    if(flags&1||![0,8].includes(method)||size>5*1024*1024||offset+30>start||zip.readUInt32LE(offset)!==0x04034b50)fail();
    const nameLen=zip.readUInt16LE(offset+26),data=offset+30+nameLen+zip.readUInt16LE(offset+28);
    if(data+compressed>start||zip.readUInt16LE(offset+8)!==method||zip.readUInt16LE(offset+6)!==flags||zip.subarray(offset+30,offset+30+nameLen).toString('utf8')!==name)fail();
    total+=size;if(total>MAX_ARCHIVE)fail();
    all.set(name,()=>{const b=zip.subarray(data,data+compressed),out=method===0?Buffer.from(b):zlib.inflateRawSync(b,{maxOutputLength:Math.max(1,size)});if(out.length!==size)fail();return out;});
  }
  if(pos!==end)fail();
  const roots=['','Usage-Dashboard/'].filter(p=>all.has(p+'UpdateManifest.json'));
  if(roots.length!==1)throw Error('incompatible_release');
  const root=roots[0],manifest=validateManifest(JSON.parse(all.get(root+'UpdateManifest.json')().toString('utf8')),v);
  const files={gui:Object.create(null),backend:Object.create(null)};
  for(const kind of ['gui','backend']){
    const prefix=root+manifest[kind].id+'/';
    for(const [n,read] of all)if(n.startsWith(prefix)){
      const rel=n.slice(prefix.length);
      if(!Object.hasOwn(manifest[kind].files,rel))fail();
      files[kind][rel]=read();
    }
  }
  validatePayload(manifest,files);
  return {manifest,files};
}
function safePath(target){
  let p=path.resolve(target);
  while(true){
    try{if(fs.lstatSync(p).isSymbolicLink())throw Error('redirected_path');}
    catch(e){if(e.code!=='ENOENT')throw e;}
    const parent=path.dirname(p);if(parent===p)break;p=parent;
  }
}
function atomicWrite(target,data){
  safePath(target);
  const tmp=target+'.update-'+crypto.randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});fs.renameSync(tmp,target);}
  finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function readPairDir(folder,part,generated){
  safePath(folder);
  const result=Object.create(null),expected=new Set([...Object.keys(part.files),generated]);
  function walk(dir,prefix=''){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const rel=prefix+entry.name,file=path.join(dir,entry.name);
      if(entry.isDirectory()&&rel==='locales'&&part.id===GUI){walk(file,'locales/');continue;}
      if(!entry.isFile()||!expected.delete(rel))throw Error('modified_installation');
      const data=fs.readFileSync(file);
      if(rel!==generated&&sha(data)!==part.files[rel])throw Error('modified_installation');
      result[rel]=data;
    }
  }
  walk(folder);if(expected.size)throw Error('modified_installation');return result;
}
const readJSON=b=>JSON.parse(b.toString('utf8'));
function verifyPair(location,manifest,token,gui=location.gui,backend=location.backend){
  const a=readPairDir(gui,manifest.gui,'bridge-token.js'),b=readPairDir(backend,manifest.backend,'bridge-token.json');
  const match=/^module\.exports = (.+);$/.exec(a['bridge-token.js'].toString('utf8').trim());
  const g=match&&JSON.parse(match[1]),s=readJSON(b['bridge-token.json']);
  const same=(a,b)=>typeof a==='string'&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
  if(g?.token!==token||s.token!==token||!same(g.directory,location.configRoot)||!same(s.guiPath,location.gui)||JSON.stringify(s.install)!==JSON.stringify(manifest))throw Error('invalid_pairing');
  return a['bridge-token.js'];
}
function locate(backendDir,config,appData){
  if(!appData||typeof config?.guiPath!=='string'||! /^[a-f0-9]{64}$/.test(config.token))throw Error('invalid_installation');
  const backend=path.resolve(backendDir),gui=path.resolve(config.guiPath),configRoot=path.dirname(path.dirname(backend)),root=path.dirname(path.dirname(gui));
  const profiles=['rune-opencode.stable','rune-opencode','rune-opencode.beta','rune-opencode.debug'].map(n=>path.resolve(appData,n));
  const equals=(a,b)=>a.toLowerCase()===b.toLowerCase();
  if(!profiles.some(p=>equals(p,root))||!equals(gui,path.join(root,'plugins',GUI))||!equals(backend,path.join(configRoot,'plugins',BACKEND))||equals(root,configRoot))throw Error('invalid_installation');
  for(const p of profiles)if(!equals(p,root)&&fs.existsSync(path.join(p,'plugins',GUI)))throw Error('multiple_profiles');
  const location={gui,backend,root,configRoot,lock:path.join(configRoot,'.ud-preview-update-lock')};
  const manifest=validateManifest(config.install,config.install?.version);
  verifyPair(location,manifest,config.token);
  return location;
}
function stage(folder,part,payload,generated,data){
  for(const relative of Object.keys(part.files)){
    const target=path.join(folder,relative);
    if(relative.startsWith('locales/'))fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,payload[relative],{flag:'wx',mode:0o600});
  }
  fs.writeFileSync(path.join(folder,generated),data,{flag:'wx',mode:0o600});
}
// Remove only owned staged/verified contents, never recursively follow links.
function removeOwned(folder,part,generated){
  if(!fs.existsSync(folder))return;
  safePath(folder);
  const names=new Set([...Object.keys(part.files),generated]);
  function walk(dir,prefix=''){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
      const rel=prefix+e.name,target=path.join(dir,e.name);
      if(e.isDirectory()&&rel==='locales'&&part.id===GUI){walk(target,'locales/');fs.rmdirSync(target);}
      else if(e.isFile()&&names.has(rel))fs.unlinkSync(target);
      else throw Error('unexpected_backup_contents');
    }
  }
  walk(folder);fs.rmdirSync(folder);
}
function installFiles(location,config,next){
  const old=config.install,m=next.manifest;
  if(!newer(m.version,old.version))throw Error('installed_version_changed');
  safePath(location.lock);fs.mkdirSync(location.lock);
  let keep=false,committed=false;
  const suffix=crypto.randomUUID();
  const entries=['gui','backend'].map(kind=>({kind,dest:location[kind],stage:path.join(kind==='gui'?location.root:location.configRoot,'.ud-preview-stage-'+suffix),backup:path.join(kind==='gui'?location.root:location.configRoot,'.ud-preview-backup-'+suffix),generated:kind==='gui'?'bridge-token.js':'bridge-token.json',moved:false,placed:false,staged:false}));
  try{
    const guiToken=verifyPair(location,old,config.token);
    const newConfig=JSON.stringify({token:config.token,guiPath:location.gui,install:m});
    for(const e of entries){
      // Mark ownership only after the exclusive directory creation succeeds.
      fs.mkdirSync(e.stage);e.staged=true;
      stage(e.stage,m[e.kind],next.files[e.kind],e.generated,e.kind==='gui'?guiToken:newConfig);
    }
    verifyPair(location,m,config.token,entries[0].stage,entries[1].stage);
    verifyPair(location,old,config.token);
    for(const e of entries){fs.renameSync(e.dest,e.backup);e.moved=true;}
    for(const e of [...entries].reverse()){fs.renameSync(e.stage,e.dest);e.placed=true;}
    verifyPair(location,m,config.token);committed=true;
  }catch(error){
    try{
      for(const e of [...entries].reverse()){
        if(e.placed){fs.renameSync(e.dest,e.stage);e.placed=false;}
        if(e.moved)fs.renameSync(e.backup,e.dest);
      }
      for(const e of entries)if(e.staged)removeOwned(e.stage,m[e.kind],e.generated);
    }catch{keep=true;}
    throw error;
  }finally{
    if(committed)for(const e of entries){try{readPairDir(e.backup,old[e.kind],e.generated);removeOwned(e.backup,old[e.kind],e.generated);}catch{/* Preserve unexpected backup contents. */}}
    if(!keep)fs.rmdirSync(location.lock);
  }
}
function createUpdater({backendDir,config,settingsFile,fetcher=globalThis.fetch,platform=process.platform,appData=process.env.APPDATA,clock=Date.now,checkTimeoutMs=CHECK_TIMEOUT_MS}){
  let mode='notify',state='idle',release=null,checkedAt=0,busy=null,location;
  const current=config?.install?.version;
  try{
    if(platform!=='win32')throw Error('unsupported');
    location=locate(backendDir,config,appData);
    safePath(settingsFile);
    if(fs.existsSync(settingsFile)){const options=readJSON(fs.readFileSync(settingsFile));if(MODES.includes(options.mode))mode=options.mode;}
    else {
      // Preserve a previous stable release's update preference when present,
      // without modifying its settings or reading any credential fields.
      const legacy=path.join(path.dirname(settingsFile),'settings.json');
      safePath(legacy);
      if(fs.existsSync(legacy)){const options=readJSON(fs.readFileSync(legacy));if(MODES.includes(options.updateMode))mode=options.updateMode;}
    }
  }catch{location=null;state='unavailable';}
  const status=()=>({mode,state,version:release?.version||'',checkedAt});
  function run(next,job){
    if(!location||busy||state==='restart')return;
    state=next;
    busy=Promise.resolve().then(job).catch(()=>{state='error';}).finally(()=>{busy=null;});
  }
  async function install(){
    if(!release)return;
    state='installing';
    const selected=release,checksums=await download(selected.checksum,65536,fetcher),hash=checksumFor(checksums.toString('utf8'),selected.name);
    if(selected.digest&&selected.digest!=='sha256:'+hash)throw Error('digest_mismatch');
    const archive=await download(selected.zip,MAX_ARCHIVE,fetcher);
    if(archive.length!==selected.size||sha(archive)!==hash)throw Error('checksum_mismatch');
    const next=readPortable(archive,selected.version);
    installFiles(location,config,next);state='restart';
  }
  function check(){
    run('checking',async()=>{
      release=null;
      try{
        const data=await download(API,1024*1024,fetcher,checkTimeoutMs);
        release=selectRelease(readJSON(data),current);state=release?'available':'current';
        if(release&&mode==='auto')await install();
      }finally{checkedAt=clock();}
    });
  }
  function act(action,value){
    if(!location||busy||state==='restart')return status();
    if(action==='check')check();
    if(action==='install'&&release)run('installing',install);
    if(action==='mode'&&MODES.includes(value)){
      try{safePath(settingsFile);fs.mkdirSync(path.dirname(settingsFile),{recursive:true});atomicWrite(settingsFile,JSON.stringify({mode:value})+'\n');mode=value;}
      catch{state='error';return status();}
      if(mode==='auto'&&release)run('installing',install);
      else if(mode!=='manual'&&!checkedAt)check();
    }
    if(action==='status'&&mode!=='manual'&&(!checkedAt||clock()-checkedAt>=DAY))check();
    return status();
  }
  return {act,status,settled:()=>busy||Promise.resolve()};
}
module.exports={version,newer,selectRelease,checksumFor,allowedUrl,download,readPortable,validateManifest,locate,installFiles,createUpdater};
