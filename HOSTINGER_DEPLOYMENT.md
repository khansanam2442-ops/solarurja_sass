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
   - **Apache / LiteSpeed**: `.htaccess` sets `X-Forwarded-Host` and `ProxyPreserveHost On` when proxying.

---

## 2. Database Migration & Initial Tenant Setup

1. Create your production MySQL database (`DB_NAME`, `DB_USER`, `DB_PASS`) on Hostinger.
2. Import the base schema + multi-tenant SaaS migration in order (or let Node startup execute `multiTenantMigration`):
   ```bash
   mysql -u "$DB_USER" -p "$DB_NAME" < database.sql
   mysql -u "$DB_USER" -p "$DB_NAME" < migrations/2026_12_16_multi_tenant_saas.sql
   ```
3. Legacy business records (customers, projects, invoices, employees, users, accounting) are non-destructively assigned to the initial default tenant (`tenant_id = 'default'`, subdomain `default`) without overwriting or deleting existing rows.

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

SESSION_SECRET=<64_CHAR_RANDOM_HEX_SECRET>
EMAIL_ENCRYPTION_KEY=<64_CHAR_RANDOM_HEX_KEY>
ALLOWED_ORIGINS=https://solarurja.com,https://www.solarurja.com,https://*.solarurja.com
```

> **Note**: `ALLOWED_ORIGINS` supports `*.solarurja.com` wildcard origin matching in `server/middleware/security.ts` as well as same-domain subdomain origins.

---

## 4. Build & Startup (Hostinger Node.js / VPS)

```bash
npm ci
npm run build
```

This outputs:
- `dist/` — compiled Vite React SPA (`index.html`, `assets/*`, `.htaccess`)
- `dist/server.cjs` — compiled Express multi-tenant backend server

Start the application using:
```bash
npm start
# Executes: node server.ts / dist/server.cjs on PORT=3000
```

For process management on VPS (PM2):
```bash
pm2 start dist/server.cjs --name solar-urja-erp
pm2 save
```

---

## 5. Multi-Tenant Provisioning & Verification Checklist

1. **Main Domain (`https://solarurja.com`)**:
   - Opens the **Solar Urja SaaS Owner Portal** login/registration screen.
   - Register the initial SaaS Owner account (`POST /api/saas/auth/register`), which permanently closes public SaaS Owner registration.
2. **Provision Client Tenant**:
   - Inside SaaS Owner Portal → **Tenants → New Tenant**:
     - Enter Company Name, Subdomain (e.g., `client1`), Subscription Plan (`TRIAL`, `MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, `CUSTOM`), and initial Tenant Admin credentials.
   - The backend provisions an isolated `tenant_id`, assigns subscription dates & module limits, creates an invoice, and seeds the tenant's Super Admin user.
3. **Client Subdomain Access (`https://client1.solarurja.com`)**:
   - Resolves immediately via wildcard DNS + `Host` header to Client 1's branded Solar Urja ERP login.
   - Enforces user seat caps, storage quotas, enabled module routes, grace periods, and non-destructive suspension.
4. **Automated Security & Isolation Audit**:
   Run the end-to-end verification suite against the running server:
   ```bash
   npx tsx scripts/verify-multi-tenant-isolation.ts
   ```
