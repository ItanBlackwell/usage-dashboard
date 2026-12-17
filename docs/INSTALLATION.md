# Installation and troubleshooting (Windows)

## Portable installation

1. Download `Usage-Dashboard-Portable-<version>.zip` from
   [Releases](https://github.com/ItanBlackwell/usage-dashboard/releases).
2. Extract the archive **before** running anything. Close OpenCode Desktop
   completely (including any background instance).
3. Open the extracted `Usage-Dashboard` directory and double-click
   `Install.cmd`. Windows PowerShell is part of Windows; no separate Node.js or
   OpenCode CLI installation is needed.
4. Reopen OpenCode Desktop.
5. In OpenCode 2.6.0, select **Sidebar** and approve server-write if prompted.
   The indicator is in the lower-left sidebar. Older Desktop versions support
   Side tabs, Inbox and Top tabs through the legacy GUI.

### OpenCode Desktop 2.6.0 (Rune)
 
Start the Desktop once before running the installer, then quit completely.
The installer detects the Rune profile and upgrades recognized placement tests
and previews directly. It installs the native GUI under
`%APPDATA%/rune-opencode.stable/plugins/usage-dashboard-placement-test`
and the server plugin under
`%USERPROFILE%/.config/opencode/plugins/usage-dashboard-rune-backend`.
The server config root follows OPENCODE_CONFIG_DIR, XDG_CONFIG_HOME/opencode,
then USERPROFILE/.config/opencode. The GUI directory ID is retained for
compatibility with the earlier native preview and its updater. No OpenCode
configuration or credentials are modified. Run `Status.cmd` to verify both
components and the generated bridge pairing. Start OpenCode and allow up to
90 seconds for the initial provider query.

If both generations of OpenCode are installed, or a different Rune channel is
needed, use `Install.cmd -Interface Rune -Channel Beta` (Stable, Dev, Beta or
Debug), or `Install.cmd -Interface Legacy` to explicitly install the older GUI.
Use the same options for removal. `-ConfigRoot` overrides the server config
directory. Run the commands in the extracted portable package.

### Legacy Desktop

The legacy installer uses
`%USERPROFILE%/.config/opencode/plugins/usage-dashboard` by default, or an
absolute OPENCODE_CONFIG_DIR. Do not add a duplicate plugin entry. The
portable installer preserves the legacy plugin when installing Rune.

## Automatic updates (Windows)

The popup footer offers Notify me (default), Automatic and Manual modes.
Stable GitHub releases are checked at startup and every 24 hours unless
Manual is selected. The updater verifies SHA256SUMS.txt and the portable
archive before replacing plugin files; downloaded scripts are never executed.
Native checks have a 15-second network deadline and each asset has a
60-second deadline. The GUI also recovers from missing RPC responses.

Native updates require a matching contract 1.21 UpdateManifest.json and both
components. Replacement is transactional and preserves the pairing token and
usage history. Verified previews can update directly to 0.15.0. Legacy updates
replace only the package manifest and legacy GUI bundle; migrating a 0.14.x
legacy installation to the new Rune interface requires running Install.cmd
once. Restart OpenCode to activate updates. If an update fails, fully quit
OpenCode and install the trusted matching portable archive. Checksums are not
independent signatures. A leftover update lock may indicate incomplete rollback;
verify the installation before manually removing it.

## Upgrading and removal

The installer no longer downloads or installs a browser runtime. It removes
known obsolete companion files, pairing files, the former window helper and
the retired plugin-owned runtime when its installation receipt is present.
Existing settings, provider connections and unrelated files are preserved.
Older private Billing profiles are not used and are not deleted on upgrade.
Remove the retired companion from your browser's extension manager if you
previously installed it.

Close OpenCode and any remaining dedicated windows before upgrading. To
uninstall, run `Uninstall.cmd` from the matching release. Native removal manages only recognized native files and preserves the legacy plugin and cached usage. Use `Uninstall.cmd -Interface Legacy` to remove a separate legacy installation. Normal uninstall preserves settings and cache.
The legacy PowerShell uninstaller's `-PurgeCachedData` option also removes local plugin
data, including retired private profiles. It is not required for the new version.

## If the plugin appears in Extensions but the icon is missing

- Confirm OpenCode **Desktop**, not an unsupported interface.
- Confirm **Sidebar** on 2.6.0; Side tabs, Inbox or Top tabs on legacy Desktop.
- On 2.6.0, run `Status.cmd` and ensure server-write permission is granted.
- Restart OpenCode after installing or changing the interface layout.
- Legacy indicator placement depends on experimental OpenCode DOM structures. Native placement uses the Rune interface contract.
- If the plugin reports an initialization error, capture its *sanitized*
  error message and the Desktop version; report it in GitHub Issues.

## Missing OpenAI/Codex quota data

OpenAI/Codex 5-hour and weekly subscription quota retrieval currently requires
**Codex browser (legacy)** or **Codex device code (legacy)** under the OpenAI
provider. The modern **Sign in with ChatGPT** flow does not provide the quota
endpoint permissions that this plugin needs. This does not affect other
providers' supported metrics.

## API balances

Balances require supported provider APIs. Missing values do **not** mean a
zero balance. Availability reasons are visible in each account card; expand
**Statistics & details** for additional readings. See [provider metrics](PROVIDER_METRICS.md). For OpenAI API, actual
prepaid credit balance is unavailable; configured Admin API keys still permit
organization cost and budget reporting. Local session cost and token estimates are unavailable through the native 2.6.0 contract. Browser-derived balances are retired.

## OpenCode and OpenCode Go

Connect the account in OpenCode's provider settings. OpenCode pay-as-you-go
(also known as Zen) appears as an API account. Its existing key or OAuth
connection is used for [Console budgets and credits](OPENCODE_BUDGETS.md).
No extra sign-in is required. If access is denied, the affected metric remains
unknown. OpenCode Go appears as a subscription even when authenticated with
an API key. Its official usage endpoint provides 5-hour, weekly and monthly
windows. Connected accounts remain visible when usage is unavailable.
