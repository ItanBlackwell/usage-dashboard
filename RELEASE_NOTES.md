# Usage Dashboard 0.15.0

## OpenCode Desktop 2.6.0 support

- Native Rune Sidebar indicator and popup using real account data through a protected host-side bridge.
- Theme-aware fixed-width popup, correctly centered concentric rings with 50% thicker strokes, account switching and provider quota/balance details.
- Full native interface localization for all 63 OpenCode 2.6.0 languages, including RTL layouts.
- Interactive seven-day quota charts with account selection and hover/day values. Missing readings are not treated as zero.
- Built-in update notifications, automatic/manual modes, checksums and transactional native component replacement. Release checks and RPC status have bounded deadlines.
- Unified Windows portable package retaining the legacy GUI and supporting direct upgrade from recognized native previews.

## Installation and upgrade (Windows)

1. Download `Usage-Dashboard-Portable-0.15.0.zip` and extract it.
2. For OpenCode 2.6.0, start Desktop once to create its Rune profile, then completely quit.
3. Run `Install.cmd`, restart OpenCode, select Sidebar and grant server-write permission if requested.

Verified native previews can also upgrade through the built-in updater. Existing legacy installations migrating to OpenCode 2.6.0 must run the portable installer once. Use `Status.cmd` to verify a native installation.

The Source ZIP and SHA-256 checksums are included. See the [installation guide](https://github.com/ItanBlackwell/usage-dashboard/blob/main/docs/INSTALLATION.md).

## Known limitations

Native placement is confirmed in Sidebar; other native layouts are not confirmed. Codex quota estimates are based on observations only and require supported legacy authorization. The new server contract does not expose legacy local session statistics, so native API/local-session cost and token estimates are unavailable. Translations have not all been reviewed by native speakers. Release checksums are not independent signatures.

Copyright (c) 2026 ItanBlackwell. MPL-2.0.
