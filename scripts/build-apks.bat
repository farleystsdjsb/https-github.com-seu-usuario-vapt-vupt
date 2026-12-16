@echo off
rem Gera os 4 APKs do Vapt-Vupt: passageiro, motorista, admin e completo.
cd /d "%~dp0.."
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=C:\Users\DSK21\AppData\Local\Android\Sdk"
rem Aponta para o app hospedado (funciona em qualquer rede). Para usar só no Wi-Fi local, troque por http://192.168.0.111:3000
set "VITE_API_BASE=https://https-github-com-seu-usuario-vapt-vupt.onrender.com"

rem 4o argumento = sufixo do applicationId (apps lado a lado no celular)
call :build passenger "Vapt-Vupt Passageiro" Vapt-Vupt-Passageiro.apk passageiro || exit /b 1
call :build driver "Vapt-Vupt Motorista" Vapt-Vupt-Motorista.apk motorista || exit /b 1
call :build admin "Vapt-Vupt Admin" Vapt-Vupt-Admin.apk admin || exit /b 1
call :build "" "Vapt-Vupt" Vapt-Vupt-Completo.apk app || exit /b 1
echo.
echo TODOS OS APKS GERADOS.
goto :eof

:build
set "VITE_DEFAULT_ROLE=%~1"
set "APP_LABEL=%~2"
set "PKG_SUFFIX=%~4"
set "VITE_APP_THEME=%~4"
echo === Building %~3 (role=%~1 pkg=br.com.vaptvupt.%~4) ===
call npm run build || exit /b 1
call npx cap sync android || exit /b 1
call node scripts\make-icons.mjs %PKG_SUFFIX% || exit /b 1
node -e "const fs=require('fs');const p='android/app/src/main/res/values/strings.xml';let s=fs.readFileSync(p,'utf8');s=s.replace(/<string name=\"app_name\">[^<]*<\/string>/,'<string name=\"app_name\">'+process.env.APP_LABEL+'</string>');fs.writeFileSync(p,s)" || exit /b 1
node -e "const fs=require('fs');const p='android/app/build.gradle';let s=fs.readFileSync(p,'utf8');const q=String.fromCharCode(34);const i=s.indexOf('applicationId '+q);const j=s.indexOf(q,i+15);if(i<0||j<0)process.exit(1);s=s.slice(0,i)+'applicationId '+q+'br.com.vaptvupt.'+process.env.PKG_SUFFIX+q+s.slice(j+1);fs.writeFileSync(p,s)" || exit /b 1
pushd android
call gradlew.bat assembleDebug --no-daemon -q || (popd & exit /b 1)
popd
copy /y "android\app\build\outputs\apk\debug\app-debug.apk" "%~3" >nul || exit /b 1
echo OK %~3
goto :eof