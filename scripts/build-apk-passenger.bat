@echo off
rem Gera APENAS o APK do Passageiro do Vapt-Vupt.
cd /d "%~dp0.."
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=C:\Users\DSK21\AppData\Local\Android\Sdk"
set "VITE_API_BASE=https://https-github-com-seu-usuario-vapt-vupt.onrender.com"
set "VITE_DEFAULT_ROLE=passenger"
set "APP_LABEL=Vapt-Vupt Passageiro"
set "PKG_SUFFIX=passenger"
set "VITE_APP_THEME=passenger"

echo === Building Vapt-Vupt-Passageiro.apk ===
call npm run build || exit /b 1
call npx cap sync android || exit /b 1
call node scripts\make-icons.mjs %PKG_SUFFIX% || exit /b 1
node -e "const fs=require('fs');const p='android/app/src/main/res/values/strings.xml';let s=fs.readFileSync(p,'utf8');s=s.replace(/<string name=\"app_name\">[^<]*<\/string>/,'<string name=\"app_name\">'+process.env.APP_LABEL+'</string>');fs.writeFileSync(p,s)" || exit /b 1
node -e "const fs=require('fs');const p='android/app/build.gradle';let s=fs.readFileSync(p,'utf8');const q=String.fromCharCode(34);const i=s.indexOf('applicationId '+q);const j=s.indexOf(q,i+15);if(i<0||j<0)process.exit(1);s=s.slice(0,i)+'applicationId '+q+'br.com.vaptvupt.'+process.env.PKG_SUFFIX+q+s.slice(j+1);fs.writeFileSync(p,s)" || exit /b 1
pushd android
call gradlew.bat assembleDebug --no-daemon -q || (popd & exit /b 1)
popd
copy /y "android\app\build\outputs\apk\debug\app-debug.apk" "Vapt-Vupt-Passageiro.apk" >nul || exit /b 1
copy /y "Vapt-Vupt-Passageiro.apk" "F:\App\apk\Vapt-Vupt-Passageiro.apk" >nul || exit /b 1
echo OK Vapt-Vupt-Passageiro.apk (copia tambem para F:\App\apk)