# Usage Dashboard - native OpenCode Desktop installation
# Copyright (c) 2026 ItanBlackwell.
# SPDX-License-Identifier: MPL-2.0
param(
    [Parameter(Mandatory=$true)][ValidateSet('Install','Uninstall','Status')][string]$Mode,
    [ValidateSet('Auto','Stable','Dev','Beta','Debug')][string]$Channel = 'Auto',
    [string]$ConfigRoot = '',
    [string]$PackageRoot = (Split-Path -Parent $PSScriptRoot)
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

function Assert-SafeDirectory([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $item = Get-Item -LiteralPath $Path -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Unsafe directory: $Path"
        }
    }
}
# The only allowed nested directory is locales. Enumerate children without
# following reparse points, and represent each member by its manifest path.
function Get-PayloadEntries([string]$Path) {
    Assert-SafeDirectory $Path
    foreach ($entry in @(Get-ChildItem -LiteralPath $Path -Force)) {
        if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Unexpected reparse point: $($entry.FullName)"
        }
        if ($entry.PSIsContainer) {
            if ($entry.Name -cne 'locales') { throw "Unexpected directory: $($entry.FullName)" }
            [pscustomobject]@{ Name='locales/'; FullName=$entry.FullName; IsDirectory=$true }
            foreach ($child in @(Get-ChildItem -LiteralPath $entry.FullName -Force)) {
                if ($child.PSIsContainer -or ($child.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $child.Name -cnotmatch '^[a-z]{2,3}\.json$') {
                    throw "Unexpected locale entry: $($child.FullName)"
                }
                [pscustomobject]@{ Name=('locales/' + $child.Name); FullName=$child.FullName; IsDirectory=$false }
            }
        } else {
            [pscustomobject]@{ Name=$entry.Name; FullName=$entry.FullName; IsDirectory=$false }
        }
    }
}
function Get-AllowedNames($Build, [bool]$IncludeGenerated) {
    $names = @($Build.files.PSObject.Properties.Name)
    if (@($names | Where-Object { $_ -clike 'locales/*' }).Count -gt 0) { $names += 'locales/' }
    if ($IncludeGenerated) { $names += @($Build.generated) }
    $names
}
function Get-Build([string]$Path, $Builds) {
    if (-not (Test-Path -LiteralPath $Path)) { return 'absent' }
    Assert-SafeDirectory $Path
    try { $entries = @(Get-PayloadEntries $Path) } catch { return 'unknown' }
    foreach ($build in $Builds) {
        $generated = @($build.generated)
        $allowed = @(Get-AllowedNames $build $true)
        if ($entries.Count -ne $allowed.Count) { continue }
        $valid = $true
        foreach ($entry in $entries) {
            if ($entry.Name -cnotin $allowed) { $valid = $false; break }
            if ($entry.IsDirectory) {
                if ($entry.Name -cne 'locales/') { $valid = $false; break }
                continue
            }
            if ($entry.Name -cin $generated) {
                # Check only the shape of the install-specific bridge key.
                # Never print or persist the key in an installation report.
                try {
                    $raw = (Get-Content -LiteralPath $entry.FullName -Raw).Trim()
                    if ($entry.Name -eq 'bridge-token.js') {
                        if (-not $raw.StartsWith('module.exports = ')) { $valid = $false; break }
                        $raw = $raw.Substring('module.exports = '.Length).TrimEnd(';')
                    }
                    $parsed = ConvertFrom-Json -InputObject $raw
                    if ($parsed.token -notmatch '^[a-f0-9]{64}$') { $valid = $false; break }
                } catch { $valid = $false; break }
            } else {
                $expected = $build.files.PSObject.Properties[$entry.Name].Value
                if ((Get-FileHash -LiteralPath $entry.FullName -Algorithm SHA256).Hash -ne $expected) { $valid = $false; break }
            }
        }
        if ($valid) { return [string]$build.version }
    }
    return 'unknown'
}
function Test-Pair([string]$GuiPath,[string]$BackendPath,[string]$RootPath) {
    try {
        $raw = (Get-Content -LiteralPath (Join-Path $GuiPath 'bridge-token.js') -Raw).Trim()
        if (-not $raw.StartsWith('module.exports = ')) { return $false }
        $gui = ConvertFrom-Json -InputObject ($raw.Substring('module.exports = '.Length).TrimEnd(';'))
        $backend = Get-Content -LiteralPath (Join-Path $BackendPath 'bridge-token.json') -Raw | ConvertFrom-Json
        return ($gui.token -cmatch '^[a-f0-9]{64}$' -and $gui.token -ceq $backend.token -and $gui.directory -eq $RootPath)
    } catch { return $false }
}
function Assert-Source([string]$Path, $Build) {
    Assert-SafeDirectory $Path
    $entries = @(Get-PayloadEntries $Path)
    $allowed = @(Get-AllowedNames $Build $false)
    if ($entries.Count -ne $allowed.Count) { throw "Unexpected package contents: $Path" }
    foreach ($entry in $entries) {
        if ($entry.Name -cnotin $allowed) { throw "Unexpected package entry: $($entry.Name)" }
        if ($entry.IsDirectory) { continue }
        $expected = $Build.files.PSObject.Properties[$entry.Name].Value
        if ((Get-FileHash -LiteralPath $entry.FullName -Algorithm SHA256).Hash -ne $expected) {
            throw "Package checksum mismatch: $($entry.Name)"
        }
    }
}
function Copy-Payload([string]$From,[string]$To,$Build) {
    $names = @($Build.files.PSObject.Properties.Name)
    if (@($names | Where-Object { $_ -clike 'locales/*' }).Count -gt 0) {
        New-Item -ItemType Directory -Path (Join-Path $To 'locales') | Out-Null
    }
    foreach ($file in $Build.files.PSObject.Properties) {
        $rel = $file.Name.Replace('/', [IO.Path]::DirectorySeparatorChar.ToString())
        Copy-Item -LiteralPath (Join-Path $From $rel) -Destination (Join-Path $To $rel)
    }
}
function Remove-PayloadEntries([string]$Path,$Entries) {
    # Remove verified leaves first; never use recursive deletion.
    foreach ($entry in @($Entries | Where-Object { -not $_.IsDirectory })) { Remove-Item -LiteralPath $entry.FullName -Force }
    foreach ($entry in @($Entries | Where-Object { $_.IsDirectory })) {
        if (@(Get-ChildItem -LiteralPath $entry.FullName -Force).Count -ne 0) { throw "Unexpected contents preserved: $($entry.FullName)" }
        Remove-Item -LiteralPath $entry.FullName
    }
    if (@(Get-ChildItem -LiteralPath $Path -Force).Count -ne 0) { throw "Unexpected contents preserved: $Path" }
    Remove-Item -LiteralPath $Path
}
function Remove-KnownDirectory([string]$Path,$Builds) {
    $version = Get-Build $Path $Builds
    if ($version -eq 'absent') { return }
    if ($version -eq 'unknown') { throw "Refusing to remove unrecognized contents: $Path" }
    Remove-PayloadEntries $Path @(Get-PayloadEntries $Path)
}
function Remove-StagedDirectory([string]$Path,$Build) {
    if (-not (Test-Path -LiteralPath $Path)) { return }
    Assert-SafeDirectory $Path
    $allowed = @(Get-AllowedNames $Build $true)
    $entries = @(Get-PayloadEntries $Path)
    foreach ($entry in $entries) {
        if ($entry.Name -cnotin $allowed) { throw "Unexpected staging contents preserved: $Path" }
    }
    Remove-PayloadEntries $Path $entries
}
$lockOwned = $false; $preserveLock = $false
try {
    if ([string]::IsNullOrWhiteSpace($env:APPDATA)) { throw 'APPDATA is not set.' }
    $id = 'usage-dashboard-placement-test'
    $backendId = 'usage-dashboard-rune-backend'
    $targetGuiVersion = (Get-Content -LiteralPath (Join-Path $PackageRoot 'package.json') -Raw | ConvertFrom-Json).version
    $targetBackendVersion = (Get-Content -LiteralPath (Join-Path $PackageRoot 'package.json') -Raw | ConvertFrom-Json).version
    $known = Get-Content -LiteralPath (Join-Path $PackageRoot 'KnownBuilds.json') -Raw | ConvertFrom-Json
    $guiBuild = @($known.gui | Where-Object { $_.version -eq $targetGuiVersion })[0]
    $backendBuild = @($known.backend | Where-Object { $_.version -eq $targetBackendVersion })[0]
    $profiles = [ordered]@{
        Stable = (Join-Path $env:APPDATA 'rune-opencode.stable')
        Dev = (Join-Path $env:APPDATA 'rune-opencode')
        Beta = (Join-Path $env:APPDATA 'rune-opencode.beta')
        Debug = (Join-Path $env:APPDATA 'rune-opencode.debug')
    }
    if ($Channel -eq 'Auto') {
        # Prefer the actual installed diagnostic to an arbitrary existing profile.
        $installed = @($profiles.Keys | Where-Object { Test-Path -LiteralPath (Join-Path (Join-Path $profiles[$_] 'plugins') $id) })
        if ($installed.Count -gt 1) { throw 'More than one profile contains Usage Dashboard. Specify Stable, Dev, Beta, or Debug.' }
        if ($installed.Count -eq 1) { $Channel = $installed[0] }
        elseif (Test-Path -LiteralPath $profiles['Stable'] -PathType Container) { $Channel = 'Stable' }
        else {
            $existing = @($profiles.Keys | Where-Object { Test-Path -LiteralPath $profiles[$_] -PathType Container })
            if ($existing.Count -ne 1) { throw 'No unique OpenCode profile found. Start OpenCode 2.6.0, or specify its channel.' }
            $Channel = $existing[0]
        }
    }
    $root = $profiles[$Channel]
    $plugins = Join-Path $root 'plugins'
    $dest = Join-Path $plugins $id
    $guiSrc = Join-Path $PackageRoot $id
    if ([string]::IsNullOrWhiteSpace($ConfigRoot)) {
        $override = [Environment]::GetEnvironmentVariable('OPENCODE_CONFIG_DIR')
        $xdg = [Environment]::GetEnvironmentVariable('XDG_CONFIG_HOME')
        if ($override) { $ConfigRoot = $override }
        elseif ($xdg) { $ConfigRoot = Join-Path $xdg 'opencode' }
        else { $ConfigRoot = Join-Path $env:USERPROFILE '.config\opencode' }
    }
    $ConfigRoot = [IO.Path]::GetFullPath($ConfigRoot)
    $backendPlugins = Join-Path $ConfigRoot 'plugins'
    $backendDest = Join-Path $backendPlugins $backendId
    $backendSrc = Join-Path $PackageRoot $backendId
    foreach ($p in @($root,$plugins,$dest,$ConfigRoot,$backendPlugins,$backendDest)) { Assert-SafeDirectory $p }
    if ($Mode -ne 'Status') {
        if (-not (Test-Path -LiteralPath $ConfigRoot)) { New-Item -ItemType Directory -Path $ConfigRoot -Force | Out-Null }
        $updateLock = Join-Path $ConfigRoot '.ud-preview-update-lock'
        # Exclusive lock shared with the built-in updater.
        New-Item -ItemType Directory -Path $updateLock -ErrorAction Stop | Out-Null
        $lockOwned = $true
    }
    $oldGui = Get-Build $dest $known.gui
    $oldBackend = Get-Build $backendDest $known.backend
    Write-Host "Profile: $Channel ($root)"
    Write-Host "GUI: $oldGui ($dest)"
    Write-Host "Backend: $oldBackend ($backendDest)"
    if ($Mode -eq 'Status') {
        if ($oldGui -eq $targetGuiVersion -and $oldBackend -eq $backendBuild.version -and (Test-Pair $dest $backendDest $ConfigRoot)) { Write-Host 'Usage Dashboard files and bridge pairing verified.'; exit 0 }
        Write-Host 'Usage Dashboard is not fully installed.'
        exit 1
    }
    $otherPreviews = @($profiles.Keys | Where-Object { $_ -ne $Channel -and (Test-Path -LiteralPath (Join-Path (Join-Path $profiles[$_] 'plugins') $id)) })
    if ($otherPreviews.Count -gt 0) { throw 'Another profile contains Usage Dashboard. Resolve it before changing the shared backend.' }
    if ($oldGui -eq 'unknown' -or $oldBackend -eq 'unknown') { throw 'Existing plugin files are modified or unrecognized. No files were changed.' }
    # Only the known diagnostic/preview directories are managed. Never remove
    # the main Usage Dashboard package or modify the host config/database.
    if ($Mode -eq 'Uninstall') {
        Remove-KnownDirectory $dest $known.gui
        Remove-KnownDirectory $backendDest $known.backend
        Write-Host 'Known Usage Dashboard files removed. Restart OpenCode.'
        exit 0
    }
    if (-not (Test-Path -LiteralPath $root -PathType Container)) { throw "Selected profile does not exist: $root" }
    Assert-Source $guiSrc $guiBuild
    Assert-Source $backendSrc $backendBuild

    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $token = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
    $guiJson = ConvertTo-Json -InputObject ([ordered]@{token=$token;directory=$ConfigRoot}) -Compress
    $updateManifest = Get-Content -LiteralPath (Join-Path $PackageRoot 'UpdateManifest.json') -Raw | ConvertFrom-Json
    if ($updateManifest.schema -cne 'usage-dashboard-rune-portable-v1' -or $updateManifest.contract -cne '1.21' -or $updateManifest.version -cne $targetGuiVersion) { throw 'Invalid update manifest.' }
    foreach ($part in @(@{meta=$updateManifest.gui;build=$guiBuild;id=$id},@{meta=$updateManifest.backend;build=$backendBuild;id=$backendId})) {
        if ($part.meta.id -cne $part.id -or $part.meta.version -cne $part.build.version -or @($part.meta.files.PSObject.Properties).Count -ne @($part.build.files.PSObject.Properties).Count) { throw 'Invalid update manifest component.' }
        foreach ($f in $part.build.files.PSObject.Properties) {
            if ($part.meta.files.PSObject.Properties[$f.Name].Value -cne $f.Value) { throw 'Update manifest checksum mismatch.' }
        }
    }
    $backendJson = ConvertTo-Json -InputObject ([ordered]@{token=$token;guiPath=$dest;install=$updateManifest}) -Depth 15 -Compress
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    $suffix = [Guid]::NewGuid().ToString('N')
    # Staging and rollback directories are outside the plugin discovery roots
    # and remain on the same volumes as their respective destinations.
    New-Item -ItemType Directory -Path $plugins -Force | Out-Null
    New-Item -ItemType Directory -Path $backendPlugins -Force | Out-Null
    $guiStage = Join-Path $root ".ud-preview-stage-$suffix"
    $backendStage = Join-Path $ConfigRoot ".ud-preview-stage-$suffix"
    $guiBackup = Join-Path $root ".ud-preview-backup-$suffix"
    $backendBackup = Join-Path $ConfigRoot ".ud-preview-backup-$suffix"
    if ($root -eq $ConfigRoot) { throw 'GUI profile and server config root must be different.' }
    $guiMoved = $false; $backendMoved = $false
    $guiNew = $false; $backendNew = $false
    try {
        New-Item -ItemType Directory -Path $guiStage | Out-Null
        New-Item -ItemType Directory -Path $backendStage | Out-Null
        Copy-Payload $guiSrc $guiStage $guiBuild
        Copy-Payload $backendSrc $backendStage $backendBuild
        [IO.File]::WriteAllText((Join-Path $guiStage 'bridge-token.js'), ('module.exports = ' + $guiJson + ';'), $utf8)
        [IO.File]::WriteAllText((Join-Path $backendStage 'bridge-token.json'), $backendJson, $utf8)
        if ((Get-Build $guiStage $known.gui) -ne $targetGuiVersion -or (Get-Build $backendStage $known.backend) -ne $backendBuild.version -or -not (Test-Pair $guiStage $backendStage $ConfigRoot)) {
            throw 'Staged installation failed verification.'
        }
        if ($oldGui -ne 'absent') { [IO.Directory]::Move($dest, $guiBackup); $guiMoved = $true }
        if ($oldBackend -ne 'absent') { [IO.Directory]::Move($backendDest, $backendBackup); $backendMoved = $true }
        [IO.Directory]::Move($backendStage, $backendDest); $backendNew = $true
        [IO.Directory]::Move($guiStage, $dest); $guiNew = $true
        if ((Get-Build $dest $known.gui) -ne $targetGuiVersion -or (Get-Build $backendDest $known.backend) -ne $backendBuild.version -or -not (Test-Pair $dest $backendDest $ConfigRoot)) {
            throw 'Installed files failed verification.'
        }
    } catch {
        $failure = $_
        # Restore only this transaction's changes, never a foreign directory.
        try {
            if ($guiNew) { Remove-KnownDirectory $dest $known.gui }
            if ($backendNew) { Remove-KnownDirectory $backendDest $known.backend }
            if ($guiMoved) { [IO.Directory]::Move($guiBackup, $dest) }
            if ($backendMoved) { [IO.Directory]::Move($backendBackup, $backendDest) }
            Remove-StagedDirectory $guiStage $guiBuild
            Remove-StagedDirectory $backendStage $backendBuild
        } catch {
            $preserveLock = $true
            Write-Warning "Rollback incomplete. Preserved backup paths: $guiBackup ; $backendBackup. $($_.Exception.Message)"
        }
        throw $failure
    }
    # Verification succeeded; clear only recognized backup files.
    try {
        if ($guiMoved) { Remove-KnownDirectory $guiBackup $known.gui }
        if ($backendMoved) { Remove-KnownDirectory $backendBackup $known.backend }
    } catch { Write-Warning "Installed successfully; backup cleanup incomplete: $($_.Exception.Message)" }
    Write-Host "Previous GUI: $oldGui"
    Write-Host "Installed GUI: $(Get-Build $dest $known.gui)"
    Write-Host "Installed backend: $(Get-Build $backendDest $known.backend)"
    Write-Host 'SUCCESS: Usage Dashboard installed and verified. Restart OpenCode and approve server-write if requested.'
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
} finally {
    if ($lockOwned -and -not $preserveLock) { Remove-Item -LiteralPath $updateLock -ErrorAction SilentlyContinue }
}
