# Blatt

Ein schlichtes Blatt Text im neuen Tab. Keine Konten, keine Netzwerkzugriffe.

## Installieren (Chrome, Edge, Brave)

1. `chrome://extensions` bzw. `edge://extensions` öffnen.
2. **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** und diesen Ordner auswählen.
4. Eine andere New-Tab-Erweiterung vorher deaktivieren (nicht entfernen, sonst gehen deren Daten verloren).

Nach einer Änderung am Code: auf der Erweiterungsseite bei Blatt auf **Neu laden** klicken.

## Demo

`newtab.html` direkt im Browser öffnen. Die Demo speichert getrennt von der Erweiterung.

## Funktionen (0.2.0)

- Automatisches Speichern bei jeder Eingabe, lokal im Browser
- Mehrere Notizen als Reiter: **+** legt eine neue an, Doppelklick benennt um
- Ohne eigenen Namen heißt ein Reiter wie die erste Zeile der Notiz
- Löschen mit zweitem Klick zur Bestätigung (nicht rückgängig zu machen)
- Eingefügter Text ist immer reiner Text
- Pro Notiz: alles kopieren und exportieren; Importieren (`.md`, `.txt`) legt neue Reiter an
- Hell und Dunkel nach Systemeinstellung

Die Notizen liegen nur lokal und werden nicht zwischen Geräten synchronisiert.
Wird die Erweiterung entfernt, sind sie weg: vorher exportieren.
