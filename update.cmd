@echo off
rem Holt die neueste Version von GitHub. Tabzettel zeigt danach unten "Update - jetzt neu laden".
git -C "%~dp0." pull --ff-only
if "%~1"=="" pause
