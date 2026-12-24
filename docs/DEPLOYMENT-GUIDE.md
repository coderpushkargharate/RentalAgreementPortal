# Deployment guide

RentSetu deploys **on its own**. It needs a new MongoDB database, its own secrets and its own domain or subdomain. Do not point it at Mappingg's database or reuse Mappingg's environment variables.

## 0. Before you deploy
1. Run `npm run check`: typecheck, lint, unit and integration tests, production build.
2. Optionally run `npm run test:e2e` (needs the build from step 1).
3. Prepare the environment variables from `docs/ENV-SETUP-GUIDE.md`. The minimum is:
   - `MONGODB_URI`
   - `AUTH_SECRET`
   - `APP_URL` and `NEXT_PUBLIC_APP_URL`
   - `CRON_SECRET`

## 1. Database (MongoDB Atlas)
1. Create a new project and cluster (region Mumbai `ap-south-1`), a database user, and network access. See the ENV guide §1.
2. From your machine, with `.env.local` pointing at the **production** URI:
   ```bash
   npm run db:indexes          # creates all indexes, including the 2dsphere geo indexes
   npm run seed:base           # settings + starter template (pending legal review) + inactive sample services
   npm run seed:admin -- --email you@yourdomain --name "Your Name" --mobile 98XXXXXXXX --password '<strong password>'
   ```
   **Do not** run `seed:demo` against production.
3. Enable **Atlas backups** (M10+), or schedule `mongodump`.

## 2. File storage
- **Serverless hosts** (Vercel, Netlify, Cloud Run …): use `STORAGE_DRIVER=s3` with a private bucket, because their local disk is temporary.
- **A VPS or container with a persistent disk:** `local` works. Point `STORAGE_LOCAL_DIR` at a persistent volume and back it up.

## Option A — Vercel
1. Push the `RentalAgreementPortal` folder to **its own Git repository**, or import the monorepo and set *Root Directory* to `RentalAgreementPortal`.
2. Go to vercel.com → *Add New Project* → import it. The framework (Next.js) is detected automatically.
3. *Settings → Environment Variables*: add every variable for *Production* (and *Preview*, with a separate database if you want).
   - Set `STORAGE_DRIVER=s3` and the `S3_*` values.
   - Leave `COOKIE_SECURE` empty.
4. **Cron:** `vercel.json` already schedules `/api/cron/assignment`. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set.
   - The Hobby plan only allows **daily** crons; with it, the lazy sweeps are your main mechanism.
   - Pro plans allow per-minute schedules: edit `vercel.json` to `"* * * * *"`.
   - Alternatively, use an external scheduler (see Option C).
5. Add your domain under *Settings → Domains*, then set `APP_URL` and `NEXT_PUBLIC_APP_URL` to it and redeploy.
6. Add that domain to the HTTP-referrer restrictions of the Google Maps **browser** key.

## Option B — VPS / Docker (e.g. Ubuntu + Nginx + PM2)
```bash
# on the server (Node 20.9+ or 22 LTS)
git clone <your-rentsetu-repo> rentsetu && cd rentsetu
npm ci
cp .env.example .env.local     # fill in real values; chmod 600 .env.local
npm run build
npx pm2 start "npm start -- -p 3000" --name rentsetu
npx pm2 save && npx pm2 startup
```

Nginx in front, with HTTPS from Let's Encrypt (`certbot --nginx`):
```nginx
server {
  server_name rentsetu.example.com;
  client_max_body_size 26m;              # uploads
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Cron, every minute:
```cron
* * * * * curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://rentsetu.example.com/api/cron/assignment > /dev/null
```

The per-IP rate limits use `X-Forwarded-For`. Only expose the app through the proxy, never port 3000 directly.

## Option C — any host + external cron
Use any scheduler (cron-job.org, GitHub Actions `schedule`, Cloud Scheduler …) to `POST https://<domain>/api/cron/assignment` with the header `Authorization: Bearer <CRON_SECRET>` every 1–2 minutes.

## After deploying — smoke test
1. `GET https://<domain>/api/health` → `{"status":"ok","db":"up"}`.
2. Sign in at `/admin/login`, then:
   - **Settings**: check radius, timeouts and channels. *Integrations* shows which providers are configured.
   - **Service pricing**: set real prices and **activate** the services. Seeded samples are inactive at ₹0 and hidden from customers.
   - **Agreement templates**: have a lawyer review the starter template for your state, edit it, then record the legal review (super admin).
   - **Website content**: support phone and email, cities, FAQ.
3. Register a test agent at `/agent/register` → approve it in **Agents** → as the agent, set *Available*.
4. Book a test enquiry from a customer account near that agent. Confirm the offer, accept, tracking, PDF, upload and completion.
5. In **Notifications**, check that external messages show `sent`. If they show `skipped` or `failed`, read the error and fix the provider configuration.

## Updating
```bash
git pull && npm ci && npm run build && npx pm2 restart rentsetu   # VPS
```
Vercel redeploys on push. When models gain indexes, run `npm run db:indexes`.

## Security operations
- Rotate `AUTH_SECRET` if it leaks. This signs everyone out.
- Rotate provider keys in their consoles, then update the environment.
- Review **Admin → Audit log** regularly. Disable staff accounts that are no longer needed.
- Keep dependencies patched: `npm audit --omit=dev`.
