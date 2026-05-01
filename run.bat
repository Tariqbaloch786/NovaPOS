@echo off
title NovaPOS
color 0B

cd /d "%~dp0"

where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] Python is not installed.
    echo  Please run install.bat first or install Python 3.9+
    pause
    exit /b 1
)

python -c "import flask" >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo  Dependencies not found. Running first-time setup...
    echo.
    python -m pip install -r requirements.txt
)

echo.
echo  ===============================================
echo                    NovaPOS
echo            Modern Point of Sale System
echo  ===============================================
echo.
echo  Starting NovaPOS...
echo  Your browser will open automatically.
echo.
echo  To stop the server, close this window or press Ctrl+C
echo  ===============================================
echo.

start "" http://127.0.0.1:5000
python app.py

pause
