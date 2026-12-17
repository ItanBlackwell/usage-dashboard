/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 */
import { timingSafeEqual, randomBytes } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import updaterModule from './auto-update.cjs';
import accounts from './accounts.cjs';
import presentation from './presentation.cjs';
import cache from './cache.cjs';
import codexUsage from './codex-usage.cjs';
import adapter from './server-client.cjs';
import queue from './switch-queue.cjs';

const RPC='usage-dashboard-rune-backend';
const unknown={mode:'unavailable'};
const empty=(status='unavailable')=>({status,metric:unknown,details:'{}'});
const bounded=n=>Number.isFinite(n)&&n>=0&&n<=100;
function metricOf(account,snapshot) {
  const m=presentation.indicatorPresentation(account,snapshot);
  if(m.mode==='dual'&&bounded(m.fiveHour)&&bounded(m.weekly))return {mode:'dual',fiveHour:m.fiveHour,weekly:m.weekly};
  if(m.mode==='single'&&bounded(m.value)&&['fiveHour','weekly','other'].includes(m.kind))return {mode:'single',kind:m.kind,value:m.value};
  if(m.mode==='api'&&Number.isFinite(m.amount)&&['USD','CNY'].includes(m.currency))
    return {mode:'api',amount:m.amount,currency:m.currency,metric:m.metric==='budget'?'budget':'balance'};
  return unknown;
}
const switchable=a=>a.source==='OpenCode'&&a.id.includes(':')&&!a.id.includes(':env:')&&a.state!=='stale';
// Handles are independent of account IDs and secrets, bounded by the current
// sanitized inventory and stable for the lifetime of this server service.
function syncHandles(handles, accounts) {
  const ids=new Set(accounts.map(a=>a.id));
  for(const id of handles.keys())if(!ids.has(id))handles.delete(id);
  for(const id of ids)if(!handles.has(id))handles.set(id,randomBytes(32).toString('hex'));
}
// Use the existing strict projection, never provider responses. Credential IDs
// are replaced with session-specific opaque handles; labels are the local
// user-visible account names, only returned on the authenticated local bridge.
export function project(snapshot,handles,preferred=null) {
  const clean=cache.sanitizeSnapshot(snapshot);
  syncHandles(handles,clean.accounts);
  const selected=presentation.indicatorAccount(clean,preferred);
  const rows=[...presentation.connectedSubscriptions(clean),...presentation.connectedApiKeys(clean)];
  const warning=clean.inventoryWarning&&clean.inventoryWarning!=='no_connected_accounts';
  const details={
    accounts:rows.map(a=>({...a,id:handles.get(a.id),switchable:!warning&&switchable(a),metric:metricOf(a,clean)})),
    organizations:presentation.availableApiBudgets(clean).map(o=>({provider:o.provider,label:o.label,usdRemainingBudget:o.usdRemainingBudget,monthlyBudgetUsd:o.monthlyBudgetUsd,checkedAt:o.checkedAt})),
    codexUsage:clean.codexUsage.map(a=>({...a,id:handles.get(a.id)})),
    checkedAt:clean.checkedAt,inventoryWarning:clean.inventoryWarning,
    localStatsAvailable:false
  };
  return {status:warning?'unavailable':rows.length||details.organizations.length?'ok':'no_connected_accounts',
    metric:warning?unknown:metricOf(selected,clean),details:JSON.stringify(details)};
}
export function makeObservations(directory=cache.cacheDirectory()) {
  const file=path.join(directory,'rune-observations.json');
  let previous, initialized=false;
  return async (rows,warning,now)=>{
    if(!initialized){
      initialized=true;
      // Import only bounded per-account observations, not stale provider
      // balances, and never modify the legacy snapshot file.
      try{previous=JSON.parse(await readFile(file,'utf8'));}catch{
        try{previous=JSON.parse(await readFile(path.join(directory,'snapshot.json'),'utf8')).codexUsage;}catch{previous=[];}
      }
    }
    if(warning&&warning!=='no_connected_accounts')return codexUsage.cleanCodexUsage(previous,rows);
    previous=codexUsage.advanceCodexUsage(previous,rows,null,now);
    try{
      await mkdir(directory,{recursive:true});
      const tmp=file+'.'+process.pid+'.tmp';
      await writeFile(tmp,JSON.stringify(previous),{encoding:'utf8',mode:0o600});
      await rename(tmp,file);
    }catch{/* Observations remain available in memory. */}
    return previous;
  };
}
export function makeService(ctx,{read=accounts.readAllAccounts,readOrgs=accounts.readAllOrganizations,observe=makeObservations(),clock=Date.now,activate=accounts.activateConnectedAccount}={}) {
  const client=adapter.makeServerClient(ctx,accounts.providerFor);
  let current=null,at=0,pending=null,preferred=null,orgs=[],orgAt=0;
  const overrides=new Map(),handles=new Map();
  function reconcile(snapshot){
    const now=clock(),rows=snapshot.accounts||[];
    for(const [provider, item] of overrides){
      if(rows.some(a=>a.id===item.id&&a.active)||now-item.at>=30000)overrides.delete(provider);
    }
    return {...snapshot,accounts:rows.map(a=>overrides.has(a.provider)?{...a,active:a.id===overrides.get(a.provider).id}:a)};
  }
  function payload(){return current?project(current,handles,preferred):empty();}
  async function refresh(force=false){
    if(pending)return pending;
    if(!force&&current&&clock()-at<60000)return payload();
    pending=(async()=>{
      try{
        const [next,orgResult]=await Promise.all([read({client}),!orgAt||clock()-orgAt>=300000?readOrgs().catch(()=>null):null]);
        if(orgResult){orgs=orgResult.organizations||[];orgAt=clock();}
        const nextClean=cache.sanitizeSnapshot({...next,organizations:orgs});
        if(nextClean.inventoryWarning&&nextClean.inventoryWarning!=='no_connected_accounts'&&current?.accounts.length&&!nextClean.accounts.length){
          current={...current,inventoryWarning:nextClean.inventoryWarning,accounts:current.accounts.map(a=>({...a,state:'stale'}))};
        }else{
          const history=await observe(nextClean.accounts,nextClean.inventoryWarning,clock());
          current=reconcile(cache.sanitizeSnapshot({...nextClean,codexUsage:history}));
        }
        at=clock();
        return payload();
      }catch{return empty();}finally{pending=null;}
    })();
    return pending;
  }
  const switches=queue.createLatestWinsQueue(async(provider,id)=>{
    // Wait for the in-flight read, then validate against the latest inventory.
    if(pending)await pending;
    const a=current?.accounts.find(x=>x.id===id&&x.provider===provider);
    if(!a||!switchable(a)||current.inventoryWarning)throw Error('not_switchable');
    await activate({client,id,snapshot:current,force:true});
    overrides.set(provider,{id,at:clock()});
    // A read completing during activation is also covered by reconciliation.
    current={...current,accounts:current.accounts.map(x=>x.provider===provider?{...x,active:x.id===id}:x)};
    preferred=id;
    return payload();
  });
  async function select(handle){
    if(!current)await refresh();
    const row=current?.accounts.find(a=>handles.get(a.id)===handle);
    if(!row||!switchable(row)||current.inventoryWarning)return empty('switch_failed');
    try{
      const result=await switches.enqueue(row.provider,row.id);
      return result.status==='superseded'?empty('superseded'):result.value;
    }catch{return empty('switch_failed');}
  }
  return {refresh,select};
}
const metricSchema={type:'object',properties:{
  mode:{type:'string'},fiveHour:{type:'number'},weekly:{type:'number'},value:{type:'number'},kind:{type:'string'},
  amount:{type:'number'},currency:{type:'string'},metric:{type:'string'}
},required:['mode'],additionalProperties:false};
const reply={type:'object',properties:{status:{type:'string'},metric:metricSchema,details:{type:'string'}},required:['status','metric','details'],additionalProperties:false};
const updateReply={type:'object',properties:{mode:{type:'string'},state:{type:'string'},version:{type:'string'},checkedAt:{type:'number'}},required:['mode','state','version','checkedAt'],additionalProperties:false};
const definition={id:RPC,methods:{
  snapshot:{input:{type:'object',properties:{token:{type:'string'},force:{type:'boolean'}},required:['token'],additionalProperties:false},output:reply},
  activate:{input:{type:'object',properties:{token:{type:'string'},handle:{type:'string'}},required:['token','handle'],additionalProperties:false},output:reply},
  update:{input:{type:'object',properties:{token:{type:'string'},action:{type:'string'},mode:{type:'string'}},required:['token','action'],additionalProperties:false},output:updateReply}
},events:{}};
export default {id:RPC,async setup(ctx){
  const config=JSON.parse(await readFile(new URL('./bridge-token.json',import.meta.url),'utf8'));
  const secret=config.token;
  if(typeof secret!=='string'||! /^[a-f0-9]{64}$/.test(secret))throw Error('Usage Dashboard bridge is not configured');
  const key=Buffer.from(secret,'hex'),service=makeService(ctx);
  const allowed=input=>typeof input?.token==='string'&&/^[a-f0-9]{64}$/.test(input.token)&&timingSafeEqual(key,Buffer.from(input.token,'hex'));
  const updater=updaterModule.createUpdater({backendDir:path.dirname(fileURLToPath(import.meta.url)),config,settingsFile:path.join(cache.cacheDirectory(),'rune-update-settings.json')});
  await ctx.rpc.register(definition,{
    async snapshot(input){return allowed(input)?service.refresh(input.force===true):empty('unauthorized');},
    async activate(input){return allowed(input)&&typeof input.handle==='string'&&/^[a-f0-9]{64}$/.test(input.handle)?service.select(input.handle):empty('unauthorized');},
    async update(input){return allowed(input)?updater.act(input.action,input.mode):{mode:'notify',state:'unavailable',version:'',checkedAt:0};}
  });
}};
