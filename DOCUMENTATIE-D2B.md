# Documentație d2b BeyondSight

Aplicația familiei pentru **BeyondSight** (Team 06, Dare2BEcome). Acest
document descrie ce face aplicația, cum se leagă de senzori, cum se rulează
și ce este real versus simulat. Scris pentru echipă și pentru Demo Day.

> **Atenție:** orice push pe `main` se publică **automat** în producție.
> Testați local înainte și nu împingeți cod netestat.

---

## 1. Ce este aplicația

BeyondSight este un produs de casă pentru părinții **70+ care stau singuri**:
detectează prezența, respirația în repaus și (experimental) pulsul, **fără
cameră și fără nimic de purtat**, folosind senzori Wi-Fi (ESP32).

Aplicația d2b este partea pe care o vede **familia** (copiii):

- „Ana e acasă” — o privire rapidă, fără detalii inutile;
- alertă doar când contează (ex. posibilă cădere);
- roluri **admin** / **user**; conturile le creează administratorul;
- se instalează pe **Android ca PWA** (manifest + service worker + iconițe),
  arată și se comportă ca o aplicație nativă.

Scenariul demo: **Ana, 72 de ani**, pensionară, locuiește singură în
Cluj-Napoca; **Ioana**, fiica ei (în jur de 40 de ani), lucrează 09–17 și
urmărește starea mamei de pe telefon.

Stack: Flask 3 + SQLite (`app.db`), gunicorn, CSS propriu, Leaflet (CDN),
fără servicii externe.

---

## 2. Arhitectura

```
 ┌──────────────────────┐   CSI Wi-Fi   ┌──────────────────────────────┐
 │ Noduri ESP32-C6      │ ────────────► │ Laptop X240 (analiză)        │
 │ (în apartament)      │               │ - procesare CSI, prezență,   │
 └──────────────────────┘               │   respirație, puls (exp.)    │
                                        │ - dashboard live: /api/state │
                                        └──────────────┬───────────────┘
                                                       │ HTTP poll
                                                       ▼
                                        ┌──────────────────────────────┐
                                        │ bridge_to_d2b.py             │
                                        │ (repo BeyondSight-github)    │
                                        │ mapează starea → payload     │
                                        │ POST la fiecare 5 s          │
                                        └──────────────┬───────────────┘
                                                       │ HTTPS POST /api/sensor
                                                       │ header X-Sensor-Token
                                                       ▼
                                        ┌──────────────────────────────┐
                                        │ d2b Flask + SQLite           │
                                        │ tabel sensor_state (1 rând)  │
                                        │ GET /api/sensor/state        │
                                        └──────────────┬───────────────┘
                                                       │ poll la 3 s (sensor.js)
                                                       ▼
                                        ┌──────────────────────────────┐
                                        │ Telefon familie (PWA Android)│
                                        │ insignă „LIVE din senzori”   │
                                        │ sau „date demo”              │
                                        └──────────────────────────────┘
```

Fluxul este **unidirecțional**: senzorii împing date spre server, telefonul
le citește. Serverul păstrează doar **ultima stare** (un singur rând,
`id = 1`), nu un istoric brut al senzorilor.

---

## 3. Ecrane și funcții

Toate ecranele (în afară de login) cer autentificare.

| Ecran / secțiune | Unde | Ce arată |
|---|---|---|
| **Acum** | `/` – `#sec-acum` | Card principal: „Ana e acasă”, chip de stare („Totul pare în regulă”), ultima mișcare + camera, bara de activitate de azi, plăci „Azi” (respirație, ora trezirii), ultimul eveniment |
| **Puls și respirație** | `/` – `#sec-puls` | BPM pentru Ana și Ioana, grafic sparkline, stare citire, respirație/min |
| **Cine e acasă** | `/` – `#sec-checkin` | Statusul Anei (acasă) și al Ioanei (somn / drum / la serviciu / acasă, după program) |
| **Istoric** | `/` – `#sec-istoric` | Tabel cu pulsul pe ultimele 12 ore (din tabelul `pulse_history`, ora locală) |
| **Hartă** | `/` – `#sec-locatie` | Harta Leaflet a apartamentului, rază de detecție ~40 m, check-in GPS opțional din browser, buton de instalare PWA |
| **Cum funcționează** | `/` – `#sec-cum` | Trei pași: Instalare, Verificare, Acțiune |
| **Alertă demo** | buton `#alert-demo` | Deschide foaia de alertă: „Posibilă cădere în baie”, ce știm acum, unde a fost văzută ultima dată, acțiuni |
| **Utilizatori** | `/users` (admin) | Listă utilizatori, creare cont, ștergere, resetare parolă |
| **Profil** | `/profile` | Schimbare parolă (parola curentă + parolă nouă de minim 8 caractere) |
| **Login** | `/login` | Formular email + parolă |

