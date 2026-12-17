/*
 * Usage Dashboard
 * Copyright (c) 2026 ItanBlackwell.
 * SPDX-License-Identifier: MPL-2.0
 * Source: https://github.com/ItanBlackwell/usage-dashboard
 */
'use strict';

// Server-only adapter for the OpenCode 2.6.0 Promise plugin context.
// Resolve saved connections through the host, retaining credentials only in
// the existing account collector. Never expose this adapter through GUI RPC.
function makeServerClient(ctx, providerFor) {
  const integrations = () => ctx.integration.list();
  const rows = result => Array.isArray(result) ? result :
    Array.isArray(result?.data) ? result.data : null;
  async function listCredentials() {
    const list = rows(await integrations());
    if (!list) throw new Error('credentials_unavailable');
    const output = [];
    for (const integration of list) {
      if (!providerFor(integration?.id)) continue;
      const active = await ctx.integration.connection.active(integration.id);
      if (!Array.isArray(integration.connections)) throw new Error('credentials_unavailable');
      for (const connection of integration.connections) {
        if (connection?.type !== 'credential' || typeof connection.id !== 'string') continue;
        const value = await ctx.integration.connection.resolve(connection);
        // A temporarily unreadable saved credential is not a disconnected
        // account. Fail the inventory read so the cache keeps its stale data.
        if (!value || !['oauth','key','external'].includes(value.type))
          throw new Error('credentials_unavailable');
        output.push({id:connection.id,integrationID:integration.id,label:connection.label,
          active:active?.type==='credential' && active.id===connection.id,value});
      }
    }
    return output;
  }
  return {
    integration:{list:integrations},
    credential:{list:listCredentials,activate:input=>ctx.credential.activate(input)}
  };
}
module.exports = {makeServerClient};

