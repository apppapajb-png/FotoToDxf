# Foto to DXF — Web-App (Stufe 1)

Eine Web-App fürs Handy (iPhone Safari + Android Chrome): aus einem **Foto/Bild** (mit A4‑Blatt als Maßstab)
oder einer **SVG** eine **DXF R12** mit echten Linien und Bögen für Xilog Maestro machen.
**Alles rechnet im Browser auf dem Gerät – nichts wird hochgeladen.**

## Dateien
- `index.html` – die Seite (Oberfläche)
- `app.js` – Bedienung (Kamera/Bild/SVG, Ecken setzen, DXF speichern, QR)
- `geom.js` – rechnerischer Kern (Linien/Bögen einpassen, Verschönern, SVG lesen, DXF schreiben)
- OpenCV.js und die QR‑Bibliothek werden beim ersten Start aus dem Internet geladen (einmalig, danach im Cache).

## Auf GitHub Pages veröffentlichen (mit GitHub Desktop)
1. In GitHub ein Repository namens **FotoToDxf** anlegen (oder in GitHub Desktop „Create repository“).
2. Diese Dateien (`index.html`, `app.js`, `geom.js`, `README.md`) in den Repository‑Ordner kopieren.
3. In GitHub Desktop **Commit** → **Push**.
4. Auf github.com im Repository: **Settings → Pages** → „Branch: main / (root)“ → **Save**.
5. Nach ein paar Minuten ist die App erreichbar unter:
   **https://DEINNAME.github.io/FotoToDxf/**
   (DEINNAME = dein GitHub‑Benutzername)
6. Diese Adresse auf dem Handy öffnen. In Safari/Chrome „Zum Home‑Bildschirm“ hinzufügen – dann startet sie wie eine App.

## So benutzt man sie
- **Kamera / Bild öffnen:** Schablone **zusammen mit einem A4‑Blatt** fotografieren → die **4 Ecken des Blatts**
  antippen → „Entzerren & erkennen“ → Ergebnis prüfen → **DXF speichern**.
- **Nur einen Teil umwandeln (Fenster / Lasso):** Im Ecken‑Bildschirm oben auf **▭ Fenster** tippen und ein Rechteck
  um das gewünschte Teil aufziehen – oder **✎ Lasso** und das Teil frei mit dem Finger umfahren. Nur Konturen, die
  (fast) ganz im Bereich liegen, kommen in die DXF. „✕ Bereich löschen“ = wieder das ganze Bild. Zurück zu **📐 Ecken**,
  um die Referenz‑Ecken weiter zu verschieben.
- **SVG öffnen:** SVG wählen → wird sofort in Linien/Bögen umgewandelt → **DXF speichern**.
- **Verschönern:** glättet die Konturen und rundet Ecken (Glättung + Eckenradius werden abgefragt).
- **Teilen (QR):** zeigt einen QR‑Code mit der App‑Adresse – zum Weitergeben an Kollegen.

## Stand / geplant
- **Stufe 1 (dieses Paket):** Foto/Bild/SVG → DXF, Verschönern, QR. ✔
- Stufe 2: Kamera direkt in der App, einfachere Bedienung.
- Stufe 3: Live‑„DXF Camera“ (iPhone) – Live‑Kamerabild zeigt nur Kanten, zielen/auslösen → DXF.

Hinweis: Für maßgenaue Teile muss das A4‑Blatt (oder eine Platte mit bekannter Größe) mit im Bild liegen.

---

# Kreisverbindung — iPhone-App (Ordner `kreisverbindung/`)

Web-App fürs iPhone (Port der Windows-Version 1.5): Verbindung zweier Kreise mit **Außen-/Innentangenten** oder
**Verbindungsradius R (konkav/konvex)**, geschlossene Kontur, Berühr-/Tangentenpunkte, Elementtabelle mit G1/G2/G3,
Punkte fangen, Messen gerade/schräg, DXF öffnen, Löschen/Stutzen, **DXF speichern (R12)**, PDF A4 quer, Drucken,
Screenshot und **QR-Code zum Teilen**. Alles rechnet auf dem Gerät, funktioniert nach dem ersten Start auch offline.

- Adresse (nach GitHub Pages): **https://DEINNAME.github.io/FotoToDxf/kreisverbindung/**
- Auf dem iPhone in Safari öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“** → startet wie eine App.
- Bedienung: ein Finger = verschieben, zwei Finger = zoomen, antippen = Punkt fangen, lange drücken = Menü.
  Anleitung in der App unter **„? Hilfe“**.
- Dateien: `index.html` (Oberfläche), `kv-geom.js` (Rechenkern, DXF lesen/schreiben), `kv-app.js` (Bedienung),
  `sw.js` + `manifest.webmanifest` (Offline/Home-Bildschirm), Icons.