Detalii de comportament:

- **Simularea demo** (`static/js/app.js`) e condusă de **ceasul local** al
  telefonului: programul Ioanei (22:00–07:30 somn, 07:30–08:45 drum,
  08:45–17:00 serviciu, 17:00–18:15 drum, 18:15–22:00 acasă; miercurea
  lucrează de acasă), activitatea Anei pe parcursul zilei, valorile de puls și
  respirație cu variații aleatoare.
- **Datele live** (`static/js/sensor.js`, în curs de adăugare): interoghează
  `/api/sensor/state` la fiecare **3 s**. Dacă `live = true`, afișează insigna
  **„LIVE din senzori”** și suprascrie cardul principal, respirația și pulsul
  cu valorile reale. Altfel pagina rămâne pe simulare, marcată **„date demo”**.

---

## 4. API complet

| Metodă | Rută | Acces | Descriere |
|---|---|---|---|
| GET/HEAD | `/healthz` | public | `{"ok":true,"status":"ok","version":...}` – folosit de Docker HEALTHCHECK și monitorizare |
| GET | `/` | autentificat | Dashboard (Acum, Puls, Cine e acasă, Istoric, Hartă) |
| GET/POST | `/login` | public | Pagina de autentificare (formular) |
| POST | `/logout` | autentificat | Închide sesiunea |
| GET/POST | `/profile` | autentificat | Profil + schimbare parolă |
| GET | `/users` | **admin** | Pagina de administrare utilizatori |
| POST | `/api/auth/login` | public | Login JSON (`email`, `password`) → `id`, `email`, `role` |
| POST | `/api/auth/logout` | autentificat | Logout JSON |
| GET | `/api/me` | autentificat | Utilizatorul curent |
| GET | `/api/users` | **admin** | Lista utilizatorilor |
| POST | `/api/users` | **admin** | Creează utilizator (`email`, `password`, `role` = `admin`/`user`) |
| DELETE | `/api/users/<id>` | **admin** | Șterge utilizator |
| POST | `/api/users/<id>/password` | **admin** | Resetează parola unui utilizator |
| GET | `/api/gps` | autentificat | Ultimele 100 de check-in-uri GPS |
| POST | `/api/gps` | autentificat | Check-in (`lat`, `lng`, opțional `accuracy`, `device`) |
| GET | `/api/gps/public` | autentificat | Ultimele 50 de puncte (fără email) |
| POST | `/api/sensor` | **token** `X-Sensor-Token` | Ingestie stare senzori (vezi secțiunea 5) |
| GET | `/api/sensor/state` | autentificat | Ultima stare + `live`, `age_s`, `received_at` |
| GET | `/manifest.json` | public | Manifest PWA |
| GET | `/sw.js` | public | Service worker |
| GET | `/icons/<nume>` | public | Iconițe PWA |

Coduri de răspuns pentru `/api/sensor`:

| Cod | Situație |
|---|---|
| 200 | Acceptat; răspuns `{"ok":true,"received_at":"..."}` |
| 400 | Corp care nu e obiect JSON, `presence` invalid, `*_bpm` nenumeric |
| 401 | Token lipsă sau greșit |
| 503 | `SENSOR_TOKEN` nu este setat pe server → ingestia e **oprită** |

---

## 5. Integrarea cu senzorii

### 5.1 Payload acceptat

Toate cheile sunt opționale; cheile necunoscute sunt ignorate.

