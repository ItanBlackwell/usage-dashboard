# Usage Dashboard
# Copyright (c) 2026 ItanBlackwell.
# SPDX-License-Identifier: MPL-2.0
param(
    [Parameter(Mandatory=$true)][ValidateSet('Install','Uninstall','Status')][string]$Mode,
    [ValidateSet('Auto','Rune','Legacy')][string]$Interface = 'Auto',
    [ValidateSet('Auto','Stable','Dev','Beta','Debug')][string]$Channel = 'Auto',
    [string]$PackageRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$ConfigRoot = ''
)
$ErrorActionPreference = 'Stop'
if ($Interface -eq 'Auto') {
    $profiles = @('rune-opencode.stable','rune-opencode','rune-opencode.beta','rune-opencode.debug')
    $hasRune = $false
    foreach ($profile in $profiles) {
        if ($env:APPDATA -and (Test-Path -LiteralPath (Join-Path $env:APPDATA $profile) -PathType Container)) {
            $hasRune = $true
        }
    }
    if ($hasRune -or $Channel -ne 'Auto' -or $Mode -eq 'Status') { $Interface = 'Rune' }
    else { $Interface = 'Legacy' }
}
if ($Interface -eq 'Rune') {
    & (Join-Path $PSScriptRoot 'Manage-Rune.ps1') -Mode $Mode -Channel $Channel -PackageRoot $PackageRoot -ConfigRoot $ConfigRoot
    exit $LASTEXITCODE
}
if ($Mode -eq 'Status') { throw 'Status is only available for the native Rune installation.' }
if ($ConfigRoot) { $env:OPENCODE_CONFIG_DIR = $ConfigRoot }
if ($Mode -eq 'Install') {
    & (Join-Path $PSScriptRoot 'Install-UsageDashboard.ps1') -PackageRoot $PackageRoot
} else {
    & (Join-Path $PSScriptRoot 'Uninstall-UsageDashboard.ps1')
}
if (-not $?) { exit 1 }
exit 0
