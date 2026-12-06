# PLAYFINITY für Android

Dieses Verzeichnis enthält die getrennte Android-App-Hülle. Die bestehende Website und ihre Quelldateien bleiben unverändert.

## Architektur

- Capacitor verpackt die vorhandene PLAYFINITY-Weboberfläche als native Android-App.
- `scripts/sync-web-assets.mjs` kopiert die benötigten Spieldateien in den lokalen App-Webordner `www/`.
- Kopiert werden `index.html`, `assets/`, `data/`, `guessmoji-puzzles.json` und `price-questions.json`.
- `www/` und das generierte native `android/`-Projekt sind Build-Ausgaben und werden nicht eingecheckt.
- Online-Funktionen der Spiele benötigen weiterhin eine Internetverbindung und ihre bestehenden Backend-Dienste.

## Voraussetzungen

- Node.js (aktuelle LTS-Version)
- Android Studio mit Android SDK
- Java-Version passend zur installierten Android-Gradle-Toolchain

## Erstmalige Einrichtung

Im Verzeichnis `android-app/`:

```bash
npm install
npm run build:web
npx cap add android
npx cap sync android
npx cap open android
```

Danach kann das Android-Projekt in Android Studio gebaut und auf einem Gerät getestet werden.

## Änderungen an den Spielen übernehmen

Nach Änderungen an den bestehenden Spieldateien im Repository-Root:

```bash
npm run cap:sync
```

Das aktualisiert nur die lokale Kopie unter `android-app/www/` und synchronisiert sie mit dem nativen Android-Projekt.

## Wichtige Abgrenzung

Die Website, `stream/`, `steuerung/`, `test/`, der TikTok-Connector und die Supabase-Migrationen werden durch dieses Setup nicht geändert. Stream-/OBS-Steuerung und lokale Desktop-WebSocket-Integrationen sind nicht automatisch Teil der mobilen App und müssen separat auf Android-Tauglichkeit geprüft werden.

Vor einer Play-Store-Veröffentlichung sind insbesondere Android-Back-Navigation, Vollbild-/Safe-Area-Verhalten, Login/Online-Funktionen, Datenschutzangaben, App-Icon, Ziel-SDK und reale Gerätetests zu prüfen.
