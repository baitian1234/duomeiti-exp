@echo off
chcp 65001 >nul
title VideoRemake

cd /d "%~dp0"
set "PYTHONPATH=%~dp0src"
set "PYTHONUTF8=1"

set "PY_CMD=python"
if exist "%~dp0.venv\Scripts\python.exe" set "PY_CMD=%~dp0.venv\Scripts\python.exe"

echo Starting VideoRemake web showcase (close this window to stop)...
echo.
"%PY_CMD%" -m videoremake.cli web --host 0.0.0.0 --port 8000 --open

if errorlevel 1 (
    echo.
    echo Hint: run "pip install -e .[web]" once before launching.
    pause
)
