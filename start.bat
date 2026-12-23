@echo off
setlocal
cd /d "%~dp0"

echo Starting VideoMind AI...

:: Start Ollama if installed and not already running
where ollama >nul 2>nul
if %errorlevel%==0 (
    curl -s http://localhost:11434/api/tags >nul 2>nul
    if %errorlevel% neq 0 (
        echo Starting local Ollama server...
        start "VideoMind-Ollama" /min cmd /c "ollama serve"
        timeout /t 2 /nobreak >nul
    )
)

echo Starting FastAPI backend on http://127.0.0.1:8000 ...
start "VideoMind-Backend" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000"

echo Starting Next.js frontend on http://localhost:3000 ...
start "VideoMind-Frontend" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev"

echo.
echo VideoMind AI is launching:
echo   Frontend: http://localhost:3000
echo   Backend:  http://127.0.0.1:8000
echo   API Docs: http://127.0.0.1:8000/docs
echo.
echo Run stop.bat to stop the servers.
