/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 * Source: https://github.com/ItanBlackwell/usage-dashboard
 */
'use strict';

// Same UTC day selection, available-series rules, and nice axis steps as the
// v0.14.2 weekly-chart.cjs. No provider reads or history mutation.
const DAY=86400000;
const LABELS={fiveHour:'5-hour',weekly:'Weekly'};
const STYLES={fiveHour:{key:'window.fiveHour',color:'#45bf8d'},weekly:{key:'window.weekly',color:'#4ba9ee'}};
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
function daysFor(now){
  const today=Math.floor(now/DAY)*DAY;
  return Array.from({length:7},(_,i)=>today-(6-i)*DAY);
}
function seriesFor(snapshot,id,now){
  const days=daysFor(now),history=snapshot?.codexUsage?.find(a=>a.id===id);
  const check=(r,d)=>r&&r.from===d&&Number.isSafeInteger(r.to)&&r.to>d&&r.to<d+DAY&&r.to<=now;
  const series=Object.keys(LABELS).map(key=>{
    const w=history?.[key];
    return {key,values:days.map(d=>{
      const newest=[...(Array.isArray(w?.daily)?w.daily:[]),w?.today]
        .filter(r=>check(r,d)).sort((a,b)=>b.to-a.to)[0];
      return valid(newest?.amount)?newest.amount:null;
    })};
  });
  const account=snapshot?.accounts?.find(a=>a.id===id);
  const supported=series.filter(s=>(account?.windows||[]).some(w=>w.label===LABELS[s.key])||s.values.some(valid));
  const observed=series.filter(s=>history?.[s.key]?.baseline);
  return {days,series:supported.length?supported:observed.length?observed:series};
}
function axisStep(series){
  const maximum=Math.max(0,...series.flatMap(s=>s.values.filter(valid)));
  if(!maximum)return 10;
  const raw=Math.max(maximum/3,.01),power=10**Math.floor(Math.log10(raw));
  return ([1,2,2.5,5,10].find(n=>n*power>=raw)||10)*power;
}
function summarize(values){
  const known=values.filter(valid);
  return {amount:known.length?known.reduce((sum,v)=>sum+v,0):null,count:known.length};
}
function targetsFor(accounts){
  // The existing observer records account-level quotas only for OpenCode
  // Codex subscriptions. Do not create fictitious CLI/API cost histories.
  return (accounts||[]).filter(a=>a.provider==='codex'&&a.kind==='subscription'&&a.source==='OpenCode');
}
function chooseAccount(accounts,selected){
  return accounts.find(a=>a.id===selected)||accounts.find(a=>a.active)||accounts[0]||null;
}

