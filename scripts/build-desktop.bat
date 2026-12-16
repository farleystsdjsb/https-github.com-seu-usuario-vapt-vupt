@echo off
rem Gera os 4 instaladores desktop do Vapt-Vupt: passageiro, motorista, admin e completo.
rem Cada um instala em pasta propria (appId distinto) e nao sobrescreve o outro.
cd /d "%~dp0.."
set "VITE_API_BASE=https://https-github-com-seu-usuario-vapt-vupt.onrender.com"

echo === Empacotando servidor embutido ===
call npx esbuild server/index.ts --bundle --platform=node --format=cjs --outfile=desktop/server.cjs --log-level=warning || exit /b 1

call :app passenger eb-passageiro Vapt-Vupt-Passageiro-Setup.exe || exit /b 1
call :app driver eb-motorista Vapt-Vupt-Motorista-Setup.exe || exit /b 1
call :app admin eb-admin Vapt-Vupt-Admin-Setup.exe || exit /b 1
call :app none eb-completo Vapt-Vupt-Completo-Setup.exe || exit /b 1
echo.
echo TODOS OS INSTALLERS GERADOS em installer\ e copiados para F:\App\apk.
goto :eof

:app
set "VITE_DEFAULT_ROLE=%~1"
set "VITE_APP_THEME=%~1"
echo === Building %~3 (role=%~1) ===
call npm run build -- --mode desktop || exit /b 1
call npx electron-builder --win nsis --config desktop\%~2.json || exit /b 1
copy /y "installer\%~3" "F:\App\apk\%~3" >nul || exit /b 1
echo OK %~3
goto :eof