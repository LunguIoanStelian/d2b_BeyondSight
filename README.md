# d2b BeyondSight — MVP demo

Demo MVP pentru **BeyondSight** (Team 06, Dare2BEcome): produs de casă
pentru părinții **70+ care stau singuri** — prezență, respirație în repaus
și **puls fără smartwatch**, fără cameră și fără nimic de purtat.

Aplicația familiei (roluri admin/user, check-in GPS de la browser,
instalare pe Android ca PWA): copiii văd
„Elena e acasă" și alertează doar când contează.

## Stack

- Flask 3 + SQLite (app.db), gunicorn, fără servicii externe
- Interfață dark corporate, CSS propriu (fără Bootstrap), Leaflet (CDN)
- PWA: manifest + service worker + iconițe (installabil pe Android)

## Rulare locală

```bash
pip install -r requirements.txt
ADMIN_EMAIL=admin@demo.ro ADMIN_PASSWORD=Schimba123! SECRET_KEY=dev \
  python3 app.py          # http://127.0.0.1:5000
```

## Docker

```bash
docker build -t d2b-beyondsight .
docker run -d -p 5000:5000 -e SECRET_KEY=... -e ADMIN_PASSWORD=... \
  -v d2b-data:/app/data d2b-beyondsight
```

## Conturi

- La primul start se creează **adminul** din `ADMIN_EMAIL`/`ADMIN_PASSWORD`
  (implicit `admin@demo.ro`). Înregistrarea publică este închisă;
  administratorul creează userii din pagina **Utilizatori**.

## API

| Metodă | Rută | Acces |
|---|---|---|
| POST | `/api/auth/login` | public |
| POST | `/api/auth/logout` | autentificat |
| GET | `/api/me` | autentificat |
| GET/POST | `/api/gps` | autentificat |
| GET | `/api/gps/public` | autentificat |
| GET/POST | `/api/users` | **admin** |
| DELETE | `/api/users/<id>` | **admin** |
| GET/HEAD | `/healthz` | public |

## Note

- `ProxyFix` activ (Traefik/Cloudflare); **nu** forțează https în app.
- Fișierele `.env`/`*.db` sunt ignorate de git și de build-ul Docker.

Auto-deploy: push-urile noi (ex. Claude Opus) ajung automat pe live.
