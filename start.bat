@echo off
title AB Vigor ERP
cd /d "%~dp0"
node Application\health-check.js
if not errorlevel 1 (
  echo AB Vigor ERP is already running.
  start "" http://127.0.0.1:4178
  exit /b 0
)
echo Starting AB Vigor ERP at http://127.0.0.1:4178
echo Keep this window open. Press Ctrl+C to stop.
start "" /b cmd /c "ping -n 4 127.0.0.1 >nul & start http://127.0.0.1:4178"
node Application\server.js
pause
