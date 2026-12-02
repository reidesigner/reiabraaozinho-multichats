@echo off
title ReiAbraaozinho MultiChats - Publicar Nova Versao
color 0b
chcp 65001 >nul

echo ========================================================
echo       👑 REIABRAAOZINHO MULTICHATS - PUBLICAR VERSÃO
echo ========================================================
echo.
echo Este assistente prepara uma nova versão do seu aplicativo
echo para que todos os seus streamers e amigos atualizem
echo automaticamente pela internet!
echo.
echo ========================================================
echo.

set /p NEW_VER="Digite o novo número da versão (exemplo: 1.0.1): "

if "%NEW_VER%"=="" (
  echo.
  echo [ERRO] Nenhuma versao informada. Cancelado.
  pause
  exit /b
)

echo.
echo [1/3] Atualizando package.json para v%NEW_VER%...
powershell -Command "$pkg = Get-Content 'package.json' -Raw | ConvertFrom-Json; $pkg.version = '%NEW_VER%'; $pkg | ConvertTo-Json -Depth 10 | Set-Content 'package.json' -Encoding UTF8"

echo.
echo [2/3] Compilando novo executável e instalador com Auto-Update...
call npm run build

if %ERRORLEVEL% neq 0 (
  echo.
  echo [ERRO] Falha ao compilar. Verifique os erros acima.
  pause
  exit /b
)

echo.
echo [3/4] Atualizando executáveis na pasta principal...
copy /Y "dist\ReiAbraaozinho-MultiChats-Portable-v%NEW_VER%.exe" "ReiAbraaozinho-MultiChats-Portable.exe" >nul 2>&1
copy /Y "dist\ReiAbraaozinho-MultiChats-Instalador-v%NEW_VER%.exe" "ReiAbraaozinho-MultiChats-Instalador.exe" >nul 2>&1

echo.
echo [4/4] Enviando automaticamente para o GitHub Releases...
call node upload_to_github.js %NEW_VER%

echo.
echo ========================================================
echo   🎉 VERSÃO v%NEW_VER% PUBLICADA COM SUCESSO!
echo ========================================================
echo.
echo Link oficial: https://github.com/reidesigner/reiabraaozinho-multichats/releases/tag/v%NEW_VER%
echo.
echo PRONTO! Todos que estiverem usando o aplicativo vão
echo receber o aviso e atualizar automaticamente pela internet!
echo ========================================================
echo.
pause
