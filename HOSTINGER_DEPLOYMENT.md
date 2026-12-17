# Hostinger Production Deployment Guide — Solar Urja ERP (Multi-Tenant SaaS)

This guide details production deployment for **Solar Urja ERP** on the live Hostinger domain:
- **Central SaaS Owner Portal & Main Domain**: `https://cloud.klyiatechnology.com`
- **API Base Path**: `https://cloud.klyiatechnology.com/api/*` (same origin — do not set `VITE_API_URL` to localhost)
- **Isolated Tenant ERP Workspaces**: Wildcard subdomains (`https://<client>.cloud.klyiatechnology.com`)
- **Authoritative MySQL Persistence & Express Backend**: `dist/server.cjs` (started via `npm start`)

---

## 1. Domain, DNS & Wildcard SSL Configuration

1. In your **DNS Zone** (Hostinger hPanel → **Domains → DNS / Nameservers** or Cloudflare):
   - Point `cloud.klyiatechnology.com` (`A` / `CNAME`) to your Hostinger hosting / VPS IP.
   - Optionally add a wildcard record `*.cloud.klyiatechnology.com` pointing to the exact same IP for isolated tenant workspaces.
2. Point `cloud.klyiatechnology.com` (and `*.cloud.klyiatechnology.com`) to the **same Solar Urja ERP application root** — Express dynamically resolves tenants from `Host` / `X-Forwarded-Host`.
3. Install a valid **HTTPS / SSL certificate** covering `cloud.klyiatechnology.com` (and `*.cloud.klyiatechnology.com` if using subdomains).

---

## 2. Why `.htaccess` Must NEVER Proxy to `http://127.0.0.1:3000`

On Hostinger LiteSpeed / shared Apache servers, external proxy URIs inside `.htaccess` such as `RewriteRule ^(.*)$ http://127.0.0.1:3000/$1 [P,L,QSA]` are **not** valid reverse proxies — LiteSpeed/Apache rejects `[P]` without a server-level worker definition and emits a browser `302` redirect to `Location: http://127.0.0.1:3000/api`.

`public/.htaccess` intentionally:
- **Does NOT** contain any `127.0.0.1:3000`, `localhost`, or `[P]` proxy rules.
- Forces HTTPS cleanly (skipping `OPTIONS` preflight so CORS never fails with `301`).
- Passes `/api/*`, `/uploads/*`, `/auth/*`, and `/accounting/*` straight through (`RewriteRule ^ - [L]`) without falling back to `index.html` or `.php`.
- Blocks `.php` requests (`404`) and rewrites frontend SPA routes cleanly to `index.html`.

Reverse proxying must be handled **internally by Hostinger Node.js App** or in a **server-level Apache `<VirtualHost>` / Nginx `server {}` block** (see Section 5).

---

## 3. Production Database Setup

1. Ensure your Hostinger MySQL database (`DB_NAME`, `DB_USER`, `DB_PASSWORD`) exists. (In production `NODE_ENV=production`, the app will never attempt `CREATE DATABASE` with root privileges.)
2. Import the base schema + multi-tenant SaaS migration in order if initializing a fresh database (never run destructive drops on an existing production DB):
   ```bash
   mysql -u "$DB_USER" -p "$DB_NAME" < database.sql
   mysql -u "$DB_USER" -p "$DB_NAME" < migrations/2026_12_16_multi_tenant_saas.sql
   ```
3. Legacy business records (`customers`, `projects`, `invoices`, `employees`, `users`, accounting) stay preserved under `tenant_id = 'tenant-default'`.

---

## 4. Environment Variables (`.env`)

Configure these server-side environment variables in Hostinger Node.js settings or `.env` (never commit secrets or expose them in `VITE_*` variables):

```ini
NODE_ENV=production
PORT=3000
MAIN_DOMAIN=cloud.klyiatechnology.com
ALLOWED_ORIGINS=https://cloud.klyiatechnology.com,https://*.cloud.klyiatechnology.com

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=<YOUR_HOSTINGER_MYSQL_DB_NAME>
DB_USER=<YOUR_HOSTINGER_MYSQL_USER>
DB_PASSWORD=<YOUR_HOSTINGER_MYSQL_PASSWORD>
DB_POOL_LIMIT=10

SESSION_SECRET=<64_CHAR_RANDOM_HEX_SECRET>
EMAIL_ENCRYPTION_KEY=<64_CHAR_RANDOM_HEX_KEY>
```

> **Notes**:
> - Keep `VITE_API_URL` unset (or empty) so the SPA calls same-origin `/api/*` (`https://cloud.klyiatechnology.com/api/*`).
> - `PORT` is automatically read from `process.env.PORT` or `process.env.APP_PORT` supplied by Hostinger / Passenger / PM2.
> - `DB_POOL_LIMIT=10` stays safely within Hostinger shared/cloud MySQL `max_user_connections` limits.

