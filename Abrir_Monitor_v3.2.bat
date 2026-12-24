@echo off
setlocal
cd /d "%~dp0"
set PORT=8766
set PY=
where python >nul 2>nul && set PY=python
if not defined PY (where py >nul 2>nul && set PY=py -3)
if not defined PY (
  echo Python no encontrado. Abriendo index.html directamente...
  start "" "%~dp0index.html"
  exit /b 0
)
start "Monitor de la Situacion v3.2 - servidor" /min cmd /c "%PY% -m http.server %PORT% --bind 127.0.0.1"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:%PORT%/"
endlocal
