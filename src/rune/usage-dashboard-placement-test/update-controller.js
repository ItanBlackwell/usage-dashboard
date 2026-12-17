/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 */
'use strict';
const MODES=['notify','auto','manual'];
const STATES=['idle','checking','current','available','installing','restart','error','unavailable'];
const ACTIVE=['checking','installing'];
// Rune cancels pending async calls when cancelling their task handle.
// Clear a fired handle before entering its callback, and keep the RPC watchdog
// separate from the polling timer. Never let a stale reply overwrite a newer one.
function createUpdateController({rpc,scheduler,changed}){
  let state={mode:'notify',state:'idle',version:'',checkedAt:0};
  let poll=null,watchdog=null,disposed=false,busy=false,generation=0;
  function cancel(handle){
    if(handle==null)return;
    try{scheduler.cancel(handle);}catch{/* Already settled. */}
  }
  function clearPoll(){const handle=poll;poll=null;cancel(handle);}
  function clearWatchdog(){const handle=watchdog;watchdog=null;cancel(handle);}
  function schedule(delay){
    if(disposed)return;
    clearPoll();
    poll=scheduler.delay(delay??(ACTIVE.includes(state.state)?2:60),()=>{
      poll=null; // A firing callback no longer owns a pending timer.
      return request('status');
    });
  }
  function finish(id,value,failed=false){
    if(disposed||id!==generation||!busy)return;
    // Invalidate the in-flight completion before touching the scheduler.
    ++generation;busy=false;clearWatchdog();
    if(failed){
      if(state.state!=='restart')state={...state,state:'error',version:''};
    }else state=value;
    changed();schedule(failed?3:undefined);
  }
  async function request(action,mode){
    if(disposed||busy)return;
    clearPoll();
    const id=++generation;busy=true;
    if(action==='check')state={...state,state:'checking',version:''};
    else if(action==='install')state={...state,state:'installing'};
    changed();
    // RpcAsync has its own timeout; this independent guard also recovers if
    // the host drops its response or an awaited task never resumes.
    watchdog=scheduler.delay(12,()=>{
      watchdog=null;
      finish(id,null,true);
    });
    try{
      const res=await rpc(action,mode);
      const v=res?.json?.output;
      if(!res?.ok||!v||!MODES.includes(v.mode)||!STATES.includes(v.state))throw Error('update_unavailable');
      finish(id,{mode:v.mode,state:v.state,version:typeof v.version==='string'&&/^\d+\.\d+\.\d+$/.test(v.version)?v.version:'',checkedAt:Number.isFinite(v.checkedAt)?v.checkedAt:0});
    }catch{finish(id,null,true);}
  }
  return {read:()=>({...state,busy}),request,dispose(){
    if(disposed)return;
    disposed=true;++generation;busy=false;clearPoll();clearWatchdog();
  }};
}
module.exports={createUpdateController};