---

## 5. Build, Startup & Reverse Proxy Setup

### Build Commands
```bash
npm ci
npm run build
```

This creates:
- `dist/` — compiled Vite React frontend (`index.html`, `assets/*`, `.htaccess`, with legacy `dist/api/` stripped)
- `dist/server.cjs` — standalone Express backend bundle (Vite is lazy-loaded only in non-production mode)

### Option A: Hostinger hPanel Node.js Web App (Recommended for Shared/Cloud Hosting)
- **Domain / Application URL**: `https://cloud.klyiatechnology.com`
- **Node.js Version**: `20.x` or `22.x`
- **Application Root**: your deployed repo folder
- **Entry File / Startup Command**: `dist/server.cjs` (`npm start`)
- **Build Command**: `npm run build`
- Note: Do **not** point `cloud.klyiatechnology.com` DocumentRoot solely at static Apache files without the Node.js Web App active, otherwise `/api/*` will return static `404` or HTML instead of reaching Express.
- **Troubleshooting Hostinger `503 Service Unavailable — The server is temporarily busy, try again later!`:**
  1. Ensure **Application Startup File** is `dist/server.cjs` (never `server.ts`, which fails under Node ESM `"type": "module"` without `tsx`). `dist/server.cjs` auto-starts under Hostinger `lsnode` / Phusion Passenger even when loaded via `require()` (`require.main !== module`).
  2. Ensure `npm run build` has already generated `dist/server.cjs` and `dist/index.html`, and runtime dependencies (`mysql2`, `express`, `bcryptjs`, `dotenv`, `cookie-parser`, `pusher`, `nodemailer`) are installed (`npm ci` or `npm install`).
  3. Do **not** set `PORT` to a hardcoded value that conflicts with Hostinger's assigned `PORT` / Unix socket in hPanel; leave `PORT` managed by Hostinger if hPanel injects it.
  4. Keep `DB_POOL_LIMIT=10` (or lower if your Hostinger MySQL plan limits `max_user_connections`) so worker restarts do not exhaust DB connections.
  5. Check **hPanel → Websites → Manage → Node.js / Error Logs** (or `stderr.log` / `passenger.log`) and **Resource Usage** (CPU, RAM, Entry Processes) if LiteSpeed returns `503`, then **Restart** the Node.js application in hPanel.

### Option B: Hostinger VPS (PM2 + Nginx or Apache VirtualHost)
Start Express persistently with PM2:
```bash
pm2 start dist/server.cjs --name solar-urja-erp --update-env
pm2 save
```

#### Nginx Internal Reverse Proxy (`/etc/nginx/sites-available/cloud.klyiatechnology.com.conf`)
```nginx
server {
    listen 443 ssl http2;
    server_name cloud.klyiatechnology.com *.cloud.klyiatechnology.com;

    # SSL certificate directives here

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

#### Apache Server-Level VirtualHost (`/etc/apache2/sites-available/cloud.klyiatechnology.com-le-ssl.conf`)
Requires `a2enmod proxy proxy_http headers rewrite`:
```apache
<VirtualHost *:443>
    ServerName cloud.klyiatechnology.com
    ServerAlias *.cloud.klyiatechnology.com

    ProxyPreserveHost On
    ProxyRequests Off
    RequestHeader set X-Forwarded-Proto "https"

    ProxyPass / http://127.0.0.1:3000/
    ProxyPassReverse / http://127.0.0.1:3000/
</VirtualHost>
```
*(Notice: Apache `ProxyPass` goes inside `<VirtualHost>` only — **never** in `.htaccess`.)*

---

## 6. Live Production Verification Commands

Run these directly against `https://cloud.klyiatechnology.com` after deploying:

```bash
# 1. Confirm /api/ no longer redirects to http://127.0.0.1:3000 (must NOT have Location: http://127.0.0.1:3000)
curl -sS -D - -o /dev/null https://cloud.klyiatechnology.com/api/

# 2. Confirm portal-context returns valid HTTP 200 JSON (never HTML or PHP)
curl -i https://cloud.klyiatechnology.com/api/public/portal-context

# 3. Confirm CORS preflight from authorized production origin
curl -i -X OPTIONS https://cloud.klyiatechnology.com/api/public/portal-context \
  -H "Origin: https://cloud.klyiatechnology.com" \
  -H "Access-Control-Request-Method: GET"

# 4. Confirm MySQL connectivity (returns 200 JSON or sanitized 503 DB_UNAVAILABLE JSON if MySQL is offline)
curl -i https://cloud.klyiatechnology.com/api/health/db

# 5. Run automated multi-tenant isolation & auth check against live domain
VERIFY_BASE_URL=https://cloud.klyiatechnology.com npx tsx scripts/verify-multi-tenant-isolation.ts
```
