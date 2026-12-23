@echo off
setlocal
echo ============================================
echo   VideoMind AI - Windows Setup Script
echo ============================================

cd /d "%~dp0"

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo [OK] Created .env from .env.example
)

echo.
echo [1/4] Checking Python / uv...
where uv >nul 2>nul
if %errorlevel%==0 (
    echo [OK] uv found. Creating backend virtual environment...
    cd backend
    uv venv --python 3.12 .venv
    uv pip install --python .venv\Scripts\python.exe -r requirements.txt
    cd ..
) else (
    where python >nul 2>nul
    if %errorlevel% neq 0 (
        echo [ERROR] Python 3.12+ or uv is required. Install from https://www.python.org/downloads/
        exit /b 1
    )
    cd backend
    python -m venv .venv
    .venv\Scripts\pip.exe install -r requirements.txt
    cd ..
)

echo.
echo [2/4] Running database migrations...
cd backend
.venv\Scripts\alembic.exe upgrade head
cd ..

echo.
echo [3/4] Installing frontend dependencies...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js 20+ is required. Install from https://nodejs.org/
    exit /b 1
)
cd frontend
call npm.cmd install --no-audit --no-fund
cd ..

echo.
echo [4/4] Checking FFmpeg and Ollama...
where ffmpeg >nul 2>nul
if %errorlevel% neq 0 (
    echo [INFO] System ffmpeg not on PATH. VideoMind AI will use bundled imageio-ffmpeg or you can run: winget install Gyan.FFmpeg
) else (
    echo [OK] System FFmpeg detected.
)

where ollama >nul 2>nul
if %errorlevel% neq 0 (
    echo [WARN] Ollama is not installed on PATH.
    echo        Download Ollama from: https://ollama.com/download
    echo        After installing, run: ollama pull qwen2.5:1.5b
) else (
    echo [OK] Ollama detected. Pulling lightweight multilingual model qwen2.5:1.5b...
    ollama pull qwen2.5:1.5b
)

echo.
echo ============================================
echo   Setup Complete! Run start.bat to launch.
echo ============================================
pause