// All visual elements use a single, fixed logical coordinate system: the
// axes, curves, selected-day guide, and pointer hit regions cannot drift apart
// due to image aspect-fitting or RTL layout. The host draws native UI boxes,
// not an asynchronously loaded SVG or a DOM mutation.
const WIDTH=280,HEIGHT=112,LEFT=40,RIGHT=268,TOP=7,BOTTOM=87;
const x=i=>LEFT+(RIGHT-LEFT)*i/6;
function geometry(series){
  const step=axisStep(series),top=step*3;
  const y=v=>BOTTOM-(BOTTOM-TOP)*Math.max(0,Math.min(1,v/top));
  const ticks=Array.from({length:4},(_,i)=>({value:i*step,y:y(i*step)}));
  const points=[],segments=[];
  for(const s of series){
    for(let i=0;i<7;i++){
      if(!valid(s.values[i]))continue;
      points.push({key:s.key,day:i,x:x(i),y:y(s.values[i]),value:s.values[i]});
      if(i>0&&valid(s.values[i-1])){
        segments.push({key:s.key,day:i,x1:x(i-1),y1:y(s.values[i-1]),x2:x(i),y2:y(s.values[i]),dashed:i===6});
      }
    }
  }
  const half=(RIGHT-LEFT)/12;
  const hits=Array.from({length:7},(_,i)=>{
    const left=i===0?LEFT-10:x(i)-half;
    const right=i===6?RIGHT+10:x(i)+half;
    return {day:i,left,width:right-left};
  });
  return {step,top,ticks,points,segments,hits};
}
function linePieces(s){
  if(!s.dashed)return [s];
  const dx=s.x2-s.x1,dy=s.y2-s.y1,length=Math.hypot(dx,dy);
  const pieces=[];
  for(let a=0;a<length;a+=7){
    const b=Math.min(length,a+4);
    pieces.push({...s,x1:s.x1+dx*a/length,y1:s.y1+dy*a/length,x2:s.x1+dx*b/length,y2:s.y1+dy*b/length});
  }
  return pieces;
}
const isoDay=d=>new Date(d).toISOString().slice(0,10);
function createWeeklyChart(ctx,ui,localized,changed){
  const i18n=ctx.GetService('I18n');
  const {t,fmt}=localized;
  let selectedAccount=null,selectedDay=null;
  const weak={size:10,color:'text-weak',minW:0,shrink:true,wrap:true};
  const fmtAmount=v=>{
    if(!valid(v))return '—';
    const value=v>0&&v<.000001?'<'+fmt(.000001,6):fmt(v,v>0&&v<.01?6:2);
    return '≈ '+value+' '+t('label.pp');
  };
  const text=(v,props={})=>ui.text(v,{...weak,...props});
  function line(s){
    const dx=s.x2-s.x1,dy=s.y2-s.y1,w=Math.hypot(dx,dy),h=1.8;
    return ui.box({w,h,fill:ui.hex(STYLES[s.key].color),radius:1,
      pin:{left:(s.x1+s.x2-w)/2,top:(s.y1+s.y2-h)/2},
      rotate:Math.atan2(dy,dx)*180/Math.PI,origin:{x:.5,y:.5}});
  }
  function render(view,snapshot,accounts,now){
    const account=chooseAccount(accounts,selectedAccount);
    if(!account){selectedAccount=null;selectedDay=null;return null;}
    selectedAccount=account.id;
    const model=seriesFor(snapshot,account.id,now),g=geometry(model.series);
    const chosen=model.days.indexOf(selectedDay),dayIndex=chosen<0?6:chosen;
    if(chosen<0)selectedDay=null;
    const displayedDay=model.days[dayIndex];
    const setDay=i=>{
      if(selectedAccount!==account.id||!Number.isInteger(i)||i<0||i>6||selectedDay===model.days[i])return;
      selectedDay=model.days[i];changed();
    };
    const label=s=>t(STYLES[s.key].key);
    const note=i=>i===6?t('graph.todayIncomplete'):t('graph.dailyObserved');
    const dateLabel=d=>{
      const time=new Date(d);
      return fmt(time.getUTCDate(),0)+'/'+fmt(time.getUTCMonth()+1,0);
    };
    const tickLabel=n=>n>=1000?i18n.Number(n,{notation:'compact'}):fmt(n);
    const iso=d=>isoDay(d);
    const tiles=model.series.map(s=>{
      const total=summarize(s.values),color=ui.hex(STYLES[s.key].color);
      const children=[text(label(s),{color,weight:'semibold'}),
        ui.text(fmtAmount(total.amount),{size:12,color,weight:'semibold',tabular:true,wrap:true,minW:0,shrink:true}),
        text(t('graph.coverage',{count:fmt(total.count)}))];
      if(!snapshot.inventoryWarning&&account.state==='ok'){
        const w=(account.windows||[]).find(w=>w.label===LABELS[s.key]);
        if(valid(w?.usedPercent)&&w.usedPercent<=100)children.push(text(t('graph.currentUsed',{value:localized.pp(w.usedPercent)})));
      }
      return ui.col({key:s.key,w:'full',minW:0,grow:1,shrink:true,fill:'surface-2',radius:5,pad:5,gap:2},children);
    });
    const graph=[];
    for(const tick of g.ticks){
      graph.push(ui.box({w:RIGHT-LEFT,h:1,pin:{left:LEFT,top:tick.y},fill:'border-weak'}));
      graph.push(ui.box({w:LEFT-5,h:14,pin:{left:0,top:tick.y-7},center:true},[
        text(tickLabel(tick.value),{w:'full',size:9,textAlign:'end',noWrap:true,truncate:true,tabular:true})]));
    }
    // Guide behind curves and points; selection changes do not alter the data.
    for(let y=TOP;y<BOTTOM;y+=5)graph.push(ui.box({w:1,h:Math.min(2,BOTTOM-y),pin:{left:x(dayIndex),top:y},fill:'text-weak',opacity:.6}));
    for(const segment of g.segments)for(const part of linePieces(segment))graph.push(line(part));
    // Dots are painted after the lines; known zero is a real point.
    for(const point of g.points){
      const r=point.day===dayIndex?3.5:2.4;
      graph.push(ui.box({w:r*2,h:r*2,pin:{left:point.x-r,top:point.y-r},radius:r,fill:ui.hex(STYLES[point.key].color)}));
    }
    for(let i=0;i<7;i++){
      graph.push(ui.box({w:36,h:18,pin:{left:x(i)-18,top:91},center:true},[
        text(dateLabel(model.days[i]),{size:9,color:i===dayIndex?'text-base':'text-weak',tabular:true,noWrap:true,truncate:true,weight:i===dayIndex?'semibold':'regular'})]));
    }
    // Native day-sized hit targets remain usable even for missing points, unlike
    // SVG titles embedded inside rasterized images. Keep readout after leaving.
    for(const hit of g.hits){
      const i=hit.day;
      const help=[iso(model.days[i])+' · UTC',note(i),...model.series.map(s=>label(s)+': '+fmtAmount(s.values[i]))].join('\n');
      graph.push(ui.box({key:'day:'+model.days[i],w:hit.width,h:HEIGHT,pin:{left:hit.left,top:0},
        cursor:'crosshair',role:'button',focusable:true,label:help,help,helpSide:'top',
        onHover:view.Handler(e=>{if(e?.entered===true)setDay(i);}),
        onPress:view.Handler(()=>setDay(i))}));
    }
    const dates=iso(model.days[0])+' – '+iso(model.days[6])+' · UTC';
    const items=[
      ui.row({w:'full',minW:0,align:'center',justify:'between',gap:4},[
        text(t('graph.caption'),{weight:'semibold',grow:1}),text(dates,{size:9,dir:'ltr',wrap:true})]),
      ui.select({key:'weekly-chart-account',w:'full',minW:0,shrink:true,label:t('graph.account'),value:account.id,
        options:accounts.map(a=>({value:a.id,label:localized.accountLabel(a.label,'OpenAI')})),
        onChange:view.Handler(e=>{
          if(accounts.some(a=>a.id===e?.value)&&selectedAccount!==e.value){selectedAccount=e.value;changed();}
        })}),
      ui.col({w:'full',minW:0,cols:model.series.length,gap:5},tiles),
      ui.row({w:'full',minW:0,justify:'center'},[
        ui.box({key:'weekly-chart-plot',w:WIDTH,minW:WIDTH,maxW:WIDTH,h:HEIGHT,dir:'ltr',
          role:'group',label:t('graph.label')},graph)]),
      ui.col({key:'weekly-chart-readout',w:'full',minW:0,shrink:true,fill:'surface-2',pad:5,radius:5,gap:3},[
        ui.row({w:'full',minW:0,align:'center',justify:'between',gap:4},[
          ui.text(iso(displayedDay),{size:11,weight:'semibold',dir:'ltr',tabular:true}),
          text(note(dayIndex),{grow:1,textAlign:'end'})]),
        ...model.series.map(s=>ui.row({w:'full',minW:0,align:'center',justify:'between',gap:4},[
          text(label(s),{color:ui.hex(STYLES[s.key].color),grow:1}),
          ui.text(fmtAmount(s.values[dayIndex]),{size:11,color:ui.hex(STYLES[s.key].color),tabular:true,wrap:true,minW:0,shrink:true})]))
      ])
    ];
    if(!model.series.some(s=>s.values.some(valid)))items.push(text(t('graph.empty')));
    if(model.series.some(s=>summarize(s.values).amount===0))items.push(text(t('graph.zeroNote')));
    items.push(text(t('graph.gapsNote')));
    return ui.col({key:'weekly-chart',w:'full',minW:0,shrink:true,gap:5},items);
  }
  return {render};
}
module.exports={DAY,daysFor,seriesFor,axisStep,summarize,targetsFor,chooseAccount,geometry,linePieces,isoDay,createWeeklyChart};
