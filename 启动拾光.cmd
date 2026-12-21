@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where wsl.exe >nul 2>nul
if errorlevel 1 goto native
wsl.exe -d Ubuntu-24.04 --exec /bin/true >nul 2>nul
if not "%errorlevel%"=="0" goto default_wsl
wsl.exe -d Ubuntu-24.04 --exec bash scripts/start.sh
exit /b %errorlevel%

:default_wsl
wsl.exe --exec bash scripts/start.sh
exit /b %errorlevel%

:native
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 24 ? 1 : 0)" >nul 2>nul
if errorlevel 1 (
  echo 请安装 Node.js 24 或更新版本，或使用已配置的 WSL 环境。
  exit /b 1
)
if not exist node_modules\.bin\tsc.cmd call npm ci
if errorlevel 1 exit /b %errorlevel%
if not exist dist\index.html call npm run build
if errorlevel 1 exit /b %errorlevel%
call npm start
exit /b %errorlevel%
