![Tabzettel Banner](.github/banner.jpg)

# Tabzettel

Ein schlichter Notizzettel im neuen Tab. Keine Konten, keine Netzwerkzugriffe.

## Installieren (Chrome, Edge, Brave)

1. `chrome://extensions` bzw. `edge://extensions` öffnen.
2. **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** und diesen Ordner auswählen.
4. Eine andere New-Tab-Erweiterung vorher deaktivieren (nicht entfernen, sonst gehen deren Daten verloren).

Nach einer Änderung am Code: auf der Erweiterungsseite bei Tabzettel auf **Neu laden** klicken.

## Demo

`newtab.html` direkt im Browser öffnen. Die Demo speichert getrennt von der Erweiterung.

## Funktionen (0.13.0)

- Auto-Backup in einen lokalen Cloud-/Drive-Ordner (Google Drive, OneDrive, iCloud, Dropbox) via File System Access API – ohne Konto oder Netzwerkzugriff
- Vollständige JSON-Sicherung inkl. Ordner, angehefteter Notizen, Reihenfolge und Zettel-Farben
- Schnellwechsler & Befehlspalette (`Strg+P`) für Notizen, Ordner und Aktionen
- Rechtsklick-Kontextmenü im Browser („In Tabzettel speichern“) sendet markierten Text inkl. Quell-URL in die *Schnellnotizen*
- Notiz-Querverweise über `[[Notizname]]` (Strg+Klick springt zur Notiz oder legt sie neu an)
- Inline-Code (`` `Text` ``), Blockzitate (`> `) und Trennlinien (`--- `) inkl. Markdown-Import/-Export
- Sync-Speicher-Füllstandsanzeige in den Einstellungen (mit Warnung ab 85 %)
- Rechtschreibprüfung im Editor unter Einstellungen umschaltbar (je Gerät)
- Erledigte Aufgaben einer Notiz mit einem Klick entfernen
- Tastaturkürzel-Übersicht (`F1` oder im Menü ⋯) und saubere Druck-/PDF-Ansicht
- Wort-, Zeichen- und Änderungsanzeige im Footer (inkl. Markierungszähler)
- Anzahl der offenen Aufgaben im Titel des Browser-Tabs, z. B. „(3) Tabzettel“
- Markierten Abschnitt mit ☑ in eine einzige Aufgabe zum Abhaken umwandeln
- Vier Skins unter Einstellungen: Klassisch, Schwebend, Zettel, Fokus (je Gerät)
- Farbe je Notiz im Zettel-Skin
- Verlauf: frühere Stände je Notiz wiederherstellen (je Gerät)
- Übersicht aller offenen Aufgaben
- Ordner in der Seitenleiste
- Tabellen (Tab springt weiter)
- Erinnerungen als Meldung (je Gerät)
- Schriftgröße und Design (Automatisch, Hell, Dunkel)
- Schnellnotiz über das Symbol in der Browser-Leiste (Alt+Umschalt+N)
- Seltenere Aktionen im Menü ⋯
- Code-Blöcke so groß wie ihr Inhalt, mit **Kopieren** oben rechts
- Links mit eigenem Text (Knopf oder Strg+K); Adresse auf markierten Text einfügen verlinkt ihn
- Schriftart wählbar (Auswahlfeld in der Werkzeugleiste, je Gerät)
- Code-Blöcke mit erkannter Sprache und Syntaxfarben (Knopf `</>`, ``` ` ```, Strg+Enter verlässt den Block)
- Hinweis mit Knopf, wenn eine neue Version im Ordner liegt
- Notizen in einer Seitenleiste links, ein- und ausklappbar (Alt+S)
- Suche über alle Reiter (Strg+F)
- Papierkorb: 30 Tage wiederherstellbar, je Gerät
- Strg+Klick öffnet Links
- Kürzel `:heute:`, `:zeit:`, `:jetzt:`
- Vorlagen, auch eigene (Reiter `Vorlage: Name`)
- Notizen in der Seitenleiste per Ziehen oder Alt+Pfeil hoch/runter verschieben, oder anheften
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

## Updates

Im per `git clone` geholten Ordner `update.cmd` starten (oder einmal `update-automatisch.cmd`, dann stündlich).
Tabzettel zeigt unten **Update – jetzt neu laden**.

Wer Tabzettel aus einem ZIP geladen hat, ersetzt die Dateien im Ordner durch die aus dem neuen Release.

Syntaxfarben: highlight.js 11.11.1 (BSD-3-Clause, siehe `vendor/LICENSE`).

Schriften Outfit, Geist und Schibsted Grotesk: SIL Open Font License (siehe `fonts/`).
