@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Cutline needs Node.js 20 or newer: https://nodejs.org
  echo Install it, then run this file again.
  echo.
  pause
  exit /b 1
)

node "%~dp0scripts\launch.mjs"
if errorlevel 1 (
  echo.
  echo Cutline stopped with an error. The message above says why.
  pause
)
