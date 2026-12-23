@echo off
setlocal
title QA-RAG Setup & Workflow Bot Launcher
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 22.5+ is required but was not found on PATH.
  echo Download Node.js LTS from: https://nodejs.org/
  pause
  exit /b 1
)

set "TARGET_ROOT=%~1"
if "%TARGET_ROOT%"=="" (
  set "TARGET_ROOT=%~dp0"
)
if "%TARGET_ROOT:~-1%"=="\" set "TARGET_ROOT=%TARGET_ROOT:~0,-1%"

echo ============================================================
echo   QA-RAG Setup ^& Workflow Bot Chatbox
echo   Project: %TARGET_ROOT%
echo   URL    : http://127.0.0.1:4310
echo ============================================================
echo.
echo Opening browser automatically... (Keep this window open; press Ctrl+C to stop)

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:4310"
node "%~dp0bin\qa-rag.js" bot --root "%TARGET_ROOT%" --port 4310
pause
