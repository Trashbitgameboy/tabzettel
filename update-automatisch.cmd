@echo off
rem Richtet auf diesem PC eine Aufgabe ein, die stuendlich ohne Fenster nach Updates sieht.
rem Entfernen: schtasks /Delete /TN "Blatt Update" /F
schtasks /Create /F /SC HOURLY /TN "Blatt Update" /TR "conhost.exe --headless \"%~dp0update.cmd\" still"
pause
