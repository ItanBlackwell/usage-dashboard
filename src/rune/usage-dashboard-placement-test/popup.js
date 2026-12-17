/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 */
'use strict';
const p=require('./presentation');
const {POPUP_WIDTH}=require('./indicator');
const POPUP_PADDING=10;
const CONTENT_WIDTH=POPUP_WIDTH-2*POPUP_PADDING;
const names={codex:'OpenAI',claude:'Claude',gemini:'Gemini',deepseek:'DeepSeek',kimi:'Kimi',qwen:'Qwen',zai:'Z.AI',openrouter:'OpenRouter',minimax:'MiniMax',opencode:'OpenCode','opencode-go':'OpenCode Go'};
const colors={fiveHour:'#45bf8d',weekly:'#4ba9ee',other:'#e4ad59'};
const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100;
const {createLocalization}=require('./localization');
const weak={size:11,color:'text-weak',wrap:true,minW:0,shrink:true};
const numberStyle={size:12,tabular:true,weight:'semibold'};
const weeklyChart=require('./weekly-chart');
function createPopup(ctx,ui,actions){
  const i18n=ctx.GetService('I18n');
  const localized=createLocalization(i18n);
  const {money,spend,pp}=localized;
  const expanded=new Set(),order=new Map();
  const chart=weeklyChart.createWeeklyChart(ctx,ui,localized,actions.changed);
  const tr=localized.t;
  const date=n=>Number.isFinite(n)&&n>0?i18n.Date(n,'monthDayTimeZone'):'—';
  const fmt=localized.fmt;
  function remaining(n){
    if(!Number.isFinite(n))return '';
    const minutes=Math.max(0,Math.ceil((n-Date.now())/60000));
    const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),mins=minutes%60;
    return days?tr('duration.days',{days:fmt(days),hours:fmt(hours)}):hours?tr('duration.hours',{hours:fmt(hours),minutes:fmt(mins)}):tr('duration.minutes',{minutes:fmt(mins)});
  }
  const windowName=label=>localized.windowName(label);
  const row=(label,value,help)=>ui.row({w:'full',minW:0,shrink:true,align:'center',justify:'between',gap:6,help:help||label},[
    ui.text(label,{...weak,grow:1,minW:0,shrink:true,wrap:true}),ui.text(value,{size:11,tabular:true,minW:0,maxW:150,shrink:true,wrap:true,textAlign:'end'})
  ]);
  const card=(key,active,content)=>ui.col({key,w:'full',minW:0,maxW:CONTENT_WIDTH,shrink:true,pad:8,gap:5,radius:8,fill:'surface-1',border:active?ui.hex('#45bf8d'):'border-weak',borderWidth:1},content);
  const bar=(n,color)=>ui.box({w:'full',h:3,fill:'surface-4',radius:2,clip:true},[
    ui.box({w:(valid(n)?n:0)+'%',h:3,fill:ui.hex(color),radius:2,pin:{left:0,top:0}})
  ]);
  const toggle=(view,key,label,children)=>ui.col({w:'full',minW:0,shrink:true,gap:4},[
    ui.row({w:'full',align:'center',gap:4,hover:'surface-hover',radius:3,role:'button',focusable:true,onPress:view.Handler(()=>{expanded.has(key)?expanded.delete(key):expanded.add(key);actions.changed();})},[
      ui.text(expanded.has(key)?'▾':localized.rtl()?'◂':'▸',weak),ui.text(label,{...weak,grow:1,minW:0,shrink:true,wrap:true})
    ]),...(expanded.has(key)?children():[])
  ]);
  function quota(w){
    const kind=p.classifyWindow(w.label),color=kind==='weekly'&&w.remainingPercent===0?'#de5d5d':colors[kind];
    const nodes=[ui.row({w:'full',align:'center',justify:'between',gap:2},[ui.text(windowName(w.label),{...weak,shrink:true,minW:0,wrap:true}),ui.text(pp(w.remainingPercent),{...numberStyle,color:ui.hex(color)})]),bar(w.remainingPercent,color)];
    if(Number.isFinite(w.resetsAt))nodes.push(ui.text('↻ '+remaining(w.resetsAt),{size:10,color:'text-weak',help:tr('date.resets',{time:date(w.resetsAt)}),wrap:true}));
    return ui.col({w:'full',minW:0,pad:5,gap:3,fill:'surface-2',radius:5},nodes);
  }
  function details(a){
    const labels={
      topped_up:tr('metric.topup'),granted:tr('metric.bonus'),cash:tr('metric.cash'),voucher:tr('metric.vouchers'),
      key_daily:tr('metric.key.today'),key_weekly:tr('metric.key.week'),key_monthly:tr('metric.key.month'),key_total:tr('metric.key.total'),
      byok_daily:tr('metric.byok.today'),byok_weekly:tr('metric.byok.week'),byok_monthly:tr('metric.byok.month'),byok_total:tr('metric.byok.total'),
      wallet_total_credits:tr('metric.walletCredits'),wallet_total_usage:tr('metric.walletSpend'),org_month_cost:tr('metric.orgMonthSpend'),org_model_cost:tr('metric.orgCost'),
      org_month_tokens:tr('metric.orgMonthTokens'),org_month_requests:tr('metric.orgMonthRequests'),org_model_tokens:tr('metric.orgTokens'),org_model_requests:tr('metric.orgRequests'),
      extra_balance:tr('metric.extraBalance'),extra_total:tr('metric.extraTotal'),extra_month_used:tr('metric.extraSpend'),extra_month_limit:tr('metric.extraLimit'),
      tokens_24h:tr('metric.tokens24'),requests_24h:tr('metric.requests24'),model_tokens_24h:tr('metric.tokens24'),model_requests_24h:tr('metric.requests24'),
      search_24h:tr('metric.search24'),web_read_24h:tr('metric.read24'),zread_24h:tr('metric.zread24'),tool_calls_24h:tr('metric.mcp24'),
      grant_remaining:tr('metric.grantRemaining'),grant_used:tr('metric.grantUsed'),plan_parallel:tr('metric.parallel')
    };
    const groups={balance:tr('label.balance'),budget:tr('label.budget'),usage:tr('label.usage'),cost:tr('label.spend'),tokens:tr('label.tokens'),extra:'Extra Usage',tools:tr('label.tools'),grants:tr('label.grants'),breakdown:tr('label.details'),quota:tr('label.quota')};
    const reasons={unsupported:tr('reason.unsupported'),no_usage_endpoint:tr('reason.noEndpoint'),no_balance_access:tr('reason.walletUnavailable'),no_prepaid_balance:tr('reason.noPrepaidWallet'),no_limit:tr('reason.noCap'),no_key_limit:tr('reason.noKeyCap'),no_applicable_budgets:tr('reason.noApplicableBudgets'),no_budgets:tr('reason.noBudgets'),not_returned:tr('reason.notReturned'),unauthorized:tr('reason.authorization'),forbidden:tr('reason.forbidden'),rate_limited:tr('reason.rateLimited'),request_failed:tr('reason.requestFailed'),invalid_payload:tr('reason.response'),invalid_balance:tr('reason.invalidBalance'),missing_windows:tr('reason.noQuota'),missing_rate_limits:tr('reason.noQuota'),quota_unavailable:tr('label.unavailable'),sharing_no_usage_api:tr('reason.noSignInQuota'),oauth_not_readable:tr('reason.credential'),credential_not_readable:tr('reason.credential'),login_expired:tr('reason.expired'),workspace_required:tr('reason.workspace'),unsupported_console:tr('reason.console'),insufficient_balance:tr('reason.funds'),experimental:tr('label.experimental'),stale:tr('reason.stale'),plugin_ipc_unavailable:tr('reason.ipc'),key_limit_only:tr('reason.walletUnavailable')};
    const nodes=[],now=Date.now();
    const k=a.keyBudget,policy=a.keyBudget?.policies||[];
    if(k){
      const list=[...(k.effective?[k.effective]:[]),...policy.filter(b=>!k.effective||JSON.stringify(b)!==JSON.stringify(k.effective))];
      const scopes={key_limit:tr('scope.individual'),workspace_default_member:tr('scope.defaultMember'),workspace_default_key:tr('scope.defaultKey'),member:tr('scope.member'),api_key:tr('scope.keyPolicy'),workspace:tr('scope.workspace')};
      for(const b of list)nodes.push(row(scopes[b.scope]||tr('label.budget'),money(k.expiresAt&&k.expiresAt<=now||b.resetsAt&&b.resetsAt<=now?null:b.remaining)+' / '+money(b.limit),tr('date.resets',{time:date(b.resetsAt)})));
      if(!list.length&&Number.isFinite(k.limit))nodes.push(row(tr('scope.key'),money(k.expiresAt&&k.expiresAt<=now||k.resetsAt&&k.resetsAt<=now?null:k.remaining)+' / '+money(k.limit),tr('date.resets',{time:date(k.resetsAt)})));
      if(typeof k.includeByok==='boolean')nodes.push(row(tr('label.byokIncluded'),k.includeByok?tr('label.yes'):tr('label.no')));
      if(k.freeDaily)nodes.push(row(tr('label.freeRequests'),fmt(k.freeDaily.resetsAt<=now?null:k.freeDaily.remaining)+' / '+fmt(k.freeDaily.limit)));
    }
    for(const b of a.budgets||[]){
      const title=tr('label.budget')+' · '+(b.coverage==='all'?tr('label.allModels'):tr('label.selectedModels'))+(b.shared?' · '+tr('label.shared'):'');
      nodes.push(row(title,money(b.resetsAt>now?b.remainingUsd:null)+' / '+money(b.limitUsd),tr('date.resets',{time:date(b.resetsAt)})));
    }
    for(const m of a.metrics||[])if(labels[m.code]){
      const value=m.code.startsWith('grant_')&&m.at&&m.at<=now?'—':m.currency?(/^(key_|byok_|org_.*cost|wallet_total_usage|extra_month_used|grant_used)/.test(m.code)?spend(m.value,m.currency):money(m.value,m.currency)):fmt(m.value);
      nodes.push(row(labels[m.code]+(m.model?' · '+m.model:''),value,m.at?date(m.at):undefined));
    }
    for(const w of a.modelWindows||[])nodes.push(row(w.model+' · '+windowName(w.label),pp(w.remainingPercent),tr('date.resets',{time:date(w.resetsAt)})));
    const notices=[...(a.notices||[])];
    if(a.budgetMessage)notices.push({group:'budget',status:a.budgetMessage});
    if(a.message!=='ok'&&reasons[a.message]&&!notices.some(n=>n.status===a.message))notices.push({group:a.kind==='api'?'balance':'quota',status:a.message});
    const seen=new Set();
    for(const n of notices){const key=groups[n.group]+': '+reasons[n.status];if(groups[n.group]&&reasons[n.status]&&!seen.has(key)){seen.add(key);nodes.push(ui.text(key,weak));}}
    return nodes;
  }
  function accountCard(view,a){
    const header=[ui.text(localized.accountLabel(a.label,names[a.provider]||a.provider),{size:12,weight:'semibold',grow:1,minW:0,shrink:true,truncate:true,help:localized.accountLabel(a.label,names[a.provider]||a.provider)}),ui.text((names[a.provider]||a.provider)+(a.kind==='api'?' API':''),{size:10,color:'text-weak',noWrap:true})];
    if(a.kind==='api')header.push(ui.text(a.metric?.mode==='api'?money(a.metric.amount,a.metric.currency):'—',{...numberStyle,help:tr('label.dateUpdated')+': '+date(a.checkedAt)}));
    if(a.active)header.push(ui.text('✓',{color:ui.hex(colors.fiveHour),size:13,help:tr('label.activeAccount')}));
    else if(a.switchable)header.push(ui.button({text:'⇄',size:'small',variant:'ghost',help:tr('label.switchAccount'),label:tr('label.switchAccountWithName')+': '+localized.accountLabel(a.label,names[a.provider]||a.provider),onPress:view.Handler(()=>actions.select(a))}));
    const content=[ui.row({w:'full',align:'center',gap:5},header)];
    if(a.kind==='subscription'){
      const rank={fiveHour:0,weekly:1,other:2};
      const windows=[...(a.windows||[])].sort((x,y)=>rank[p.classifyWindow(x.label)]-rank[p.classifyWindow(y.label)]);
      const dual=windows.some(w=>p.classifyWindow(w.label)==='fiveHour')&&windows.some(w=>p.classifyWindow(w.label)==='weekly');
      if(windows.length)content.push(ui.col({w:'full',cols:dual?2:1,gap:5},windows.map(quota)));
      else content.push(ui.text(tr('label.noGeneralQuota'),weak));
      if(Number.isFinite(a.credits))content.push(row(tr('label.credits'),fmt(a.credits)));
    }else{
      const balances=(a.balances||[]).filter(b=>b.currency!==a.balance?.currency);
      if(balances.length)content.push(ui.text(balances.map(b=>money(b.amount,b.currency)).join(' · '),weak));
      if(a.metric?.metric==='budget')content.push(ui.text(tr('label.budgetNotBalance'),weak));
    }
    if(a.state==='stale')content.push(ui.text(tr('label.staleWithDate')+' · '+date(a.checkedAt),weak));
    const more=details(a);
    if(more.length)content.push(toggle(view,'detail:'+a.id,tr('label.statistics'),()=>more));
    return card('account:'+a.id,a.active,content);
  }
  function estimate(view,snapshot){
    const now=Date.now(),all=snapshot.accounts||[];
    const codex=weeklyChart.targetsFor(all);
    if(!codex.length&&!all.some(a=>p.needsLocalUsage(a,now)))return null;
    return card('estimate',false,[toggle(view,'estimate',tr('label.estimate'),()=>{
      const nodes=[];
      if(codex.length){
        nodes.push(ui.text(tr('label.observed'),weak));
        const weekly=chart.render(view,snapshot,codex,now);
        if(weekly)nodes.push(weekly);
      }
      for(const a of codex){
        nodes.push(ui.divider({}),ui.text(localized.accountLabel(a.label,names[a.provider]||a.provider),{size:12,weight:'semibold',truncate:true}));
        nodes.push(row(tr('label.quota'),tr('period.todayMonth')));
        for(const [kind,label] of [['fiveHour',tr('window.fiveHour')],['weekly',tr('window.weekly')]]){
          const values=['today','month'].map(period=>{const n=p.codexUsagePeriod(snapshot,a.id,kind,period,now);return n?'≈ '+fmt(n.amount)+' '+tr('label.pp'):'—';});
          nodes.push(row(label,values.join(' / ')));
        }
      }
      if(!snapshot.localStatsAvailable)nodes.push(ui.text(tr('label.localStatsUnavailable'),weak));
      return nodes;
    })]);
  }
  // Match the v0.14.2 footer disclosure: no account card, a single
  // selector, muted centered status, and adjacent outlined action buttons.
  function updates(view){
    if(!actions.updates)return null;
    const u=actions.updates.read(),busy=u.busy||['checking','installing'].includes(u.state);
    const blocked=busy||['restart','unavailable'].includes(u.state);
    const open=expanded.has('updates');
    const alert=u.state==='available'||u.state==='restart';
    const version=u.version?' · '+u.version:'';
    const status=tr('update.state.'+u.state)+version;
    const summary=u.state==='available'?tr('update.state.available')+version
      :u.state==='restart'?tr('update.summary.restart'):tr('update.title');
    const summaryStyle={size:10,color:alert?ui.hex(colors.fiveHour):'text-weak',minW:0,shrink:true,wrap:true,textAlign:'center'};
    const modes=['notify','auto','manual'];
    const nodes=[ui.row({key:'update-summary',w:'full',minW:0,align:'center',justify:'center',gap:3,radius:3,hover:'surface-hover',role:'button',label:summary,focusable:true,onPress:view.Handler(()=>{
      open?expanded.delete('updates'):expanded.add('updates');actions.changed();
    })},[
      ui.text(open?'▾':localized.rtl()?'◂':'▸',summaryStyle),
      ui.text(summary,summaryStyle)
    ])];
    if(open){
      nodes.push(
        ui.select({key:'update-mode',minW:0,maxW:CONTENT_WIDTH-12,shrink:true,label:tr('update.title'),
          value:u.mode,options:modes.map(value=>({value,label:tr('update.mode.'+value)})),disabled:blocked,
          onChange:view.Handler(e=>{if(!blocked&&modes.includes(e?.value)&&e.value!==u.mode)actions.updates.request('mode',e.value);})}),
        ui.text(status,{key:'update-status',size:10,color:'text-weak',w:'full',minW:0,shrink:true,wrap:true,textAlign:'center'})
      );
      const buttons=[ui.button({key:'update-check',text:tr('update.check'),size:'small',variant:'outline',minW:0,shrink:true,disabled:blocked,loading:u.state==='checking',onPress:view.Handler(()=>{if(!blocked)actions.updates.request('check');})})];
      if(u.version&&['available','error'].includes(u.state))buttons.push(ui.button({key:'update-install',text:tr('update.install'),size:'small',variant:'outline',minW:0,shrink:true,disabled:busy,onPress:view.Handler(()=>{if(!busy)actions.updates.request('install');})}));
      nodes.push(ui.row({key:'update-actions',w:'full',minW:0,align:'center',justify:'center',gap:6,wrap:true},buttons));
    }
    return ui.col({key:'update-footer',w:'full',minW:0,maxW:CONTENT_WIDTH,shrink:true,align:'center',gap:4},nodes);
  }
  function render(view,snapshot,loading,error){
    const nodes=[],status=snapshot.status;
    const accounts=snapshot.accounts||[];
    for(const a of accounts)if(!order.has(a.id))order.set(a.id,order.size);
    if(status!=='ok'){
      const message={loading:tr('status.loading'),bridge_unavailable:tr('status.bridgeUnavailable'),unauthorized:tr('status.bridgeUnauthorized'),unavailable:tr('status.inventoryUnavailable'),no_connected_accounts:tr('status.noAccounts')}[status];
      if(message)nodes.push(ui.text(message,weak));
    }
    if(error)nodes.push(ui.text(error==='switch_failed'?tr('status.switchFailed'):tr('status.refreshFailed'),{...weak,color:ui.hex('#de5d5d')}));
    const sorted=[...accounts].sort((a,b)=>(a.kind==='subscription'?0:1)-(b.kind==='subscription'?0:1)||order.get(a.id)-order.get(b.id));
    for(const a of sorted)nodes.push(accountCard(view,a));
    const estimateCard=estimate(view,snapshot);if(estimateCard)nodes.push(estimateCard);
    for(const [i,b] of (snapshot.organizations||[]).entries())nodes.push(card('org:'+i,false,[row(localized.organizationLabel(b.label,names[b.provider]),money(b.usdRemainingBudget)+' / '+money(b.monthlyBudgetUsd)),ui.text(tr('label.orgBudgetNotBalance'),weak)]));
    const updateControls=updates(view);
    // Normal Rune popovers do not supply a frame or enforce PopoverSpec.width.
    // Own the fixed-size, themed surface and constrain all scrolling content.
    return ui.col({key:'usage-dashboard-panel',role:'dialog',label:'Usage Dashboard',w:POPUP_WIDTH,minW:POPUP_WIDTH,maxW:POPUP_WIDTH,pad:POPUP_PADDING,gap:7,fill:'bg-base',radius:10,border:'border-base',borderWidth:1,shadow:'floating'},[
      ui.row({w:'full',align:'center',gap:6},[ui.text('Usage Dashboard',{size:13,weight:'semibold',grow:1,minW:0,shrink:true,truncate:true}),ui.button({text:'↻',size:'small',variant:'ghost',loading,help:tr('label.refresh'),label:tr('label.refresh'),onPress:view.Handler(actions.refresh)})]),
      ui.col({key:'account-list',w:'full',minW:0,maxW:CONTENT_WIDTH,shrink:true,maxH:490,scrollY:true,clip:true,gap:6},nodes),
      ui.divider({}),
      ui.col({key:'popup-footer',w:'full',minW:0,align:'center',gap:4},[
        ui.row({w:'full',align:'center',justify:'center',gap:5},[ui.text('v0.15.0 · © 2026 ItanBlackwell',{size:10,color:'text-weak'}),ui.button({text:'GitHub',size:'small',variant:'ghost-muted',onPress:view.Handler(actions.repository)})]),
        ...(updateControls?[updateControls]:[])
      ])
    ]);
  }
  return {render};
}
module.exports={createPopup};
