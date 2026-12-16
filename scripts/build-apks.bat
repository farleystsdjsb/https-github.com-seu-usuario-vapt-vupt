@echo off
rem Gera os 4 APKs do Vapt-Vupt: passageiro, motorista, admin e completo.
cd /d "%~dp0.."
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=C:\Users\DSK21\AppData\Local\Android\Sdk"
rem Aponta para o app hospedado (funciona em qualquer rede). Para usar só no Wi-Fi local, troque por http://192.168.0.111:3000
set "VITE_API_BASE=https://https-github-com-seu-usuario-vapt-vupt.onrender.com"

call :build passenger "Vapt-Vupt Passageiro" Vapt-Vupt-Passageiro.apk || exit /b 1
call :build driver "Vapt-Vupt Motorista" Vapt-Vupt-Motorista.apk || exit /b 1
call :build admin "Vapt-Vupt Admin" Vapt-Vupt-Admin.apk || exit /b 1
call :build "" "Vapt-Vupt" Vapt-Vupt-Completo.apk || exit /b 1
echo.
echo TODOS OS APKS GERADOS.
goto :eof

:build
set "VITE_DEFAULT_ROLE=%~1"
set "APP_LABEL=%~2"
echo === Building %~3 (role=%~1) ===
call npm run build || exit /b 1
call npx cap sync android || exit /b 1
node -e "const fs=require('fs');const p='android/app/src/main/res/values/strings.xml';let s=fs.readFileSync(p,'utf8');s=s.replace(/<string name=\"app_name\">[^<]*<\/string>/,'<string name=\"app_name\">'+process.env.APP_LABEL+'</string>');fs.writeFileSync(p,s)" || exit /b 1
pushd android
call gradlew.bat assembleDebug --no-daemon -q || (popd & exit /b 1)
popd
copy /y "android\app\build\outputs\apk\debug\app-debug.apk" "%~3" >nul || exit /b 1
echo OK %~3
goto :eof