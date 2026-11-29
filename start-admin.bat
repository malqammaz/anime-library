@echo off
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 or newer must already be available on PATH.
  pause
  exit /b 1
)
node.exe "%~dp0tools\start-admin.mjs"
if errorlevel 1 (
  pause
  exit /b 1
)
