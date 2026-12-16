@echo off
rem Botao Liga/Desliga do servidor Vapt-Vupt.
rem Servidor LIGADO na porta 3000 -> desliga. Desligado -> liga.
cd /d "%~dp0"

netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul 2>&1
if %errorlevel%==0 goto :desligar

echo Ligando o servidor...
start "Servidor Vapt-Vupt" /min cmd /c "npm start"
rem espera subir (max 20s)
set "T=0"
:espera
ping -n 2 127.0.0.1 >nul
curl -s -m 2 -o nul http://localhost:3000/api/config && goto :ligado
set /a T+=1
if %T% lss 20 goto :espera
powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('O servidor nao respondeu em 20s. Abra a janela '+String.fromCharCode(39)+'Servidor Vapt-Vupt'+String.fromCharCode(39)+' para ver o erro.','Vapt-Vupt')" 2>nul
goto :fim

:ligado
powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('Servidor LIGADO!'+[Environment]::NewLine+'PC: http://localhost:3000'+[Environment]::NewLine+'Celular: http://192.168.0.111:3000','Vapt-Vupt')" 2>nul
goto :fim

:desligar
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3000 .*LISTENING"') do taskkill /pid %%p /T /F >nul 2>&1
powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('Servidor DESLIGADO.','Vapt-Vupt')" 2>nul
goto :fim

:fim