@echo off
title NovaPOS - Build Installer
color 0B
setlocal

cd /d "%~dp0"

echo.
echo  ===============================================
echo            Building NovaPOS Installer
echo  ===============================================
echo.

where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] Python is not installed or not on PATH.
    echo          Install Python 3.9+ and re-run this script.
    pause
    exit /b 1
)

echo  [1/5] Installing build dependencies...
python -m pip install --upgrade pip >nul
python -m pip install -r requirements-build.txt
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] Failed to install build dependencies.
    pause
    exit /b 1
)

echo.
echo  [2/5] Regenerating icon...
python make_icon.py
if not exist icon.ico (
    echo  [ERROR] icon.ico was not produced.
    pause
    exit /b 1
)

echo.
echo  [3/5] Cleaning previous build output...
if exist build rmdir /s /q build
if exist dist rmdir /s /q dist
if exist installer_output rmdir /s /q installer_output

echo.
echo  [4/5] Bundling app with PyInstaller...
python -m PyInstaller --clean --noconfirm NovaPOS.spec
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] PyInstaller failed.
    pause
    exit /b 1
)
if not exist "dist\NovaPOS\NovaPOS.exe" (
    echo  [ERROR] dist\NovaPOS\NovaPOS.exe was not produced.
    pause
    exit /b 1
)

echo.
echo  [5/5] Compiling Inno Setup installer...
set "ISCC="
if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"     set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe"          set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if "%ISCC%"=="" (
    where iscc.exe >nul 2>nul && for /f "delims=" %%I in ('where iscc.exe') do set "ISCC=%%I"
)
if "%ISCC%"=="" (
    echo.
    echo  [WARN] Inno Setup 6 (ISCC.exe) was not found.
    echo         Install it from https://jrsoftware.org/isdl.php and re-run.
    echo         The .exe is built under dist\NovaPOS\ — you can ship that
    echo         folder, but you won't have a single-file installer.
    pause
    exit /b 1
)
"%ISCC%" installer.iss
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] Inno Setup compile failed.
    pause
    exit /b 1
)

echo.
echo  ===============================================
echo                 BUILD COMPLETE
echo  ===============================================
echo.
echo  Installer: installer_output\NovaPOS-Setup-1.0.0.exe
echo.
echo  Ship that one .exe to your customers — double-click,
echo  Next, Next, Install. App data stays in
echo  %%LOCALAPPDATA%%\NovaPOS even across reinstalls.
echo.
pause
