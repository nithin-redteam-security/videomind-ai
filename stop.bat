@echo off
echo Stopping VideoMind AI services...

taskkill /FI "WINDOWTITLE eq VideoMind-Backend*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq VideoMind-Frontend*" /T /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq VideoMind-Ollama*" /T /F >nul 2>nul

echo VideoMind AI windows closed.
pause
