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

## Funktionen (0.6.0)

- Notizen in einer Seitenleiste links, ein- und ausklappbar (Alt+S)
- Suche über alle Reiter (Strg+Umschalt+F)
- Papierkorb: 30 Tage wiederherstellbar, je Gerät
- Strg+Klick öffnet Links und Ticketnummern (Adresse unter Einstellungen)
- Kürzel `:heute:`, `:zeit:`, `:jetzt:`
- Vorlagen, auch eigene (Reiter `Vorlage: Name`)
- Reiter ziehen und anheften
- Alles sichern (.json) und über Importieren wiederherstellen
- Sichtschutz (Alt+B)
- Werkzeugleiste: Fett, Kursiv, Unterstrichen, Durchgestrichen, Überschriften, Listen, Checklisten
- Kürzel am Zeilenanfang: `# `, `## `, `### `, `- `, `1. `, `[] `
- Export und Import als Markdown
- Automatisches Speichern bei jeder Eingabe, lokal im Browser
- Abgleich über den Browser-Sync (`chrome.storage.sync`), höchstens rund 100 KB
- Gleichzeitig geänderte Notizen bleiben beide erhalten (Reiter „(Konflikt)“)
- Mehrere Notizen als Reiter: **+** legt eine neue an, Doppelklick benennt um
- Ohne eigenen Namen heißt ein Reiter wie die erste Zeile der Notiz
- Eingefügter Text ist immer reiner Text
- Pro Notiz: alles kopieren und exportieren; Importieren (`.md`, `.txt`) legt neue Reiter an
- Hell und Dunkel nach Systemeinstellung

Die Notizen liegen lokal und zusätzlich im Sync-Speicher des Browsers. Ob Brave diesen
zwischen Geräten überträgt, ist nicht bestätigt. Die Demo synchronisiert nicht.
Wird die Erweiterung entfernt, sind sie weg: vorher exportieren.

## Sync einrichten

1. Auf jedem Gerät diesen Ordner holen (z. B. `git clone`) und wie oben laden.
2. `brave://settings/braveSync`: Geräte verbinden und **Erweiterungen** einschalten.
3. Test: auf Gerät A etwas schreiben und kurz warten, dann auf Gerät B einen neuen Tab öffnen.
