@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [Bunboard] Node.js is not installed.
  echo Please install Node.js ^(LTS^) from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [Bunboard] npm was not found in PATH.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [Bunboard] Installing dependencies...
  call npm install
  if errorlevel 1 goto :error
)

if not exist "node_modules\electron\dist\electron.exe" (
  if not exist "node_modules\electron\install.js" (
    echo [Bunboard] Installing Electron ^(no-save^)...
    call npm install --no-save electron
    if errorlevel 1 goto :error
  )
  if not exist "node_modules\electron\dist\electron.exe" (
    if exist "node_modules\electron\install.js" (
      echo [Bunboard] Downloading Electron binary...
      call node "node_modules\electron\install.js"
      if errorlevel 1 goto :error
    )
  )
)

if not exist "dist\index.html" (
  echo [Bunboard] Building app...
  call npm run build
  if errorlevel 1 goto :error
)

echo [Bunboard] Starting Electron...
if exist "node_modules\electron\dist\electron.exe" (
  start "" "node_modules\electron\dist\electron.exe" .
  goto :eof
) else if exist "node_modules\.bin\electron.cmd" (
  start "" /min cmd /c ""node_modules\.bin\electron.cmd" ."
  goto :eof
) else (
  start "" /min cmd /c "electron ."
  goto :eof
)

:error
echo.
echo [Bunboard] Failed to start Electron.
pause
exit /b 1
