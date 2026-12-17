@echo off
REM Usage Dashboard
REM Copyright (c) 2026 ItanBlackwell.
REM SPDX-License-Identifier: MPL-2.0
REM Source: https://github.com/ItanBlackwell/usage-dashboard
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\Manage-UsageDashboard.ps1" -Mode Status -PackageRoot "%~dp0." %*
set "RESULT=%ERRORLEVEL%"
echo.
if not "%RESULT%"=="0" (echo Status check failed.) else (echo Status check complete.)
pause
exit /b %RESULT%
