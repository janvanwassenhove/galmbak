@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Installeer eerst Node.js via https://nodejs.org && pause && exit /b 1)
if not exist node_modules call npm install || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)
call npm start
pause
