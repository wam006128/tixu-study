@echo off
setlocal
cd /d "%~dp0"
set "TIXU_NODE="
set "TIXU_OPEN=--open"
if /i "%~1"=="--no-open" set "TIXU_OPEN="
for /f "delims=" %%I in ('where node.exe 2^>nul') do if not defined TIXU_NODE set "TIXU_NODE=%%I"
if not defined TIXU_NODE for /d %%I in ("%USERPROFILE%\.codex\tools\skill-runtime\node\node-*") do if exist "%%I\node.exe" set "TIXU_NODE=%%I\node.exe"
if defined TIXU_NODE (
  "%TIXU_NODE%" "%~dp0server.mjs" %TIXU_OPEN%
  if errorlevel 1 pause
) else (
  echo Node.js 22 or later is required to launch TiXu.
  pause
)
