@echo off
title ReiAbraaozinho MultiChats - Twitch, Kick & TikTok (OBS Studio)
color 0a

echo ========================================================
echo       👑 REIABRAAOZINHO MULTICHATS (OBS STUDIO)
echo   Twitch: reiabraaozinho
echo   Kick:   reiabraaozinho
echo   TikTok: @reiabraaozinhooficial
echo ========================================================
echo.
echo [1/2] Verificando dependencias...
if not exist node_modules (
  echo Instalando modulos necessarios...
  call npm install
)

echo [2/2] Iniciando servidor do chat na porta 3333...
echo.
echo Link do Overlay para o OBS:
echo http://localhost:3333/overlay.html
echo.
echo Abrindo o painel de controle no seu navegador...
start http://localhost:3333

echo.
echo Servidor em execucao. Mantenha esta janela aberta durante a live!
echo.
node server.js

pause
