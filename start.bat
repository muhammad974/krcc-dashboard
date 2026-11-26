@echo off
title KRCC Dashboard
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org , install it, then run this file again.
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo A new .env file was created. Fill in the values, save, close Notepad, then run start.bat again.
  notepad ".env"
  pause
  exit /b 0
)
echo Starting KRCC Dashboard... open http://localhost:3000 in your browser. Close this window to stop.
node server.js
pause
