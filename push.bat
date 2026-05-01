@echo off
title NovaPOS - Push to GitHub
color 0B
setlocal

cd /d "%~dp0"

set "REPO_URL=https://github.com/Tariqbaloch786/NovaPOS.git"

echo.
echo  ===============================================
echo            Pushing NovaPOS to GitHub
echo  ===============================================
echo.

where git >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo  [ERROR] Git is not installed.
    echo          Install it from https://git-scm.com/download/win
    pause
    exit /b 1
)

if not exist .git (
    echo  [1/5] git init
    git init
    git branch -M main
) else (
    echo  [1/5] Repo already initialised, skipping init
)

echo.
echo  [2/5] git add .
git add .

echo.
echo  [3/5] Files that will be pushed (junk filtered by .gitignore):
git status --short

echo.
echo  -----------------------------------------------
echo   Verify above: NO data/, dist/, build/, .db files
echo  -----------------------------------------------
choice /M "  Looks clean? Continue with commit and push"
if errorlevel 2 (
    echo Aborted.
    pause
    exit /b 0
)

echo.
echo  [4/5] git commit
git diff --cached --quiet
if %ERRORLEVEL% EQU 0 (
    echo  Nothing new to commit.
) else (
    git commit -m "Update NovaPOS"
)

git remote -v | findstr /C:"origin" >nul
if %ERRORLEVEL% NEQ 0 (
    git remote add origin %REPO_URL%
)

echo.
echo  [5/5] git push -u origin main
echo.
echo  When asked, paste your GitHub Personal Access Token (NOT your password).
echo  Generate one at: https://github.com/settings/tokens
echo  Tick the "repo" scope, click Generate, copy, paste here.
echo.
git push -u origin main

if %ERRORLEVEL% EQU 0 (
    echo.
    echo  ===============================================
    echo                  PUSH SUCCESSFUL
    echo  ===============================================
    echo.
    echo  Open: %REPO_URL:.git=%
    echo.
) else (
    echo.
    echo  Push failed. Check the error above.
)

pause
