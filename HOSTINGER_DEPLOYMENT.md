# Hostinger Production Deployment Guide — Solar Urja ERP (Multi-Tenant SaaS)

This guide details production deployment for **Solar Urja ERP**, a multi-tenant cloud SaaS platform with:
- **Central SaaS Owner Portal** on the main domain (`solarurja.com` / `www.solarurja.com`)
- **Isolated Tenant ERP Workspaces** on dedicated wildcard subdomains (`<client>.solarurja.com`)
- **Authoritative MySQL Persistence** and **Express (Node.js) Backend** (`dist/server.cjs` / `server.ts`)

---

## 1. Wildcard Subdomain & DNS Configuration

1. In your **DNS Zone** (Hostinger hPanel → **Domains → DNS / Nameservers** or Cloudflare):
   - Add an **A** record for `@` (`solarurja.com`) pointing to your Hostinger VPS / Node hosting IP.
   - Add an **A** or **CNAME** wildcard record for `*` (`*.solarurja.com`) pointing to the exact same server IP / `@` host.
2. In Hostinger hPanel / LiteSpeed / Apache / Nginx VirtualHost:
   - Point both `solarurja.com` and `*.solarurja.com` to the **same Solar Urja ERP Node.js application root** (do **not** create separate folders per tenant; the Express backend dynamically resolves tenants from `Host` / `X-Forwarded-Host`).
   - Install a **Wildcard SSL Certificate** covering `solarurja.com` and `*.solarurja.com` (Hostinger AutoSSL / Let's Encrypt DNS-01 challenge).
3. Ensure reverse-proxy preserves the incoming host header:
   - **Nginx**: `proxy_set_header Host $host;` and `proxy_set_header X-Forwarded-Host $host;` and `proxy_set_header X-Forwarded-Proto $scheme;`
   - **Apache / LiteSpeed VirtualHost**: Set `ProxyPreserveHost On` inside the `<VirtualHost>` config (never inside `.htaccess`, where Apache disallows it). `.htaccess` forwards `X-Forwarded-Host` safely via `mod_rewrite` + `mod_headers`.

---

## 2. Database Migration & Initial Tenant Setup

1. Create your production MySQL database (`DB_NAME`, `DB_USER`, `DB_PASS`) on Hostinger.
2. Import the base schema + multi-tenant SaaS migration in order (or let Node startup execute `multiTenantMigration`):
   ```bash
   mysql -u "$DB_USER" -p "$DB_NAME" < database.sql
   mysql -u "$DB_USER" -p "$DB_NAME" < migrations/2026_12_16_multi_tenant_saas.sql
   ```
3. Legacy business records (customers, projects, invoices, employees, users, accounting) are non-destructively assigned to the initial default tenant (`tenant_id = 'tenant-default'`, subdomain `default`) without overwriting or deleting existing rows.

---

## 3. Environment Variables (`.env`)

Configure server-side environment variables in Hostinger Node.js settings or `.env` (never commit secrets):

```ini
NODE_ENV=production
PORT=3000
MAIN_DOMAIN=solarurja.com

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=<YOUR_MYSQL_DATABASE_NAME>
DB_USER=<YOUR_MYSQL_USERNAME>
DB_PASS=<YOUR_STRONG_MYSQL_PASSWORD>
# Note: DB_PASSWORD is also accepted automatically if DB_PASS is omitted or empty.

SESSION_SECRET=<64_CHAR_RANDOM_HEX_SECRET>
EMAIL_ENCRYPTION_KEY=<64_CHAR_RANDOM_HEX_KEY>
ALLOWED_ORIGINS=https://solarurja.com,https://www.solarurja.com,https://*.solarurja.com
```

> **Note**: `ALLOWED_ORIGINS` supports `*.solarurja.com` wildcard origin matching in `server/serverApp.ts` as well as exact origins and incoming `Host` header origins. `server/serverApp.ts` honors any `PORT` or `APP_PORT` provided by Hostinger/Passenger/PM2 (default `3000`).

---

## 4. Build & Startup (Hostinger Node.js App / VPS)

```bash
npm ci
npm run build
```

This outputs:
- `dist/` — compiled Vite React SPA (`index.html`, `assets/*`, `.htaccess` with legacy `dist/api` stripped)
- `dist/server.cjs` — compiled Express multi-tenant backend server

### Option A: Hostinger Node.js Web App (hPanel / CloudLinux Passenger)
- **Entry File**: `dist/server.cjs`
- **Build Command**: `npm run build`
- **Start Command**: `npm start` (`node dist/server.cjs`)
- Ensure Apache serves `/api/*` through Passenger / Node.js rather than intercepting with static PHP handlers (`dist/api` is automatically removed during build).

### Option B: Hostinger VPS (PM2 + Apache/LiteSpeed or Nginx Reverse Proxy)
Start Node.js with PM2:
```bash
pm2 start dist/server.cjs --name solar-urja-erp --update-env
pm2 save
```

Ensure Apache has `mod_proxy`, `mod_proxy_http`, `mod_headers`, and `mod_rewrite` enabled (`a2enmod proxy proxy_http headers rewrite && systemctl reload apache2`) with `ProxyPreserveHost On` in your `<VirtualHost *:443>` config, or in Nginx proxy all `/api/*`, `/uploads/*`, `/auth/*`, and `/accounting/*` locations directly to `http://127.0.0.1:3000` with `proxy_set_header Host $host;`, `proxy_set_header X-Forwarded-Proto $scheme;`.

---

## 5. Multi-Tenant Provisioning & Live Production Verification Checklist

1. **Main Domain (`https://solarurja.com`) — First-Time Super Administrator Initialization**:
   - Opens the **Solar Urja SaaS Owner Portal**.
   - On fresh databases with `0` active `saas_owners`, `GET /api/saas/init-status` and `GET /api/public/portal-context` report `initialized: false`, and the UI displays **"First-time setup: Initialize Platform Super Administrator"**.
   - Submitting the form invokes `POST /api/saas/initialize` inside a locked MySQL transaction (`GET_LOCK` + `FOR UPDATE`), creating **exactly one** Platform Super Administrator (`role = 'SUPER_ADMIN'`) with a bcrypt-12 password hash and permanently closing public initialization (`403`).
   - Subsequent platform admins can only be viewed or created by an authenticated active `SUPER_ADMIN` (`GET /api/saas/owners`, `POST /api/saas/owners`).
2. **Provision Client Tenant**:
   - Inside SaaS Owner Portal → **Tenants → New Tenant**:
     - Enter Company Name, Subdomain (e.g., `client1`), Subscription Plan (`TRIAL`, `MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, `CUSTOM`), and initial Tenant Admin credentials.
   - The backend provisions an isolated `tenant_id`, assigns subscription dates & module limits, creates an invoice, and seeds the tenant's Super Admin user inside a MySQL transaction.
3. **Client Subdomain Access (`https://client1.solarurja.com`)**:
   - Resolves immediately via wildcard DNS + `Host` header to Client 1's branded Solar Urja ERP login.
   - Enforces user seat caps, storage quotas, enabled module routes, grace periods, and non-destructive suspension.
4. **Live Reverse Proxy, HTTPS & CORS Verification**:
   Run against your live Hostinger domain:
   ```bash
   curl -i https://solarurja.com/api/public/portal-context
   curl -i -X OPTIONS https://solarurja.com/api/public/portal-context \
     -H "Origin: https://solarurja.com" \
     -H "Access-Control-Request-Method: GET"
   curl -i https://solarurja.com/api/health/db
   ```
   - `/api/public/portal-context` must return `Content-Type: application/json` (never HTML or PHP).
   - `OPTIONS` preflight must return HTTP `204` with `Access-Control-Allow-Origin: https://solarurja.com` and `Access-Control-Allow-Credentials: true`.
   - `public/.htaccess` forwards `/api/*` via `mod_proxy` + `mod_proxy_http` with `[P,L,QSA]`, guards `mod_setenvif`, disables `MultiViews`, and blocks `.php` / SPA rewrites on `/api/*`.
5. **Automated Security & Isolation Audit**:
   Run the end-to-end verification suite against the running server:
   ```bash
   VERIFY_BASE_URL=https://solarurja.com npx tsx scripts/verify-multi-tenant-isolation.ts
   ```

