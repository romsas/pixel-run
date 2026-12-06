@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Pixel Run serveris
echo.
echo  ================= PIXEL RUN =================
echo   Zaidimasveikia: http://192.168.0.117:8000
echo.
echo   Telefone atidaryk ta adresa (turbet WiFi tinkle!)
echo.
echo   Stabdyti: uzdaryk so lango spaudziant X
echo  ==============================================
echo.
start "" http://localhost:8000
python -m http.server 8000