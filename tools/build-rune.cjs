/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist/rune');
const {version} = require('../package.json');
const GUI = 'usage-dashboard-placement-test'; // Preserve the installed preview ID for upgrades.
const BACKEND = 'usage-dashboard-rune-backend';
const shared = ['accounts','cache','codex-usage','core','local-usage','presentation','provider-claude','provider-kimi','provider-metrics','provider-minimax','provider-zai','switch-queue'];
const known = JSON.parse(fs.readFileSync(path.join(root, 'installer/rune-known-builds.json'), 'utf8'));
const manifest = {schema:'usage-dashboard-rune-portable-v1',contract:'1.21',version};
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function files(dir, prefix='') {
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e => {
    const name = prefix + e.name;
    if(e.isFile()) return [name];
    if(e.isDirectory() && name === 'locales') return files(path.join(dir,e.name),name+'/');
    throw new Error('Unexpected native source entry: '+name);
  });
}
function component(kind,id,common) {
  const source=path.join(root,'src/rune',id);
  const target=path.join(out,id);
  const entries=new Map(files(source).map(name=>[name,path.join(source,name)]));
  for(const [name,origin] of Object.entries(common)){
    if(entries.has(name)) throw new Error('Duplicate shared source '+name);
    entries.set(name,path.join(root,'src',origin));
  }
  const hashes={};
  for(const name of [...entries.keys()].sort()){
    const allowed=kind==='gui'
      ? /^(?:[a-z][a-z0-9-]*\.js|plugin\.toml|locales\/[a-z]{2,3}\.json)$/.test(name)&&name!=='bridge-token.js'
      : /^(?:[a-z][a-z0-9-]*\.(?:cjs|mjs)|package\.json)$/.test(name);
    if(!allowed)throw new Error('Unexpected native payload '+name);
    const bytes=fs.readFileSync(entries.get(name));
    const dest=path.join(target,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes);
    hashes[name]=sha(bytes);
  }
  const metadata=fs.readFileSync(path.join(target,kind==='gui'?'plugin.toml':'package.json'),'utf8');
  const declared=kind==='gui'? /^version = "([^"]+)"$/m.exec(metadata)?.[1]:JSON.parse(metadata).version;
  if(declared!==version)throw new Error('Native component version differs from package: '+id);
  manifest[kind]={id,version,files:hashes};
  known[kind]=known[kind].filter(b=>b.version!==version);
  known[kind].push({version,generated:[kind==='gui'?'bridge-token.js':'bridge-token.json'],files:hashes});
}
// dist/rune is generated output only; never use a plugin installation path here.
fs.rmSync(out,{recursive:true,force:true});
component('gui',GUI,{'presentation.js':'presentation.cjs','switch-queue.js':'switch-queue.cjs'});
component('backend',BACKEND,Object.fromEntries(shared.map(n=>[n+'.cjs',n+'.cjs'])));
for(const [file,value] of Object.entries({'UpdateManifest.json':manifest,'KnownBuilds.json':known}))
  fs.writeFileSync(path.join(out,file),JSON.stringify(value,null,2)+'\n');
console.log('Built native Rune components for '+version);
