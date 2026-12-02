@echo off
chcp 65001 > nul
title Planillas, Libretas y Fichas - Modo desarrollo
cd /d "%~dp0"
echo Iniciando la aplicacion con Node (modo desarrollo)...
echo.
node src\server.js
pause
