@echo off
title NovaPOS - Installer
color 0B
echo.
echo  ===============================================
echo            NovaPOS - First Time Setup
echo  ===============================================
echo.
echo  Installing required components...
echo.

where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] Python is not installed.
    echo  Please install Python 3.9+ from https://www.python.org/downloads/
    echo  Make sure to check "Add Python to PATH" during installation.
    pause
    exit /b 1
)

python -m pip install --upgrade pip
python -m pip install -r requirements.txt

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo  [ERROR] Failed to install dependencies.
    pause
    exit /b 1
)

echo.
echo  ===============================================
echo            Installation Complete!
echo  ===============================================
echo.
echo  You can now run "run.bat" to start NovaPOS.
echo.
pause
