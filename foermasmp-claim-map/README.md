# Minecraft Claim-Map

Zeigt die Claims der Teams eines Minecraft-Servers auf einem Screenshot der Xaero's World Map.

- Öffentliche Karte: `http://SERVER-IP:8080/`
- Verwaltung: `http://SERVER-IP:8080/admin`

**Voraussetzungen:** Docker mit Docker Compose v2. Beim ersten Bauen ist Internet nötig (Basis-Images und npm-Pakete). Im Betrieb nutzt die Anwendung keine externen Dienste.

## 1. ZIP entpacken

```sh
unzip minecraft-claim-map.zip
cd minecraft-claim-map
```

## 2. `.env` anlegen

```sh
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

## 3. Admin-Passwort setzen

In `.env`:

```
ADMIN_PASSWORD=ein-langes-eigenes-passwort
```

10 Zeichen bis 72 Bytes. Bei `$`, `#` oder Leerzeichen in einfache Anführungszeichen setzen. Ohne Passwort startet die Anwendung nicht.

Passwort später ändern: `.env` anpassen, dann `docker compose up -d`. Alle Sitzungen werden dabei beendet.

## 4. Starten

```sh
docker compose up -d --build
docker compose ps           # beide Container sollten "healthy" sein
```

## 5. Website aufrufen

`http://SERVER-IP:8080` (lokal: `http://localhost:8080`). Ein anderer Port wird mit `WEB_PORT` in `.env` eingestellt. Gegebenenfalls den Port in der Firewall freigeben.

## 6. Karte hochladen

`/admin` öffnen, anmelden, Reiter **Karte**, Datei wählen, **Karte hochladen**. PNG, JPG oder WEBP, maximal 25 MB und 12000 × 12000 Pixel.

Der Screenshot sollte genau den Weltbereich zeigen (ohne Menüs, Ränder oder Wegpunkt-Symbole). Hat er Ränder, entweder zuschneiden oder die Grenzen per Zwei-Punkte-Kalibrierung bestimmen.

## 7. Koordinaten kalibrieren

