# JUM COLLECTION Storefront

Lightweight Node.js + Express storefront for **JUM COLLECTION** (Unstitched Fabrics, Chinese Bags, Bedsheets, and Accessories), backed by a local **SQLite** (`node:sqlite`) database with two-way **Google Sheets** synchronization and WhatsApp order checkout (`৳` BDT).

## Prerequisites

- **Node.js `>= 24.0.0`** (uses built-in `node:sqlite`)
- npm

## Local Development

```bash
npm install
cp .env.example .env
npm start
```

Visit:
- Storefront: `http://localhost:3000`
- Admin & Database CRUD: `http://localhost:3000/admin.html` (dev defaults: `admin` / `admin123`)
- Healthcheck: `http://localhost:3000/health`

Run tests:

```bash
npm test
```

## Connecting Two-Way Google Sheets Sync

1. Open your Google Spreadsheet (`12uSqLG0-5yj6Q1L_byJ_eXShnFug0Ejn_6GXLos1jho`).
2. Go to **Extensions → Apps Script**, replace the script contents with `google-apps-script/Code.gs`, and save.
3. Click **Deploy → New deployment → Web app**:
   - **Execute as:** Me
   - **Who has access:** Anyone
4. Copy the generated `https://script.google.com/macros/s/.../exec` URL and set it as `GOOGLE_SHEETS_WEB_APP_URL` in `.env` (or your host's environment variables).

## Production Deployment

### Required Environment Variables

When `NODE_ENV=production`, the server **refuses to start** unless `ADMIN_USER` and `ADMIN_PASS` are explicitly set.

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | Set to `production` |
| `PORT` | No | Listening port (default `3000`) |
| `HOST` | No | Bind host (default `0.0.0.0`) |
| `ADMIN_USER` | Yes | Basic Auth username for `/admin.html` and admin APIs |
| `ADMIN_PASS` | Yes | Basic Auth password |
| `GOOGLE_SHEETS_WEB_APP_URL` | Recommended | Deployed Apps Script Web App `/exec` URL for two-way sync |
| `STORE_WHATSAPP_NUMBER` | No | International format without `+` (default `8801719133076`) |
| `SQLITE_DB_PATH` | No | Override SQLite path (default `data/store.db`) |

### Option A: Node / PM2 / Systemd (VPS)

```bash
npm ci --omit=dev
export NODE_ENV=production
export ADMIN_USER="your-admin-user"
export ADMIN_PASS="your-strong-password"
export GOOGLE_SHEETS_WEB_APP_URL="https://script.google.com/macros/s/.../exec"
npm start
```

Terminate HTTPS in front of `localhost:3000` (e.g., Nginx or Caddy) so Basic Auth credentials and admin API traffic are encrypted.

### Option B: Docker

Mount `/app/data` to a persistent volume so `store.db` survives container restarts:

```bash
docker build -t jum-collection .
docker run -d \
  -p 3000:3000 \
  -v jum_data:/app/data \
  -e NODE_ENV=production \
  -e ADMIN_USER="your-admin-user" \
  -e ADMIN_PASS="your-strong-password" \
  -e GOOGLE_SHEETS_WEB_APP_URL="https://script.google.com/macros/s/.../exec" \
  jum-collection
```
