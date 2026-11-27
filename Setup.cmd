@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\setup.ps1" %*
if errorlevel 1 (
  echo.
  echo Setup stopped. Read the error above; existing projects and databases were not replaced.
  pause
  exit /b 1
)
echo.
echo Setup complete. Open Final_Footy_Ai on your Desktop, then run Start.cmd.
pause