| Cheie | Tip / valori | Observații |
|---|---|---|
| `presence` | `empty` \| `present` \| `unknown` | altă valoare → 400 |
| `motion` | text | trunchiat la 80 caractere |
| `breathing_bpm` | număr | păstrat doar dacă 0 < v < 250, rotunjit la 0,1 |
| `breathing_status` | text | ex. `stable`, `searching` |
| `pulse_bpm` | număr | aceeași regulă ca respirația; **experimental** |
| `pulse_status` | text | ex. `experimental` |
| `zone` | text | camera / zona (ex. `living`) |
| `nodes_alive`, `nodes_total` | număr | starea rețelei de noduri |
| `links` | orice | legături active între noduri |
| `source` | text | ex. `x240-live`, `bridge-demo` |
| `note` | text | mesaj liber |

Exemplu:

```json
{
  "presence": "present",
  "motion": "still",
  "breathing_bpm": 14.2,
  "breathing_status": "stable",
  "pulse_bpm": 66,
  "pulse_status": "experimental",
  "zone": "living",
  "nodes_alive": 3,
  "nodes_total": 3,
  "links": 6,
  "source": "x240-live",
  "note": "bridge v1"
}
```

### 5.2 Test cu curl

```bash
# trimite o stare
curl -X POST https://<domeniu>/api/sensor \
  -H "Content-Type: application/json" \
  -H "X-Sensor-Token: $SENSOR_TOKEN" \
  -d '{"presence":"present","breathing_bpm":14,"zone":"living","source":"curl"}'

# local
curl -X POST http://127.0.0.1:5000/api/sensor \
  -H "Content-Type: application/json" \
  -H "X-Sensor-Token: test123" \
  -d '{"presence":"present","breathing_bpm":14}'
```

Citirea stării (`GET /api/sensor/state`) cere sesiune de browser
(autentificare); răspuns tipic:

```json
{"ok": true, "live": true, "age_s": 2.4,
 "state": {"presence": "present", "breathing_bpm": 14.0},
 "received_at": "2026-12-14T10:00:00+00:00"}
```

Fără nicio dată primită: `{"ok": true, "live": false, "reason": "nicio data de la senzori"}`.

### 5.3 Variabile de mediu

| Variabilă | Implicit | Rol |
|---|---|---|
| `SENSOR_TOKEN` | gol | Secretul pentru `X-Sensor-Token`. **Gol = ingestie oprită (503)** |
| `SENSOR_FRESH_S` | `60` | Vârsta maximă (secunde) a ultimei stări ca să fie considerată `live` |
| `SECRET_KEY` | `dev-secret-change-me` | Cheia sesiunilor Flask. **Obligatoriu de schimbat în producție** |
| `ADMIN_EMAIL` / `SEED_ADMIN_EMAIL` | `admin@demo.ro` | Emailul adminului creat la primul start (`SEED_` are prioritate) |
| `ADMIN_PASSWORD` | `ChangeMe123!` | Parola adminului; **schimbați-o** |
| `MVP_ADMIN_PASSWORD` | – | Dacă e setată, are prioritate față de `ADMIN_PASSWORD` la seed |
| `SEED_USER_EMAIL` / `MVP_USER_EMAIL` | – | Opțional, un utilizator obișnuit creat la start |
| `MVP_USER_PASSWORD` | – | Parola acelui utilizator |
| `DATABASE_PATH` | `app.db` lângă `app.py` | Locația bazei SQLite |
| `PORT` | `5000` | Portul serverului |
| `SESSION_SECURE` | `0` | `1` = cookie de sesiune doar pe HTTPS |

### 5.4 Bridge-ul (`bridge_to_d2b.py`)

Scriptul se află în repo-ul de senzori:
`BeyondSight/BeyondSight-github/scripts/bridge_to_d2b.py`.

- **Mod live:** interoghează dashboard-ul live de pe X240 (`/api/state`),
  mapează starea în payload-ul de mai sus și face POST la fiecare **5 s**.
- **Mod `--demo`:** generează o secvență scriptată realistă (intrare în
  cameră, repaus, respirație stabilă etc.), utilă pe scenă dacă senzorii nu
  merg.

Rulare (verificați parametrii exacți cu `--help`):

