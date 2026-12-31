# Crystavale — Android-Build (`.aab`), Closed-Test-Einladung & Produktions-Checkliste

Dieses Dokument führt dich Schritt für Schritt vom fertigen Web-Projekt zur signierten **Android-App-Bundle-Datei (`.aab`)**, durch die **14-tägige Closed-Testing-Pflicht** (mind. 12 Tester) bis zur Beantragung des **Produktionszugangs**.

> **Wichtiger Hinweis vor dem ersten `.aab`-Upload:**  
> Im früheren Code-Audit des Projekts wurden ein paar Gameplay-Bugs identifiziert (u. a. unendliche Wasser-/Lava-Ausbreitung in `world.ts`, blockierte Dorfhütten-Eingänge, Boot-Verlust bei tieferem Wasser und Treppen-Teleport an Wänden). Es empfiehlt sich sehr, diese vor dem Versand an die 12 Tester noch schnell zu beheben, damit deine Tester ein möglichst reibungsloses Erlebnis bewerten!

---

## Teil 1 — Android `.aab` Paket erstellen

Da **Crystavale** komplett offline im Browser/WebView läuft (Vite + React + Three.js, keine Server-Abhängigkeit), gibt es zwei bewährte Wege. **Option A (Capacitor)** ist für 3D-WebGL-Spiele dringend empfohlen, weil alle Assets lokal gebündelt werden und das Spiel auch ohne Internet sofort startet.

### Option A: Capacitor + Android Studio *(Empfohlen)*

Vorbereitete Konfigurationsdateien im Projekt:
- `capacitor.config.json` (`appId: "com.crystavale.game"`, `appName: "Crystavale"`, `webDir: "dist"`)
- `package.json` (`version: "1.0.0"`)
- `index.html` (`viewport-fit=cover`, `manifest.webmanifest`)

Führe im Projektordner `C:\Users\Abdal\Desktop\AITarek\blockcraft-builder-03-12-2026-19-20-17` folgende Befehle aus:

```powershell
# 1. Abhängigkeiten installieren & Web-Build erzeugen
npm install
npm run build

# 2. Capacitor & Android-Plattform hinzufügen
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android

# 3. Android Studio öffnen
npx cap open android
```

#### Wichtige Einstellungen in Android Studio vor dem Build:
1. **App-Icon setzen:** Rechtsklick auf `app` → *New → Image Asset* → wähle dein exportiertes `crystavale-icon-monolith-512x512.png` (aus `play_store_exporter.html`).
2. **Querformat erzwingen (optional, empfohlen für 3D-Sandbox):** Öffne `android/app/src/main/AndroidManifest.xml` und ergänze im `<activity>`-Tag:
   `android:screenOrientation="sensorLandscape"`
3. **App-Bundle signieren & bauen:**
   - Menü: **Build → Generate Signed Bundle / APK...**
   - Wähle **Android App Bundle** (`.aab`).
   - Erstelle einmalig einen neuen **Upload-Keystore** (`crystavale-upload.jks`), merke dir Passwort & Alias und **sichere die `.jks`-Datei an einem zweiten Ort (Cloud/USB)!** Ohne diesen Keystore kannst du die App später nie wieder im Play Store updaten.
   - Build Variant: **`release`** → Ergebnis liegt unter `android/app/release/app-release.aab`.

---

### Option B: PWABuilder / TWA *(Alternative über HTTPS-Hosting)*

