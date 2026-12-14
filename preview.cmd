@echo off
cd /d "%~dp0"
call npm.cmd run preview -- --host 127.0.0.1 --port 5173 --strictPort
pause
