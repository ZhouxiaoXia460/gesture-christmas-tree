@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8765

set "SERVER="
where python >nul 2>nul && set "SERVER=python -m http.server %PORT%"
if not defined SERVER ( where py >nul 2>nul && set "SERVER=py -m http.server %PORT%" )
if not defined SERVER ( where node >nul 2>nul && set "SERVER=npx --yes http-server -p %PORT% -c-1" )

if not defined SERVER (
  echo [!] 未检测到 Python 或 Node。
  echo     可以尝试直接双击 index.html（部分浏览器支持摄像头），
  echo     但推荐安装 Python 后再运行本脚本以获得完整体验。
  pause
  exit /b 1
)

echo ==============================================
echo   手势魔法圣诞树  -  http://localhost:%PORT%
echo   关闭后台弹出的服务器窗口即可停止
echo ==============================================
start "XmasServer" /min cmd /c "%SERVER%"
timeout /t 2 /nobreak >nul
start "" "http://localhost:%PORT%/index.html"
timeout /t 4 >nul
exit /b 0
