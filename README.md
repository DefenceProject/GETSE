# GETSE — Ethiopian Digital Library & Publishing Platform

**GETSE** is a full-stack digital library, eBook/audiobook marketplace, and self-publishing platform built for Ethiopian readers and authors. It supports **English**, **Amharic (አማርኛ)**, **Afaan Oromo**, and **Tigrinya (ትግርኛ)** across web and mobile.

---

## Project Structure

```text
GETSE/
├── backend/   # Node.js + Express 5 + PostgreSQL REST API
├── web/       # React 19 + Vite web app (Landing, Catalog, Author & Admin portals)
└── mobile/    # Flutter Android/iOS reader & author app
```

---

## Key Features

### Readers
- **Public Landing Page & Catalog**: Browse featured books, filter by language/type/free/government books, and tap any author's name to view their **profile picture, biography, verification badges, and published books**.
- **Protected Reading (DRM)**: Paid eBooks are streamed securely with printing/download restrictions, watermarks, and focus-loss privacy blur; free books support offline downloads on mobile.
- **Built-in Reader Translator**: Word- and phrase-level translation across Amharic, English, Afaan Oromo, and Tigrinya.
- **GETSE Token Wallet**: `1 ETB = 1 Token` top-ups via Chapa, Telebirr, and CBE Birr.

### Authors
- **93% Royalty Share**: Track gross sales, platform fee (`7%`), and net earnings, and request withdrawals to CBE Bank or Telebirr.
- **Author Profile & Avatar Upload**: Upload profile pictures (`PNG`, `JPEG`, `WEBP`, `GIF`, `BMP`, `HEIC`, `AVIF`, `SVG`, up to `10 MB`) and manage public biographies.
- **Publishing & Automated Checks**: Upload PDF eBooks, audiobooks, covers, and mandatory EIPA copyright documents with automated similarity checks.
- **AI Studio**: AI manuscript editing, phrase-level translation, and 3-cover generation from book descriptions.
- **Fayda Verification**: Optional VeriFayda / eSignet author identity verification badge.

### Administration & Security
- **Dedicated Admin Portal (`/admin/login`)**: Separated from regular `/login`, which blocks `ADMIN` accounts.
- **Mandatory Email OTP 2FA**: Admins must pass password verification + a 6-digit email OTP (10-minute expiry, 5 max attempts) to receive a 12-hour `ADMIN` JWT.
- **Rate Limiting & Lockout**: IP rate limiting on auth routes and 15-minute account lockouts after 5 failed attempts.
- **Production Hardening**: Restricted `CORS_ORIGINS`, `trust proxy` support, Swagger UI (`/api-docs`) disabled in production, and centralized audit logs.

---

## Local Development

### 1. Backend (`GETSE/backend`)
```bash
cd backend
npm install
```
Create `backend/.env` with your PostgreSQL, JWT, Chapa, and SMTP settings (see **Environment Variables** below), then run:
```bash
npm run dev
```
API runs at `http://localhost:5000` (Swagger docs at `/api-docs` in development).

### 2. Web App (`GETSE/web`)
```bash
cd web
npm install
npm run dev
```
Web app runs at `http://localhost:5173`.
- Public landing page: `/`
- Reader / Author login: `/login`
- Admin 2FA login: `/admin/login`

### 3. Mobile App (`GETSE/mobile`)
```bash
cd mobile
flutter pub get
flutter run
```
On Android emulators, `ApiService.defaultBaseUrl` defaults to `http://10.0.2.2:5000/api`. You can also change the server URL from the gear icon on the login screen.

---

## Environment Variables

### Backend (`backend/.env` / Railway Variables)
| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Server port (default `5000`; auto-set by Railway) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection settings |
| `JWT_SECRET` | Strong secret for signing JWTs (**required in production**) |
| `ADMIN_EMAIL` | Admin account email |
| `ADMIN_PASSWORD` | Initial admin password (**never overwritten on restart unless `FORCE_RESET_ADMIN_PASSWORD=true`**) |
| `CORS_ORIGINS` | Comma-separated allowed web origins in production (e.g. `https://your-app.vercel.app`) |
| `CHAPA_MODE`, `CHAPA_SECRET_KEY`, `CHAPA_BASE_URL` | Chapa payment gateway configuration |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP server for registration and Admin 2FA OTP emails |

### Web (`web/.env.example` / Vercel Variables)
| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Full backend API base URL (e.g. `https://your-backend.up.railway.app/api`) |

---

## Deployment

1. **Backend + PostgreSQL (Railway)**
   - Create a Railway project from this GitHub repo with **Root Directory** set to `backend`.
   - Add a **PostgreSQL** service and link `DB_*` variables (`${{Postgres.PGHOST}}`, etc.).
   - Add all required environment variables (`NODE_ENV=production`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `CHAPA_*`, `SMTP_*`).
   - Mount a persistent **Volume** at `/app/uploads` so uploaded PDFs, covers, audio, copyright docs, and author avatars persist across redeploys.
   - Generate a public domain under **Settings → Networking**.

2. **Web App (Vercel)**
   - Import this GitHub repo with **Root Directory** set to `web` (auto-detects `Vite`, `npm run build`, `dist`).
   - Set `VITE_API_URL` to `https://<your-railway-domain>/api`.
   - Deploy and add your live `.vercel.app` URL to `CORS_ORIGINS` on Railway.

3. **Mobile App (Android APK)**
   - Update `defaultBaseUrl` in `mobile/lib/core/services/api_service.dart` to `https://<your-railway-domain>/api`.
   - Build with:
     ```bash
     cd mobile
     flutter build apk --release
     ```
   - Optional: copy `build/app/outputs/flutter-apk/app-release.apk` to `web/public/getse-mobile.apk` to serve it from the `/mobile` download page.