```bash
cd BeyondSight/BeyondSight-github
export SENSOR_TOKEN=<același token ca pe server>
python scripts/bridge_to_d2b.py --help

# live (X240 rulează dashboard-ul)
python scripts/bridge_to_d2b.py

# plan B pentru scenă
python scripts/bridge_to_d2b.py --demo
```

Urmăriți log-ul bridge-ului: fiecare POST reușit trebuie să primească 200.

---

## 6. Rulare locală, Docker, deploy

### Local

```bash
pip install -r requirements.txt
export ADMIN_EMAIL=admin@demo.ro ADMIN_PASSWORD='Schimba123!' SECRET_KEY=dev
export SENSOR_TOKEN=test123          # opțional, pentru testul senzorilor
python app.py                        # http://127.0.0.1:5000
```

Pe Windows (PowerShell): `$env:SECRET_KEY="dev"; $env:SENSOR_TOKEN="test123"; python app.py`.

Cookie-ul de sesiune este `HttpOnly`, `SameSite=Lax` și devine `Secure` doar
cu `SESSION_SECURE=1` (recomandat în producție, pe HTTPS; local lăsați-l nesetat).

### Docker

```bash
docker build -t d2b-beyondsight .
docker run -d -p 5000:5000 \
  -e SECRET_KEY=... -e ADMIN_PASSWORD=... -e SENSOR_TOKEN=... \
  -e DATABASE_PATH=/app/data/app.db \
  -v d2b-data:/app/data d2b-beyondsight
```

Imaginea: `python:3.12-slim`, utilizator non-root `appuser`, gunicorn cu
2 workeri, HEALTHCHECK pe `/healthz` la 30 s.

### Deploy

- **Push pe `main` = deploy automat în producție.** Nu există pas de
  aprobare.
- Ordinea corectă: modificare → test local (inclusiv curl pe `/api/sensor`)
  → review → abia apoi push.
- Variabilele (`SECRET_KEY`, `SENSOR_TOKEN`, `ADMIN_*`) se setează în
  platforma de hosting, **nu** în cod. Fișierele `.env` și `*.db` sunt
  ignorate de git și de build.

---

## 7. Securitate

- **Autentificare pe sesiune** Flask (cookie semnat cu `SECRET_KEY`);
  parolele sunt stocate ca hash (`werkzeug.security`).
- **Roluri:** `admin` (gestionează utilizatori) și `user`; decoratori
  `login_required` și `admin_required`.
- **Fără înregistrare publică:** doar adminul creează conturi.
- **Header-e de securitate** pe toate răspunsurile: `X-Content-Type-Options:
  nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`,
  `Cache-Control: no-store` pentru pagini (static: cache 1 h).
- **Token senzori:** comparat în timp constant (`hmac.compare_digest`);
  fără token configurat ingestia e complet oprită (503).
- **Validare payload:** doar cheile din lista albă, texte trunchiate la 80
  caractere, valori BPM filtrate.
- **ProxyFix** activ (Traefik/Cloudflare: `X-Forwarded-For/Proto/Host`);
  aplicația nu forțează singură HTTPS — de asta se ocupă proxy-ul.
- `GET /api/sensor/state` cere login: datele despre persoană nu sunt publice.
- De făcut în producție: `SECRET_KEY` și `ADMIN_PASSWORD` puternice,
  `SENSOR_TOKEN` lung și aleator (ex. `python -c "import secrets;print(secrets.token_urlsafe(32))"`).

---

## 8. Ce e real și ce e simulat

Suntem onești cu juriul și cu familia: nu tot ce apare pe ecran vine din
senzori.

