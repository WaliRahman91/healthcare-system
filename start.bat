@echo off
rem Starts the backend and the frontend in two windows, then opens the website.
rem Run the setup steps in README.md once before you use this file.
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
  echo The project is not set up yet. Follow the steps in README.md first.
  pause
  exit /b 1
)

start "Healthcare backend" /d "%~dp0backend" cmd /k ".venv\Scripts\python.exe -m uvicorn main:app --port 8000"
start "Healthcare frontend" /d "%~dp0frontend" cmd /k "npm.cmd run dev"
timeout /t 6 /nobreak >nul
start "" http://localhost:5173
