@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Can cai Node.js 22 tro len truoc.
  pause
  exit /b 1
)
if not exist node_modules (
  call npm ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node -e "fetch('http://localhost:3002/api/config').then(r=>r.json()).then(c=>process.exit(c.configured?0:1)).catch(()=>process.exit(1))" >nul 2>nul
if not errorlevel 1 (
  start "" "http://localhost:3002"
  exit /b 0
)
start "" "http://localhost:3002"
call npm start
pause
