@echo off
rem Richtet auf diesem PC eine Aufgabe ein, die stuendlich ohne Fenster nach Updates sieht.
rem Entfernen: schtasks /Delete /TN "Tabzettel Update" /F
schtasks /Delete /TN "Blatt Update" /F >nul 2>&1
schtasks /Create /F /SC HOURLY /TN "Tabzettel Update" /TR "conhost.exe --headless \"%~dp0update.cmd\" still"
pause
