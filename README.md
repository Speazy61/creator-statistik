# Creator-Statistik

Aufrufe, Abonnenten, Follower und Likes von YouTube Shorts, TikTok und später itch.io, als Seite auf GitHub Pages.

## So läuft es

- **YouTube** und **itch.io**: `.github/workflows/update.yml` startet jede Stunde `scripts/update.mjs`. Das Skript fragt die offiziellen APIs ab und schreibt die Zahlen nach `data/`.
- **TikTok** hat keine frei nutzbare API. Die Zahlen werden einmal am Tag aus TikTok Studio abgelesen und mit `scripts/add-manual.mjs` eingetragen.
- `index.html` liest `config.json` und `data/*.json` und zeigt Kennzahlen, Verlauf, Balken pro Video und eine Tabelle.
- Ein neuer Messpunkt entsteht nur, wenn sich eine Zahl geändert hat, mindestens aber einer pro Tag. Messpunkte älter als 14 Tage werden auf einen pro Tag verdichtet.

## Schlüssel (GitHub → Settings → Secrets and variables → Actions)

| Secret | Woher |
|---|---|
| `YOUTUBE_API_KEY` | Google Cloud Console → YouTube Data API v3 aktivieren → Anmeldedaten → API-Schlüssel |
| `ITCH_API_KEY` | itch.io → Settings → API keys → Generate new API key |

Ohne Schlüssel überspringt das Skript die Plattform einfach.

## Neue Plattform

In `config.json` unter `platforms` eintragen. `type` ist `youtube`, `itch` oder `manual`. Eine Plattform erscheint auf der Seite, sobald es Zahlen für sie gibt.

## Manuell eintragen

```
node scripts/add-manual.mjs eingabe.json
```

Das Format steht oben in `scripts/add-manual.mjs`.

## Sofort aktualisieren

GitHub → Actions → „Zahlen aktualisieren“ → **Run workflow**.
