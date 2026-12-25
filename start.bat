@echo off
rem Starts the backend and the frontend in two windows, then opens the website.
rem Run the setup steps in README.md once before you use this file.
cd /d "%~dp0"

if not exist "backend\.env" (
  echo The project is not set up yet. Follow the steps in README.md first.
  pause
  exit /b 1
)
if not exist "backend\node_modules" call :install backend || exit /b 1
if not exist "frontend\node_modules" call :install frontend || exit /b 1

start "Healthcare backend" /d "%~dp0backend" cmd /k "npm.cmd start"
start "Healthcare frontend" /d "%~dp0frontend" cmd /k "npm.cmd run dev"
timeout /t 6 /nobreak >nul
start "" http://localhost:5173
exit /b 0

:install
echo Installing the packages of the %1...
pushd %1
call npm.cmd install
if errorlevel 1 (
  popd
  echo The installation failed. Read the message above.
  pause
  exit /b 1
)
popd
exit /b 0
