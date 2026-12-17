/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 * Source: https://github.com/ItanBlackwell/usage-dashboard
 */
'use strict';

// Rune contract 1.21 (OpenCode Desktop 2.6.0). This module owns placement
// and the trigger only; the window half supplies sanitized presentation data
// and the independently rendered account popup. No DOM or native mutations.
const ANCHOR = 'usage-dashboard-indicator';
const POPOVER = 'usage-dashboard-popup';
const GREEN = '#45bf8d';
const BLUE = '#4ba9ee';
const AMBER = '#e4ad59';
const RED = '#de5d5d';

function ring(ui, size, remaining, color, offset) {
  const known = typeof remaining === 'number' && Number.isFinite(remaining) && remaining >= 0 && remaining <= 100;
  return ui.progressCircle({size, appearance:'indicator', strokeWidth:2,
    pin:{left:offset,top:offset}, percentage:known ? remaining : 0,
    track:'surface-4', progress:ui.hex(color)});
}

function graphic(ui, metric, formatCurrency) {
  const nodes = [];
  if (metric.mode === 'dual') {
    nodes.push(ring(ui,28,metric.fiveHour,GREEN,2));
    nodes.push(ring(ui,19,metric.weekly === 0 ? 100 : metric.weekly,metric.weekly === 0 ? RED : BLUE,6.5));
  } else if (metric.mode === 'single') {
    const exhausted = metric.kind === 'weekly' && metric.value === 0;
    nodes.push(ring(ui,28,exhausted ? 100 : metric.value,
      exhausted ? RED : metric.kind === 'weekly' ? BLUE : metric.kind === 'fiveHour' ? GREEN : AMBER,2));
  } else if (metric.mode === 'api') {
    const known = Number.isFinite(metric.amount);
    nodes.push(ring(ui,28,known ? 100 : null,known && metric.amount <= 0 ? RED : metric.metric === 'budget' ? AMBER : GREEN,2));
    const amount = formatCurrency(metric.amount,metric.currency || 'USD');
    nodes.push(ui.text(amount,{size:amount.length > 8 ? 7 : 9,tabular:true,noWrap:true,textAlign:'center'}));
  } else {
    nodes.push(ring(ui,28,null,GREEN,2));
  }
  return nodes;
}

// `model.read()` supplies {metric, label}, never credentials. The caller owns
// data refresh and calls model.changed.Fire() after an authoritative update.
// Native popovers already manage anchoring, focus, dismissal and clipping.
function registerIndicator(ctx, ui, model, formatCurrency, renderPopup) {
  const Popover = ctx.GetService('Popover');
  const open = () => Popover.Toggle({id:POPOVER,anchorKey:ANCHOR,triggerKey:ANCHOR,side:'right',align:'end',gap:10});
  ctx.AddPopover({id:POPOVER,title:'Usage Dashboard',width:354,render:renderPopup});
  ctx.AddSlot({id:'usage-indicator',at:'sidebar.footer',order:100,
    render:(view) => view.Memo('usage-indicator',model.changed.Version(),() => {
      const data = model.read();
      const metric = data?.metric || {mode:'unavailable'};
      const label = data?.label || 'Usage Dashboard';
      return ui.row({w:'full',align:'center'},[
        ui.box({key:ANCHOR,w:32,h:32,center:true,role:'button',focusable:true,label,help:label,
          hover:'surface-hover',radius:16,onPress:view.Handler(open)},graphic(ui,metric,formatCurrency))
      ]);
    })
  });
}

module.exports = {registerIndicator};
