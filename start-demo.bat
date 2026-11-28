@echo off
title GrosirFlow - Wholesale & Retail OS (Portfolio Demo)
cd /d "%~dp0"
echo ===============================================================
echo   GROSIRFLOW - WHOLESALE ^& RETAIL GROCERY OS (BILINGUAL DEMO)
echo ===============================================================
echo.
echo Opening local portfolio demo at http://localhost:3000 ...
echo Demo Owner PIN: 123456  ^|  Demo Cashier PIN: 111111
echo (Or use 1-Click Role Switcher directly in the UI!)
echo.
start "" http://localhost:3000
if exist ".next\BUILD_ID" (
  npm run start
) else (
  npm run dev
)
pause
