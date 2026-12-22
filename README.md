# OpenSkiCoach

**Train smarter. Ski better.**

Experimenteller Ski-Video-Coach. Die Analyse läuft lokal im Browser; Videos werden nicht an einen Analyseserver übertragen. Keine serverseitige Anwendung oder API-Schlüssel erforderlich.

## GitHub Pages einrichten

1. Kostenloses GitHub-Konto erstellen oder anmelden.
2. Unter https://github.com/new ein öffentliches Repository namens `openski-coach` anlegen. Optional mit README initialisieren.
3. Die ZIP-Datei entpacken und die enthaltenen Dateien (nicht die ZIP selbst) in das Repository hochladen: **Add file → Upload files → Commit changes**. `index.html` muss direkt auf der obersten Ebene liegen. Falls `.nojekyll` beim Entpacken verborgen ist, als leere Datei über Add file → Create new file zusätzlich anlegen.
4. **Settings → Pages** öffnen. Unter Build and deployment **Deploy from a branch** wählen, Branch `main`, Ordner `/(root)`, dann speichern.
5. Die GitHub-Pages-Adresse erscheint nach dem Deployment; typischerweise `https://<GitHub-Benutzername>.github.io/openski-coach/`.

Ein öffentliches Repository legt seine Inhalte offen, einschließlich des Browsercodes und der eingebetteten, lizenzierten Beispiele. Lade keine privaten Ski-Videos, Zugangsdaten oder weiteren persönlichen Dateien ins Repository hoch. Die persönlichen Videos werden direkt in der Web-App ausgewählt.

Vor dem öffentlichen Betrieb: Verantwortlichkeit für Impressum und Datenschutz gemäß dem eigenen Einsatz prüfen. Der Footer enthält bereits Hinweise zur lokalen Analyse und zur Datenschutzerklärung von GitHub, ist aber keine vollständige Prüfung individueller rechtlicher Pflichten. Die Inhalte dieses Pakets wurden nicht automatisch öffentlich bereitgestellt.

[GitHub Pages: Veröffentlichungsquelle konfigurieren](https://docs.github.com/de/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Grenzen der Analyse

Technik- und Dynamikwerte sind experimentelle 2D-Indikatoren, keine validierte Einstufung des Skikönnens. Bei unklaren Bildern fehlen einzelne Messwerte. Für den kostenlosen Betrieb bleibt die Analyse vollständig auf dem Gerät. Auf Android wurde die aktuelle Ausgabe nicht auf einem echten Gerät verifiziert.

Drittanbieter-Lizenzen und Beispielquellen: [CREDITS.txt](CREDITS.txt).
