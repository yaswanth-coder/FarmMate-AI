@echo off
setlocal
cd /d "%~dp0"
py -3.12 --version >nul 2>&1
if not errorlevel 1 (
  py -3.12 start.py
) else (
  py -3.13 --version >nul 2>&1
  if not errorlevel 1 (
    py -3.13 start.py
  ) else (
    python start.py
  )
)
if errorlevel 1 (
  echo Install Python 3.12 or 3.13 and check the error above.
  pause
)
