/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 */
'use strict';

// OpenCode 2.6.0 I18n reads per-plugin catalogs, refreshes on language changes,
// and formats numbers using the interface language (not the OS locale).
function createLocalization(i18n) {
  const t=(key,args)=>args===undefined?i18n.T(key):i18n.T(key,args);
  const rtl=()=>i18n.Direction()==='rtl';
  const fmt=(n,maxFraction=2)=>Number.isFinite(n)?i18n.Number(n,{maxFraction}):'—';
  const pp=n=>Number.isFinite(n)&&n>=0&&n<=100?t('format.percent',{value:fmt(n)}):'—';
  const currency=(n,c,fraction)=>i18n.Number(n,{style:'currency',currency:c,maxFraction:fraction,localePattern:true});
  const validCurrency=(n,c)=>Number.isFinite(n)&&['USD','CNY'].includes(c);
  const money=(n,c='USD')=>validCurrency(n,c)?currency(n,c,2):'—';
  // Retain the original sub-cent precision and avoid reporting positive
  // expenses as zero. The currency code remains the actual source currency.
  function spend(n,c='USD') {
    if(!validCurrency(n,c))return '—';
    const abs=Math.abs(n);
    if(abs>0&&abs<0.000001)return (n<0?'−':'')+'<'+currency(0.000001,c,6);
    return currency(n,c,abs>0&&abs<1?6:2);
  }
  function windowName(label) {
    if(typeof label!=='string')return '—';
    // Backend labels are allowlisted metric periods; preserve model/MCP
    // qualifiers and don't turn a model-specific quota into a general one.
    const [prefix,...suffix]=label.split(' · ');
    const key={'5-hour':'window.fiveHour','Weekly':'window.weekly','Monthly':'window.monthly'}[prefix];
    return key?[t(key),...suffix.map(s=>s==='Code'?t('window.code'):s)].join(' · '):label;
  }
  function accountLabel(label,provider) {
    if(!label||label===provider+' account')return [provider,t('label.account')].filter(Boolean).join(' · ');
    return label;
  }
  function organizationLabel(label,provider) {
    if(!label||label==='Organization'||label===provider+' organization')return [provider,t('label.organization')].filter(Boolean).join(' · ');
    return label;
  }
  function describe(metric) {
    if(metric?.mode==='dual')return t('window.fiveHour')+' '+pp(metric.fiveHour)+' · '+t('window.weekly')+' '+pp(metric.weekly);
    if(metric?.mode==='single')return t(metric.kind==='weekly'?'window.weekly':metric.kind==='fiveHour'?'window.fiveHour':'label.left')+' '+pp(metric.value);
    if(metric?.mode==='api')return t(metric.metric==='budget'?'label.budget':'label.balance')+': '+money(metric.amount,metric.currency);
    return '—';
  }
  return {t,rtl,fmt,pp,money,spend,windowName,accountLabel,organizationLabel,describe};
}
module.exports={createLocalization};
