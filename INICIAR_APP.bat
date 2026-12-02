@echo off
set ELECTRON_RUN_AS_NODE=
title ReiAbraaozinho MultiChats - Twitch, Kick, TikTok & YouTube
color 0a
chcp 65001 >nul

echo ========================================================
echo       👑 REIABRAAOZINHO MULTICHATS (EDIÇÃO ULTRA-LEVE)
echo   Twitch:   reiabraaozinho
echo   Kick:     reiabraaozinho
echo   TikTok:   @reiabraaozinhooficial
echo   YouTube:  @reiabraaozinho
echo ========================================================
echo.
echo [1/2] Verificando arquivos do aplicativo...
if not exist node_modules (
  echo Instalando dependencias necessarias, aguarde...
  call npm install
)

echo [2/2] Abrindo ReiAbraaozinho MultiChats na sua tela...
echo.
echo ========================================================
echo   INSTRUÇÕES RÁPIDAS:
echo ========================================================
echo   * O Chat Flutuante vai abrir direto na sua tela.
echo   * Para abrir o Painel, clique no botao "Painel" no topo do chat.
echo   * Arraste o Chat pelo topo para colocar onde quiser.
echo   * Pressione F9 no teclado para travar/destravar no jogo!
echo   * Link para o OBS Studio (Chat):  http://localhost:3333/overlay.html
echo ========================================================
echo.

start "" "node_modules\.bin\electron.cmd" main.js
timeout /t 3 /nobreak >nul
exit
