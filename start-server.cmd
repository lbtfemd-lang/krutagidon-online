@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Krutagidon - Server (Radmin VPN)

set "NODE_BIN=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "%LOCALAPPDATA%\Programs\node\node.exe" (
    set "NODE_BIN=%LOCALAPPDATA%\Programs\node\node.exe"
  ) else (
    echo [ERROR] Node.js not found in PATH or "%LOCALAPPDATA%\Programs\node\node.exe"
    pause
    exit /b 1
  )
)

echo ============================================
echo   KRUTAGIDON - Local Hosting (Radmin VPN)
echo   Keep this window open while playing.
echo ============================================
echo.

"%NODE_BIN%" server.js
if errorlevel 1 (
  echo.
  echo Server exited with an error.
  pause
)
