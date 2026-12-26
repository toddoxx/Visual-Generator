@echo off
setlocal
cd /d "%~dp0"
if exist ".tools\node\node.exe" set "PATH=%~dp0.tools\node;%PATH%"
where node >nul 2>nul || (echo Node.js was not found. Install it from https://nodejs.org and run this again. & pause & exit /b 1)
if not exist node_modules call npm install || (pause & exit /b 1)
if not exist dist call npm run build || (pause & exit /b 1)
echo Generative Visual Studio is at http://localhost:5180  -  close this window to stop it.
node node_modules\vite\bin\vite.js preview --port 5180 --strictPort --open
if errorlevel 1 pause
