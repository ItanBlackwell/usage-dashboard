# OpenCode Desktop 2.6.0 migration (work in progress)

OpenCode 2.6.0 replaces the Electron/SolidJS desktop with Rune and a
Psychoscript GUI runtime. The old `./gui-experimental` CommonJS bundle is
explicitly ignored by the new server-side GUI loader. A DOM fallback cannot
repair this incompatibility.

## Verified upstream contracts

- [2.6.0 changelog](https://opencode.ai/changelog)
- [2.6.0 loader](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/core/src/plugin/module.ts):
  the GUI export must resolve to a Psychoscript `plugin.toml`.
- [2.6.0 GUI contract](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/desktop/crates/opencode-plugin-spec/docs/api.md):
  contract 1.21 introduces `sidebar.footer`; `AddPopover`, `ui.progressCircle`,
  and `Popover.Toggle` provide native popup and ring primitives.
- [Sidebar composition](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/desktop/apps/desktop/src/shell/view/sidebar.rs):
  plugin footer slots are below the session list and above native sidebar
  titlebar items. No host UI relocation is required.
- [Server context](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/core/src/plugin/host.ts):
  use `integration.list`, `integration.connection.active` and
  `integration.connection.resolve` to access existing saved connections in
  the server plugin; `credential.activate` remains available.

## Current migration checkpoint

`src/rune/indicator.js` is a standalone native renderer adapter for the
lower-left sidebar trigger with a host popover anchor. It accepts the shared
presentation model and does not read credentials or modify host controls.

`src/rune/server-client.cjs` adapts the server's connection API to the existing
private account collector. Resolution failures are not treated as a zero
balance or a disconnected account.

Both adapters have been exercised with synthetic host objects in Node, not in
a live OpenCode Desktop instance. They are deliberately not included in the
existing shipping bundle, updater or installer yet.

## Required before packaging and release

1. Verify server-side credential resolution (including inactive accounts and
   external identities) and the available statistics API on 2.6.0.
2. Register a location-aware server RPC for sanitized snapshots, refresh and
   latest-wins activation. Audit local-sidecar routing, lifecycle, authorization,
   cache concurrency, account labels and data exposed to remote server clients.
3. Build the Psychoscript window entry and manifest; port the complete popup
   including estimates, charts, localized labels, reset times, provider details,
   errors and account switching. Reuse shared presentation logic.
4. Check the new Sidebar and Side tabs with the native footer. Verify top-tabs
   support separately; no public layout-mode accessor has yet been confirmed,
   so do not register a second unconditional indicator that duplicates the first.
5. Implement and verify a reversible installer and updater migration. Keep the
   Electron package available for older Desktop versions and do not silently
   install a native manifest into an incompatible host.
6. Run all CI checks and live Windows Desktop 2.6.0 tests: trusted installation,
   native placement, popup interaction, real provider data, switches across
   windows, restarts, upgrades and uninstall. Update README and release notes
   only once the compatibility status is verified.

No compatibility release is claimed by this checkpoint.