1. Exportiere im `play_store_exporter.html` das Icon als `icon-512.png` und lege es nach `public/icon-512.png`.
2. Deploye das Projekt auf **Vercel**, **Netlify** oder **GitHub Pages** (HTTPS).
3. Prüfe, dass `https://deine-domain.tld/manifest.webmanifest` und `https://deine-domain.tld/privacy.html` erreichbar sind.
4. Öffne [pwabuilder.com](https://www.pwabuilder.com/), gib deine URL ein und lade das **Google Play Store Package (`.aab` + `assetlinks.json`)** herunter.
5. Lade `assetlinks.json` unter `public/.well-known/assetlinks.json` auf deine Domain hoch, damit die Adressleiste ausgeblendet wird.

---

## Teil 2 — Geschlossener Test (Play Console Regel für persönliche Konten)

Für persönliche Google-Play-Entwicklerkonten (erstellt ab November 2023) gilt zwingend vor der Veröffentlichung:
- **Mindestens 12 einzigartige Tester** müssen sich für deinen **Geschlossenen Test** anmelden (`Opt-in`)
- und dort **mindestens 14 Tage am Stück** ohne Unterbrechung angemeldet bleiben.
- Wichtig: Google prüft nicht nur die E-Mail-Liste, sondern auch echte **Installationen und aktive Nutzung/Feedback**!

### So richtest du den Track in der Play Console sauber ein:
1. Erstelle eine kostenlose **Google Group** unter `https://groups.google.com/` (z. B. `crystavale-testers@googlegroups.com`, Einstellung: *„Jeder im Web kann der Gruppe beitreten“* oder per Einladung).
2. Gehe in der Play Console zu **Testen → Geschlossener Test → Track verwalten (z. B. „Alpha / Beta“)**.
3. Unter **Länder/Regionen:** Wähle alle Ziel-Länder (z. B. Deutschland, Österreich, Schweiz, USA oder *Alle Länder*).
4. Unter **Tester → Google Groups:** Trage deine Google-Group-Adresse ein (`crystavale-testers@googlegroups.com`) und speichere. *(Vorteil: Neue Tester müssen nur der Gruppe beitreten und müssen nicht jedes Mal manuell in der Play Console nachgetragen werden!)*
5. Lade dein signiertes `.aab` hoch, trage die **Versionshinweise** aus `PLAY_CONSOLE_FORMULAR.md` ein und sende die Version zur Prüfung ein *(Prüfung dauert meist 1–3 Tage)*.
6. Sobald der Status **„Verfügbar für ausgewählte Tester“** lautet, kopiere den **„Im Web teilnehmen“-Link** (`https://play.google.com/apps/testing/com.crystavale.game`). Erst ab dem Tag, an dem 12 Tester per Link angenommen & installiert haben, zählt der 14-Tage-Countdown!

---

## Teil 3 — Fertige Tester-Einladungen (Copy & Paste)

### A. WhatsApp / Telegram / Discord *(Deutsch)*
```text
Hey! Ich teste gerade mein neues 3D-Voxel-Sandbox-Spiel „Crystavale“ für Android und brauche für den Google Play Store mindestens 12 Tester für 14 Tage. Hast du kurz Lust mitzumachen? (100 % kostenlos, keine Werbung, offline spielbar!)

So machst du in 30 Sekunden mit:
1) Erst der Tester-Gruppe beitreten: [GOOGLE_GROUP_LINK]
2) Danach als Tester über Google Play annehmen: [PLAY_OPT_IN_LINK]
3) App installieren, kurz 1–2 Minuten anspielen und 14 Tage installiert lassen.

Falls dir Bugs oder Wünsche zur Touch-Steuerung auffallen, schreib mir einfach kurz! Danke dir!
```

### B. E-Mail-Einladung *(Deutsch)*
```text
Betreff: Einladung zum Closed Beta Test: Crystavale (3D Voxel Sandbox für Android)

Hallo [NAME],

ich bereite aktuell den Google-Play-Store-Release meines eigenen 3D-Voxel-Sandbox-Spiels „Crystavale“ vor. Für die Freischaltung durch Google benötige ich einen 14-tägigen geschlossenen Test mit mindestens 12 aktiven Testern.

Das Spiel läuft komplett offline, enthält keine Werbung oder In-App-Käufe und verbindet freies Bauen mit Überlebensmodus, Runen-Verzauberung, Alchemie und Bosskämpfen.

Anleitung zum Mitmachen:
1. Tritt bitte mit deinem Google-Play-Konto dieser Google Group bei: [GOOGLE_GROUP_LINK]
2. Klicke anschließend auf diesen Opt-in-Link und wähle „Tester werden“: [PLAY_OPT_IN_LINK]
3. Lade „Crystavale“ über den Play Store herunter, starte eine Welt und lasse die App bitte mindestens 14 Tage installiert.

Gerne kannst du mir kurzes Feedback (Steuerung, Performance auf deinem Gerät, Bugs) als Antwort auf diese Mail senden.

Vielen Dank für deine Unterstützung!
[DEIN NAME]
```

### C. Community-Post *(Englisch — z. B. für r/AndroidClosedTesting)*
```text
Title: [Test for Test] Crystavale – 3D Voxel Sandbox (Offline, No Ads) – Need 12 testers!

Hi everyone! I'm preparing to launch Crystavale, a 3D procedural voxel sandbox game (creative & survival, crafting, runic enchanting, alchemy, boss encounters — 100% offline with zero ads).

How to join:
1. Join Google Group: [GOOGLE_GROUP_LINK]
2. Opt-in on Android / Web: [PLAY_OPT_IN_LINK]
3. Install & keep installed for 14+ days (feedback very welcome!).

Drop your app links in the comments and I will gladly test yours in return for 14 days!
```

---

## Teil 4 — Tester-QA-Checkliste (Was die Tester prüfen sollten)

Gib deinen Testern gern diese 6 Punkte mit:
1. **Start & Menütitel:** Startet das Spiel zügig im Vollbild ohne Web-Adressleiste?
2. **Touch-Steuerung:** Funktionieren Bewegung (Joystick), Kamera-Schwenk, Blockabbau und Blocksetzen angenehm auf deinem Bildschirm?
3. **Performance (FPS):** Läuft das Spiel im Tal, im Wald und in den Höhlen flüssig? Falls nicht: Wie ist die Performance mit reduzierter Sichtweite in den Einstellungen?
4. **Handwerk & Interaktion:** Lassen sich Werkbank, Schmelzofen, Runenaltar, Alchemiestand und Truhen sauber öffnen und per Touch bedienen?
5. **Speichern & Laden:** Wird deine Welt korrekt gespeichert, wenn du das Spiel über das Pausenmenü verlässt oder neu startest?
6. **Gerätespezifisches:** Funktioniert die Android-Zurück-Taste sauber (Pausenmenü öffnen statt unerwartetem App-Absturz)? Treten Layout-Fehler bei Kamera-Notch / abgerundeten Ecken auf?

---

## Teil 5 — Vorlage für den Antrag auf Produktionszugang (nach Tag 14)

Wenn dein Test 14 Tage mit mindestens 12 aktiven Testern gelaufen ist, erscheint in der Play Console der Button **„Für Produktion bewerben“**. Google stellt dabei 3 Themenblöcke mit offenen Fragen. Nutze diese Vorlagen (passe `[...]` an deine echten Beobachtungen an!):

### Abschnitt 1: Über deinen geschlossenen Test
- **Wie hast du Tester gewonnen?**
  > *„Wir haben 12+ Tester über unseren Bekanntenkreis sowie Android-Beta-Test-Communities per dedizierter Google Group eingeladen. Alle Teilnehmer erhielten eine klare Anleitung für das Opt-in über Google Play und eine strukturierte Test-Checkliste.“*
- **Wie einfach war die Rekrutierung?**
  > *„Unkompliziert / Moderat: Da die App komplett offline, kostenlos und ohne Login funktioniert, konnten alle Tester direkt einsteigen.“*
- **Wie haben die Tester mit der App interagiert?**
  > *„Alle Tester haben eine neue prozedurale Welt erstellt, sowohl Kreativ- als auch Überlebensmodus ausprobiert, Ressourcen abgebaut, Handwerksstationen genutzt und das lokale Speichern/Laden geprüft. Feedback wurde direkt über Nachrichten/E-Mail gesammelt.“*

### Abschnitt 2: Über deine App & Tester-Feedback
- **Was war das wichtigste Feedback der Tester?**
  > *(Beispiel — unbedingt mit deinem echten Feedback anpassen!)*  
  > *„Tester meldeten vor allem Rückmeldungen zur Touch-Kameraempfindlichkeit auf kleineren Smartphones, zu Abständen der Hotbar-Buttons am unteren Rand sowie zum Stromverbrauch/FPS auf älteren Mittelklasse-Geräten.“*
- **Welche Änderungen hast du anhand des Feedbacks umgesetzt?**
  > *(Liste hier die konkreten Updates/Bugfixes auf, die du während der 14 Tage per neuem `.aab`-Build im Closed Test ausgerollt hast! Google möchte sehen, dass auf Tester-Feedback reagiert wurde.)*

### Abschnitt 3: Produktionsreife
- **Warum ist deine App jetzt bereit für die Produktion?**
  > *„Alle gemeldeten Stabilitäts- und Usability-Punkte wurden behoben und in aktualisierten Closed-Test-Builds verifiziert. Über den gesamten 14-tägigen Testzeitraum lief Crystavale stabil ohne kritische Abstürze, speichert Spielstände zuverlässig lokal und erfüllt alle Google-Play-Anforderungen inklusive Datenschutz und vollständiger Altersfreigabe.“*
