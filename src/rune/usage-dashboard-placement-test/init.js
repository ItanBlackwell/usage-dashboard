/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 */
'use strict';
const plugin=require('@opencode/plugin');
const ui=require('@opencode/ui');
const {registerIndicator}=require('./indicator');
const bridge=require('./bridge-token');
const {createPopup}=require('./popup');
const {DAY}=require('./weekly-chart');
const {createLatestWinsQueue}=require('./switch-queue');
const {createLocalization}=require('./localization');
const {createUpdateController}=require('./update-controller');
module.exports=plugin.defineWindow(ctx=>{
  const server=ctx.GetService('Server');
  const i18n=ctx.GetService('I18n');
  const localized=createLocalization(i18n);
  const changed=ctx.CreateSignal();
  const empty=status=>({status,metric:{mode:'unavailable'},accounts:[],codexUsage:[],organizations:[]});
  let snapshot=empty('loading'),disposed=false,timer=null,loading=false,error=null,epoch=0;
  const redraw=()=>{if(!disposed)changed.Fire();};
  function clearRefreshTimer(){const handle=timer;timer=null;if(handle!=null)try{task.cancel(handle);}catch{/* Already settled. */}}
  ctx.Disposing.Connect(()=>{disposed=true;clearRefreshTimer();});
  i18n.Changed.Connect(redraw);
  async function rpc(method,input){
    const res=await server.RpcAsync('usage-dashboard-rune-backend',method,{token:bridge.token,...input},{server:'local',directory:bridge.directory,timeout:90});
    const v=res?.json?.output;
    if(!res?.ok||!v||typeof v.details!=='string'||typeof v.status!=='string')throw Error('bridge_unavailable');
    const d=JSON.parse(v.details);
    if(['ok','unavailable','no_connected_accounts'].includes(v.status)&&Array.isArray(d.accounts)){
      return {...d,status:v.status,metric:v.metric||{mode:'unavailable'}};
    }
    return empty(v.status);
  }
  function accept(value){if(disposed)return;snapshot=value;redraw();}
  function schedule(){
    if(disposed)return;
    clearRefreshTimer();
    timer=task.delay(60,()=>{timer=null;return refresh(false);});
  }
  async function refresh(force=false){
    if(disposed||loading||switches.busy()){schedule();return;}
    const start=epoch;
    loading=true;redraw();
    try{
      const value=await rpc('snapshot',{force:force===true});
      if(start===epoch&&!disposed){error=null;accept(value);}
    }catch{
      if(start===epoch&&!disposed){error='refresh_failed';accept(empty('bridge_unavailable'));}
    }finally{loading=false;redraw();schedule();}
  }
  const switches=createLatestWinsQueue(async(provider,id)=>{
    const value=await rpc('activate',{handle:id});
    if(!['ok','superseded'].includes(value.status))throw Error('switch_failed');
    return value;
  },{onIdle:()=>{schedule();redraw();}});
  function select(a){
    if(disposed||!a.switchable)return;
    const generation=++epoch;error=null;redraw();
    void switches.enqueue(a.provider,a.id).then(result=>{
      if(disposed||generation!==epoch||result.status!=='applied')return;
      if(result.value.status==='ok')accept(result.value);
    }).catch(()=>{if(!disposed&&generation===epoch){error='switch_failed';redraw();}});
  }
  const updates=createUpdateController({
    rpc:(action,mode)=>server.RpcAsync('usage-dashboard-rune-backend','update',{token:bridge.token,action,...(mode?{mode}:{})},{server:'local',directory:bridge.directory,timeout:10}),
    scheduler:task,changed:redraw
  });
  ctx.Disposing.Connect(updates.dispose);
  const popup=createPopup(ctx,ui,{changed:redraw,select,updates,refresh:()=>refresh(true),repository:()=>ctx.GetService('System').OpenExternal('https://github.com/ItanBlackwell/usage-dashboard')});
  const model={changed,read:()=>({metric:snapshot.metric,label:'Usage Dashboard · '+localized.describe(snapshot.metric)})};
  registerIndicator(ctx,ui,model,localized.money,view=>
    view.Memo('usage-dashboard-live-popup',changed.Version()+':'+Math.floor(Date.now()/DAY),
      ()=>popup.render(view,snapshot,loading,error)));
  task.spawn(()=>refresh(false));
  task.spawn(()=>updates.request('status'));
});