| Element | Sursă | Stare |
|---|---|---|
| Card „Acum” cu insigna **„date demo”** | Simulare JS după ceasul local | Simulat |
| Card „Acum” cu insigna **„LIVE din senzori”** | `/api/sensor/state` (bridge ← X240 ← ESP32) | Real |
| Prezență (acasă / gol) | Senzori Wi-Fi | Real, funcțional |
| Respirație în repaus | Senzori Wi-Fi | Real, în validare |
| **Puls** fără contact | Senzori Wi-Fi | **Experimental, nevalidat clinic** |
| Puls și status Ioana | Simulare | Simulat (personaj demo) |
| Istoric puls 12 ore | Tabel `pulse_history` generat la seed | Simulat |
| Program Ioana / activitate Ana | `app.js`, după oră și zi | Simulat |
| **Detectare cădere** / foaia de alertă | Buton „alertă demo” | **În testare**, doar demonstrativ |
| Hartă + check-in GPS | Geolocația browserului | Real (opțional, la cerere) |
| Conturi, roluri, parole | Baza SQLite | Real |
| Bridge în modul `--demo` | Secvență scriptată | Simulat (dar trece prin tot lanțul real) |

Formulare recomandată pe scenă: *„Prezența și respirația vin live din
senzori; pulsul este experimental; detectarea căderilor este în testare.”*

---

## 9. Checklist pentru Demo Day

Cu o zi înainte:

- [ ] `SENSOR_TOKEN` setat pe server (și verificat: curl → 200, nu 503).
- [ ] `SECRET_KEY` și parola adminului schimbate față de valorile implicite.
- [ ] Conturile demo create (admin + utilizatorul familiei).
- [ ] Telefonul Android are aplicația **instalată ca PWA** (Chrome → „Adaugă
      pe ecranul de pornire”) și sesiunea logată.
- [ ] Ultima versiune e pe `main` și testată; **niciun push în ziua demo**.

În ziua demo:

- [ ] Nodurile ESP32 alimentate; dashboard-ul X240 răspunde la `/api/state`.
- [ ] Bridge-ul pornit în mod live cu același `SENSOR_TOKEN`; log-ul arată 200.
- [ ] Pe telefon apare insigna **„LIVE din senzori”** în maxim câteva secunde.
- [ ] Ceasul telefonului este corect (simularea depinde de el).
- [ ] Plan B pregătit: dacă senzorii cad, oprim bridge-ul live și pornim
      `bridge_to_d2b.py --demo` — insigna revine la „LIVE” în ~5 s.
- [ ] Plan C: fără rețea către server, pagina rămâne pe „date demo” —
      spunem deschis asta.
- [ ] Butonul „alertă demo” testat o dată înainte de prezentare.

---

## 10. Depanare

| Simptom | Cauză probabilă | Ce verificăm |
|---|---|---|
| Insigna nu devine „LIVE” | Bridge oprit, token greșit sau date vechi | Log-ul bridge-ului; `GET /api/sensor/state` (logat) → `age_s` și `live` |
| `live: false`, `age_s` mare | Ultimul POST e mai vechi decât `SENSOR_FRESH_S` (60 s) | Bridge-ul blocat / rețea; X240 nu mai răspunde la `/api/state` |
| `reason: nicio data de la senzori` | Nu a ajuns niciodată un POST valid | Rulați curl-ul din 5.2 |
| Bridge primește **401** | `X-Sensor-Token` diferit de `SENSOR_TOKEN` | Comparați valorile (spații, ghilimele, newline la final) |
| Bridge primește **503** | `SENSOR_TOKEN` nesetat pe server | Setați variabila și reporniți containerul |
| Bridge primește **400** | Payload invalid | `presence` trebuie `empty`/`present`/`unknown`; BPM numeric; corp = obiect JSON |
| Pulsul nu apare deși e live | `pulse_bpm` lipsă sau în afara (0, 250) | Valoarea e filtrată la `null` de server |
| Login nu se păstrează local | `SESSION_SECURE=1` pe HTTP | Scoateți `SESSION_SECURE` local |
| Pagină veche după update | Cache service worker | Reîncărcare forțată / reinstalare PWA |
| Container „unhealthy” | `/healthz` nu răspunde | `docker logs`, port, variabile de mediu |

Comenzi utile:

```bash
curl -s https://<domeniu>/healthz
docker logs -f <container>
```

---

*Fișiere relevante:* `app.py` (secțiunea „senzori”), `static/js/app.js`
(simulare), `static/js/sensor.js` (live), `templates/dashboard.html`,
`Dockerfile`, `requirements.txt`, iar în repo-ul de senzori
`scripts/bridge_to_d2b.py`.
