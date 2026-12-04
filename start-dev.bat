@echo off
rem Starts every Outcasts dev server in its own window (see start-dev.ps1).
rem Wrapper so double-clicking does not open the .ps1 in Notepad.
rem
rem   start-dev.bat                 web + API + Places + Expo, including configured ngrok
rem   start-dev.bat -NoMobile       skip Metro (fastest for web/API work)
rem   start-dev.bat -Check          validate the setup, start nothing
rem   start-dev.bat -Install        install dependencies first
rem   start-dev.bat -NoTunnel       keep the API local
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dev.ps1" %*
if errorlevel 1 pause