Standard: Das Bild zeigt von Rand zu Rand X −2000 bis +2000 und Z −2000 bis +2000, X nach rechts, Z nach unten (Norden oben, wie in Xaero's Map).

Drei Wege, jeweils mit sofortiger Vorschau und danach **Kalibrierung speichern**:

1. **Grenzen eintragen:** X-/Z-Minimum und -Maximum.
2. **Mittelpunkt verschieben:** Mittelpunkt X/Z eintragen, die Größe bleibt gleich.
3. **Zwei Punkte (am genauesten):** *Mit zwei Punkten kalibrieren*, zwei weit auseinanderliegende, wiedererkennbare Orte anklicken, ihre X/Z-Werte aus dem Spiel (F3) eingeben, **Berechnen**. Grenzen und Achsenrichtungen werden ermittelt.

Läuft eine Achse falsch herum, die passende „Richtung umkehren“-Option aktivieren. Bei um 90° gedrehten Bildern zuerst „Achsen tauschen“ setzen.

Tipp: Am Desktop zeigt die Karte unten links die Koordinaten unter dem Mauszeiger. Damit lässt sich die Kalibrierung gegen bekannte Orte prüfen.

## 8. Ersten Claim erstellen

1. Reiter **Claims**, **Neuen Claim erstellen**.
2. Auf der Karte Eckpunkte anklicken (beliebige Form, bis 5000 Punkte).
3. Ersten Punkt anklicken, **Polygon abschließen** oder Enter drücken.
4. Team wählen oder **+ Neues Team**, optional eine Beschreibung eintragen.
5. **Speichern**.

Bearbeiten: Claim auf der Karte oder in der Liste wählen.

| Aktion | Bedienung |
|---|---|
| Punkt verschieben | Eckpunkt ziehen |
| Punkt einfügen | kleinen Punkt zwischen zwei Ecken anklicken oder ziehen |
| Punkt entfernen | Ecke antippen, **Punkt entfernen** (oder Rechtsklick / Entf) |
| Letzten Punkt zurücknehmen | **Rückgängig** oder Rücktaste (beim Zeichnen) |

Teams werden im Reiter **Teams** verwaltet. Beim Löschen eines Teams mit Claims kann man diese an ein anderes Team übertragen oder nach Eingabe des Teamnamens mitlöschen.

## 9. Backup und Restore

Alle Daten (Datenbank mit Teams, Claims, Kalibrierung, Passwort-Hash und Sitzungen sowie das Kartenbild) liegen im Docker-Volume `claimmap_data`. Die `.env` separat sichern.

### Linux / macOS

```sh
sh scripts/backup.sh                                   # erstellt backups/claimmap-DATUM.tar.gz
sh scripts/restore.sh backups/claimmap-DATUM.tar.gz    # ersetzt alle aktuellen Daten
```

Die Website zeigt währenddessen für einige Sekunden keine Daten.

Tägliches Backup per Cron (Pfad anpassen):

```
0 4 * * * sh /opt/minecraft-claim-map/scripts/backup.sh >> /var/log/claimmap-backup.log 2>&1
```

### Windows PowerShell

Backup:

```powershell
docker compose stop backend
docker run --rm -v claimmap_data:/data -v "${PWD}/backups:/backup" alpine tar czf /backup/claimmap.tar.gz -C /data .
docker compose start backend
```

Restore (löscht die aktuellen Daten; vorher prüfen, dass die Datei existiert):

```powershell
docker compose stop backend
docker run --rm -v claimmap_data:/data -v "${PWD}/backups:/backup" alpine sh -c "tar tzf /backup/claimmap.tar.gz > /dev/null && find /data -mindepth 1 -delete && tar xzf /backup/claimmap.tar.gz -C /data && chown -R 1000:1000 /data"
docker compose start backend
```

## Updates und Betrieb

```sh
docker compose up -d --build    # nach Änderungen oder Update
docker compose logs -f          # Protokolle
docker compose down             # stoppen, Daten bleiben erhalten
```

**`docker compose down -v` löscht das Volume und damit alle Daten.**

## Sicherheit

- Schreibende Endpunkte liegen nur unter `/api/admin/*` und verlangen Sitzung plus CSRF-Token.
- Passwort: bcrypt-Hash auf dem Server. Sitzung: HttpOnly-Cookie mit `SameSite=Strict`.
- Login: nach 5 Fehlversuchen 15 Minuten Sperre pro IP, zusätzlich Limit in Nginx.
- Nur Port 8080 ist veröffentlicht. Das Backend hängt in einem internen Docker-Netz.

**HTTPS:** Über `http://` wird das Passwort unverschlüsselt übertragen. Für eine Seite im Internet einen HTTPS-Proxy davorschalten (z. B. Caddy oder Nginx mit Let's Encrypt) und `COOKIE_SECURE=true` setzen. Dann Port 8080 nicht direkt von außen erreichbar lassen (`ports: "127.0.0.1:8080:8080"` in `docker-compose.yml`). Hinter einem solchen Proxy sieht die Anwendung nur dessen IP, die Anfragelimits gelten dann für alle Besucher gemeinsam. Abhilfe in `nginx/nginx.conf`: `set_real_ip_from <Proxy-IP>;` und `real_ip_header X-Forwarded-For;`.

## Betrieb unter einem Unterpfad (z. B. /claims/)

Die Anwendung erkennt den Unterpfad selbst. Der Proxy muss ihn vor dem Weiterleiten entfernen, in Caddy mit `handle_path`:

```
redir /claims /claims/ 308
handle_path /claims/* {
    reverse_proxy SERVER-IP:8080
}
```

## Fehlerbehebung

| Problem | Lösung |
|---|---|
| Backend startet ständig neu | `docker compose logs backend`; meist ist das Passwort zu kurz |
| Login klappt, danach sofort wieder abgemeldet | `COOKIE_SECURE=false` bei Aufruf über `http://` |
| „Zu viele Fehlversuche“ | 15 Minuten warten oder `docker compose restart backend` |
| Port belegt | `WEB_PORT` in `.env` ändern |

## API

| Methode und Pfad | Zugriff |
|---|---|
| `GET /api/data`, `/api/map-image`, `/api/health` | öffentlich |
| `POST /api/auth/login`, `GET /api/auth/session` | öffentlich |
| `POST /api/auth/logout` | Admin |
| `POST/PUT/DELETE /api/admin/teams[/:id]`, `/claims[/:id]` | Admin |
| `PUT /api/admin/calibration`, `POST /api/admin/map` | Admin |

## Entwicklung

Struktur: `backend/` (Express, TypeScript, SQLite über `node:sqlite`), `frontend/` (React, Vite, Tailwind, Leaflet), `nginx/`, `scripts/`, `backups/`. Statt eines `data/`-Ordners wird ein Docker-Volume verwendet.

Ohne Docker (Node 22.13 oder neuer):

```sh
cd backend && npm ci && npm test && npm run build && ADMIN_PASSWORD=entwicklung123 npm start
cd frontend && npm ci && npm test && npm run dev      # zweites Terminal
```
