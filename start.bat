@echo off
setlocal
cd /d "%~dp0"
title PON Launch Local Server

where node.exe >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Please install Node.js 22 or newer.
  pause
  exit /b 1
)

if not exist "node_modules\vinext\dist\cli.js" (
  echo [PON] Installing dependencies...
  set "HTTP_PROXY=http://127.0.0.1:10808"
  set "HTTPS_PROXY=http://127.0.0.1:10808"
  call npm.cmd ci --ignore-scripts --prefer-offline --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo [ERROR] Dependency installation failed.
    pause
    exit /b 1
  )
  set "HTTP_PROXY="
  set "HTTPS_PROXY="
)

echo.
echo ==================================================
echo   PON / LAUNCH
echo   Open: http://localhost:3000
echo   Press Ctrl+C to stop the local server.
echo ==================================================
echo.

call npm.cmd run dev

if errorlevel 1 (
  echo.
  echo [ERROR] The local server stopped unexpectedly.
  pause
)

endlocal
