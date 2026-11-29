# CLAUDE.md – Foto to DXF

Diese Datei liest Claude Code zu Beginn jeder Sitzung. Sie hält die Projektregeln fest,
damit man in Chat und Code nicht jedes Mal alles neu erklären muss.

## Kommunikation
- **Immer auf Deutsch** antworten, auch Commit-Nachrichten und Code-Kommentare.
- Einfach und ohne Fachchinesisch erklären, kurze Schritte, was der Nutzer selbst tun muss.
- Der Nutzer testet hauptsächlich **auf dem Handy** (iPhone Safari, Android Chrome) über GitHub Pages.

## Was die App macht
Web-App fürs Handy: Aus einem Foto (mit A4-Blatt als Maßstab), einem Bild oder einer SVG eine
**DXF R12** mit echten Linien, Bögen und Kreisen für **Xilog Maestro** erzeugen.
**Alles rechnet lokal im Browser, nichts wird hochgeladen.** So soll es bleiben.

## Aufbau (reines HTML/JS, kein Build, keine Abhängigkeiten zum Installieren)
- `index.html`: Oberfläche und CSS, lädt OpenCV.js (zuerst jsDelivr, sonst docs.opencv.org) und qrcodejs (cdnjs).
- `app.js`: Bedienung: Bildschirme (`start`, `corners`, `cam`, `result`), Kamera, Ecken setzen,
  Fenster/Lasso-Auswahl, Fortschritts-Overlay mit Abbrechen, DXF speichern, QR.
- `geom.js`: rechnerischer Kern `window.Geom` (läuft auch unter Node über `module.exports`):
  Linien/Bögen einpassen, Verschönern, SVG lesen, DXF schreiben.
  Elemente: `{t:'L',a,b}`, `{t:'A',a,b,c,r,sw}` (sw>0 = gegen Uhrzeigersinn), `{t:'C',c,r}`.
  Punkte `[x,y]` in **mm, y nach oben**.
- `README.md`: Anleitung für Nutzer (Veröffentlichen über GitHub Pages, Bedienung, Stufenplan).

## Versionsnummer (bei jeder Änderung an app.js/geom.js/index.html erhöhen)
An **drei Stellen** gleich halten, sonst lädt das Handy alte Dateien aus dem Cache:
1. `app.js`: `const APP_VER = 'x.y.z';`
2. `index.html`: `geom.js?v=x.y.z`
3. `index.html`: `app.js?v=x.y.z`

Commit-Nachricht bei Versionssprung: `vx.y.z: kurze Beschreibung` (deutsch).

## Testen
- Kein Test-Framework. `geom.js` kann mit Node geprüft werden, z. B.
  `node -e "const G=require('./geom.js'); console.log(Object.keys(G))"`.
- Für die Oberfläche: lokal mit `python3 -m http.server` starten und mit Playwright/Chromium im
  Handy-Format (z. B. iPhone) prüfen. Kamera ist dort nicht verfügbar.
- Schwere Rechenschritte (Erkennen, Verschönern) dürfen die Seite nicht einfrieren: Fortschritt
  anzeigen und Abbrechen ermöglichen.

## Git und GitHub
- Repo: `apppapajb-png/FotoToDxf`, veröffentlicht über GitHub Pages von `main`.
- Auf dem Arbeits-Branch der Sitzung arbeiten, nicht direkt auf `main` pushen.
- Pull Requests nur, wenn der Nutzer darum bittet. Der Nutzer merged selbst.

## Geplant (aus README)
- Stufe 2: Kamera direkt in der App, einfachere Bedienung.
- Stufe 3: Live-„DXF Camera“: Live-Bild zeigt nur Kanten, zielen und auslösen ergibt eine DXF.
