@echo off
chcp 65001 >nul
title The Hollow Cabin
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadı. https://nodejs.org adresinden LTS sürümünü kurup bu dosyayı yeniden aç.
  pause
  exit /b 1
)
if not exist node_modules\selfsigned (
  echo [1/3] Paketler kuruluyor, ilk seferde birkaç dakika sürebilir...
  call npm install
  if errorlevel 1 goto hata
)
echo [2/3] Sesler indiriliyor ve oyun derleniyor...
call npm run build
if errorlevel 1 goto hata
echo [3/3] Oyun açılıyor. Oynarken bu pencereyi kapatma.
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
call npm start
pause
exit /b 0
:hata
echo.
echo Bir adım başarısız oldu. Yukarıdaki hatayı kopyalayıp bana gönder.
pause
exit /b 1
