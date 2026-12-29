# Environment setup guide

All configuration lives in environment variables. Copy `.env.example` to `.env.local` for local work, or enter the values in your hosting dashboard for production. **Never commit `.env.local`** (it is git-ignored).

Only variables whose names start with `NEXT_PUBLIC_` are sent to the browser. Every other variable is read on the server only and never appears in page code.

The app **never invents a credential**. When a provider's variables are missing:

- the provider is reported as *not configured* (Admin → Settings → Integrations);
- its messages are logged with status `skipped`;
- the feature falls back gracefully.

| Missing configuration | What happens instead |
|---|---|
| Maps key | Manual coordinates and Google Maps links are used, and ETAs are labelled "(estimate)". |
| SMS / WhatsApp / email | In-app notifications are still delivered. |
| OTP provider | Sign-up works without OTP. |

## Quick reference

| Variable | Required | Frontend-safe | Purpose |
|---|---|---|---|
| `MONGODB_URI` | **Yes** | No | This project's own MongoDB database |
| `MONGODB_DB` | No (default `rental_agreement_portal`) | No | Database name |
| `AUTH_SECRET` | **Yes** | **No – secret** | Signs session cookies |
| `APP_URL` | **Yes in production** | Yes (not secret) | Public URL; CSRF origin check, links in messages |
| `NEXT_PUBLIC_APP_URL` | Recommended | Yes | Same URL, available in the browser |
| `COOKIE_SECURE` | No | No | `false` only for plain-HTTP local production tests |
| `CRON_SECRET` | Recommended in production | **No – secret** | Protects `/api/cron/assignment` |
| `GOOGLE_MAPS_SERVER_KEY` | Optional (recommended) | **No – secret** | Places autocomplete, geocoding, driving ETA |
| `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` | Optional (recommended) | Yes, if referrer-restricted | Interactive maps |
| `OTP_CHANNEL` | No (default `none`) | No | `none` / `sms` / `whatsapp` |
| `WHATSAPP_ACCESS_TOKEN` | Optional | **No – secret** | WhatsApp Cloud API |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | No | WhatsApp sender number id |
| `WHATSAPP_TEMPLATE_NAME` | Optional | No | Approved notification template |
| `WHATSAPP_OTP_TEMPLATE_NAME` | Optional | No | Approved authentication template |
| `WHATSAPP_TEMPLATE_LANG` | No (default `en`) | No | Template language code |
| `WHATSAPP_API_VERSION` | No (default `v21.0`) | No | Graph API version |
| `SMS_PROVIDER` | No (default `none`) | No | `msg91` / `twilio` / `none` |
| `MSG91_AUTH_KEY` | Optional | **No – secret** | MSG91 API key |
| `MSG91_TEMPLATE_ID` | Optional | No | DLT Flow template for notifications |
| `MSG91_OTP_TEMPLATE_ID` | Optional | No | DLT OTP template |
| `TWILIO_ACCOUNT_SID` | Optional | No | Twilio account |
| `TWILIO_AUTH_TOKEN` | Optional | **No – secret** | Twilio auth |
| `TWILIO_FROM_NUMBER` | Optional | No | Twilio sender number |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Optional | No | Mail server |
| `SMTP_USER` / `SMTP_PASS` | Optional | **`SMTP_PASS` is secret** | Mail login |
| `EMAIL_FROM` | Optional (required for email) | No | Sender address |
| `STORAGE_DRIVER` | No (default `local`) | No | `local` / `s3` |
| `STORAGE_LOCAL_DIR` | No (default `./storage/uploads`) | No | Folder for local uploads |
| `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` | Required when `STORAGE_DRIVER=s3` | No | Bucket |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Required when `STORAGE_DRIVER=s3` | **Secret key is secret** | Bucket credentials |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Optional | **`RAZORPAY_KEY_SECRET` is secret** | Online "Pay Now" for customers |
| `ANTHROPIC_API_KEY` | Optional | **No – secret** | Reads drafts from images / PDFs and improves voice drafts |
| `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` / `ADMIN_SEED_NAME` / `ADMIN_SEED_MOBILE` | Only when running `npm run seed:admin` | **Password is secret** | First super admin |
| `DEMO_SEED_PASSWORD` | Only for `npm run seed:demo` (dev) | Secret | Password of the demo accounts |

---

## 1. Core

### `MONGODB_URI` — required
- **Why:** every piece of data is stored here: users, agents, enquiries, documents metadata, notifications and audit logs. Without it the app shows a "database unavailable" state and `/api/health` returns 503.
- **Important:** use a **new, separate database** for this project. Do not reuse the Mappingg database or its credentials.
- **Where:** MongoDB Atlas (managed; a free M0 cluster is enough to start), or any self-hosted MongoDB 6+.
- **Steps (Atlas):**
  1. Sign in at cloud.mongodb.com and create a new **Project** (for example "RentSetu").
  2. Click **Create** → choose a cluster tier. Pick a region close to your users; for India that is `Mumbai (ap-south-1)`.
  3. **Database Access** → *Add New Database User*. Choose password authentication, set the role to *Read and write to any database* (or scope it to this database only), and save the password somewhere safe.
  4. **Network Access** → add the IP addresses of your server. For serverless hosts with changing IPs you may need `0.0.0.0/0`; if you do, rely on a strong password.
  5. **Connect** → *Drivers* → copy the `mongodb+srv://…` string and insert your username and password.
- **Billing:** the M0 tier is free. Paid tiers (M10+) add backups and higher limits — recommended for production because customer documents metadata and audit logs matter.
- **Geo queries:** the app creates a `2dsphere` index automatically (`npm run db:indexes` creates them all explicitly).

### `MONGODB_DB` — optional
Database name inside the cluster. The default is `rental_agreement_portal`.

### `AUTH_SECRET` — required, secret
- **Why:** signs the `ra_session` cookie (HS256 JWT). Anyone who has this value could forge logins.
- **How:** generate 48 random bytes:
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```
- Use a **different** value per environment. Rotating it signs everybody out.
- Must be at least 32 characters; the app refuses to start sessions otherwise.

### `APP_URL` and `NEXT_PUBLIC_APP_URL`
- **Why:** used to build absolute links in WhatsApp, SMS and email messages, and to check the `Origin` header for CSRF protection on every state-changing request.
- **Value:** the exact public origin with no trailing slash, for example `https://rentsetu.example.com`.
- If it is wrong, logins and form submissions from the real domain will be rejected with `403 csrf`.

### `COOKIE_SECURE`
- Leave empty. In production, cookies are `Secure; HttpOnly; SameSite=Lax`.
- Set `false` **only** when you run `npm start` over plain `http://localhost` for testing.

### `CRON_SECRET` — secret
- **Why:** `/api/cron/assignment` expires unanswered offers and sends the enquiry to the next nearest agents. The endpoint only runs with the header `Authorization: Bearer <CRON_SECRET>`.
- **How:** generate a random value the same way as `AUTH_SECRET`.
- Without a cron job the app still sweeps opportunistically whenever a dashboard is opened or an enquiry is created, but a scheduled call every 1–2 minutes is recommended. See DEPLOYMENT-GUIDE.md.

---

## 2. Google Maps Platform (optional, strongly recommended)

The app uses **two separate keys** so that the server key never reaches the browser.

| API | Used for | Key |
|---|---|---|
| **Maps JavaScript API** | Interactive map, markers, route line | Browser key |
| **Places API (New)** | Address autocomplete and place details | Server key |
| **Geocoding API** | Reverse geocoding (pin → address) | Server key |
| **Routes API** | Driving ETA (Compute Route Matrix) and route line (Compute Routes) | Server key |

**Setup steps**
1. Go to console.cloud.google.com and create a project (for example "rentsetu-prod").
2. **Billing** → link a billing account. Google Maps Platform requires billing even within the free monthly usage; set a **budget alert** (Billing → Budgets & alerts).
3. **APIs & Services → Library**, then enable each of these:
   - Maps JavaScript API
   - Places API (New) — *not* the legacy "Places API"
   - Geocoding API
   - Routes API
4. **APIs & Services → Credentials → Create credentials → API key** — do this twice.

### `GOOGLE_MAPS_SERVER_KEY` — secret, server only
- **API restrictions:** limit the key to the Places API (New), the Geocoding API and the Routes API.
- **Application restrictions:** *IP addresses*, set to your server's egress IPs if they are fixed. On serverless hosts you may have to leave this unrestricted; the API restriction plus quotas then protect you.
- **Quotas** (APIs & Services → each API → Quotas): set daily caps that match your volume.
- The app already limits use:
  - every Maps endpoint is rate-limited per IP;
  - autocomplete requires 3+ characters and uses session tokens (cheaper billing);
  - results are cached in memory;
  - the route matrix is called once per assignment for at most 10 agents.

### `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` — frontend-safe only when restricted
- **API restrictions:** Maps JavaScript API **only**.
- **Application restrictions:** *HTTP referrers*, for example `https://rentsetu.example.com/*`, plus `http://localhost:3000/*` on a development key.
- This key is visible in the page source by design. The restrictions are what make that acceptable.

**Billing note:**
- Each API has a monthly free usage allowance, after which usage is charged per request; check the current pricing page.
- Dynamic Maps loads are the main cost driver. The map only appears on tracking, job and admin pages, not on the homepage.

---

## 3. OTP (customer sign-up)

### `OTP_CHANNEL`
- `none` (default): no OTP; customers register with mobile + password.
- `sms`: sends the OTP via the SMS provider. Requires MSG91 with `MSG91_OTP_TEMPLATE_ID`, or Twilio.
- `whatsapp`: sends via a WhatsApp authentication template (`WHATSAPP_OTP_TEMPLATE_NAME`).

**How enforcement works:**
- OTP is enforced only when the admin setting *Require OTP for customers* is on **and** the selected provider is fully configured. Otherwise registration proceeds without it.
- OTPs are stored as hashes and expire after a few minutes.
- Sending is rate-limited: 3 per 10 minutes and 10 per day per mobile, plus a per-IP limit. Verification attempts are also limited.

---

## 4. WhatsApp Cloud API (optional)

- **Where:** Meta for Developers (developers.facebook.com) → *My Apps* → *Create app* → type **Business** → add the **WhatsApp** product.
- **Steps:**
  1. Create or attach a **Meta Business Account** and complete business verification (needed for production volume).
  2. WhatsApp → *API Setup*: add and verify a **phone number** that is not already used in the WhatsApp app. Copy the **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`.
  3. Create a **permanent token**:
     - Business Settings → *System users* → add a system user (Admin).
     - *Assign assets*: add your app and WhatsApp account.
     - *Generate token* with the permissions `whatsapp_business_messaging` and `whatsapp_business_management`.
     - Store the token as `WHATSAPP_ACCESS_TOKEN`.
     - The 24-hour token on the API Setup page is for testing only.
  4. **Message templates** (WhatsApp Manager → Message templates). Business-initiated messages must use an approved template:
     - `WHATSAPP_TEMPLATE_NAME`: category **Utility**, with a body containing exactly two variables, for example
       `RentSetu update: {{1}}` / `{{2}}`.
       The app fills `{{1}}` with the title and `{{2}}` with the message plus a link.
     - `WHATSAPP_OTP_TEMPLATE_NAME`: category **Authentication**, with a *Copy code* button. The app sends the code as the body variable and the button parameter.
  5. `WHATSAPP_TEMPLATE_LANG` must match the template language (for example `en`, `en_US`, `hi`).
- **Billing:** Meta charges per message by category and country (utility and authentication templates are paid in India). Add a payment method in WhatsApp Manager.
- **Delivery status:** a message is marked `sent` only when Meta returns a message id. Failures are logged with the provider error and can be retried from Admin → Notifications.

---

## 5. SMS (optional)

### Option A: MSG91 (`SMS_PROVIDER=msg91`)

SMS to Indian numbers requires **DLT registration** (TRAI): entity, sender ID (header) and templates.

1. Register your business on a DLT portal (Jio, Vodafone Idea, Airtel, BSNL …), then register your sender ID and the content templates there.
2. In the MSG91 dashboard (msg91.com):
   - **API key** → `MSG91_AUTH_KEY`.
   - **SMS → Flow**: create a flow using your DLT template, with variables named `var1` (title) and `var2` (message). Its id → `MSG91_TEMPLATE_ID`.
   - **OTP → Templates**: create an OTP template with the DLT template id. Its id → `MSG91_OTP_TEMPLATE_ID`.
3. **Billing:** prepaid SMS credits.

### Option B: Twilio (`SMS_PROVIDER=twilio`)

1. Go to console.twilio.com and copy the **Account SID** and **Auth Token**.
2. Buy or verify a sender number → `TWILIO_FROM_NUMBER` (E.164 format, for example `+1…`).
3. Note: delivering to India still requires DLT compliance (sender ID and template registration) through Twilio's India process.

**Delivery status:** a message is marked `sent` only when the provider confirms acceptance.

---

## 6. Email via SMTP (optional)

Any SMTP service works, for example Amazon SES, Brevo, Mailgun, Postmark, Zoho Mail or Google Workspace SMTP relay.

| Variable | Example | Notes |
|---|---|---|
| `SMTP_HOST` | `email-smtp.ap-south-1.amazonaws.com` | |
| `SMTP_PORT` | `587` (STARTTLS) or `465` | |
| `SMTP_SECURE` | `true` only for port 465 | |
| `SMTP_USER` / `SMTP_PASS` | SMTP credentials from the provider | `SMTP_PASS` is a secret |
| `EMAIL_FROM` | `RentSetu <no-reply@yourdomain>` | Must be a verified sender or domain |

Set up **SPF, DKIM and DMARC** DNS records for your domain as your provider instructs, otherwise mail will land in spam. Email is marked `sent` only when the SMTP server accepts the message.

---

## 7. Document storage

### `STORAGE_DRIVER=local` (default)
- Files are written to `STORAGE_LOCAL_DIR`, which is outside `public/`. They are only ever served through the authorised `/api/documents/[id]` route.
- Suitable for a single VPS or container with a **persistent disk**.
- **Back this folder up.**
- **Not suitable for serverless hosts** such as Vercel or Netlify, whose filesystem is temporary. Use `s3` there.

### `STORAGE_DRIVER=s3`
Works with AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO and other S3-compatible services.

- **AWS S3:**
  1. Create a bucket in `ap-south-1` and keep **Block all public access ON**.
  2. Create an IAM user with a policy limited to `s3:PutObject` and `s3:GetObject` on `arn:aws:s3:::<bucket>/*`.
  3. Create an access key for that user.
  4. Set `S3_BUCKET`, `S3_REGION=ap-south-1`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`, and leave `S3_ENDPOINT` empty. Server-side encryption (AES-256) is requested on every upload.
- **Cloudflare R2:**
  1. Create a bucket.
  2. Create an *R2 API token* with Object Read & Write on that bucket.
  3. Set `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com` and `S3_REGION=auto`.
- **Billing:** charged by storage, requests and egress (R2 has no egress fees).
- The bucket must **stay private**: the app streams files to authorised users itself.

---

## 8. Online payment and AI draft reading (optional)

### `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
- Create test keys first in the Razorpay dashboard, try one payment, then switch to live keys.
- Turn on **automatic capture**: a payment that is only authorised is not shown as paid.
- "Paid" is written only after the signature is checked and Razorpay itself confirms the captured payment. There is no webhook; if the browser closes midway, the payment is picked up when the customer presses *Pay Now* again.
- Without keys the customer is asked to pay the executive, who records cash / UPI.

### `ANTHROPIC_API_KEY`
- Server only. Used when a person chooses to have an uploaded image / PDF (or a voice transcript) read.
- The file goes to Anthropic; the model used requires 30-day data retention. ID numbers are never extracted.
- Without the key the file is still saved and the details are typed; voice uses the built-in parser. Speech is turned into text by the browser (Chrome sends audio to Google for this).

---

## 9. Seeding (scripts only)

These variables are read only by the `npm run seed:*` scripts; the running app ignores them.

- `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_NAME`, `ADMIN_SEED_MOBILE` create the first **super admin** account.
  - Choose your own strong password (8+ characters, with letters and numbers).
  - You can instead pass `--email … --password …` on the command line.
  - After seeding, remove the password from the environment.
- `DEMO_SEED_PASSWORD` is the shared password for the clearly-labelled demo agents and customer (`npm run seed:demo`). Use it only in development; the script refuses to run with `NODE_ENV=production` unless explicitly forced.

---

## Checklist before going live
- [ ] `MONGODB_URI` points to the new, dedicated production database.
- [ ] `AUTH_SECRET` and `CRON_SECRET` are fresh random values.
- [ ] `APP_URL` matches the real HTTPS domain.
- [ ] The Maps server key is API-restricted, and the browser key is referrer-restricted with a budget alert.
- [ ] `STORAGE_DRIVER=s3` with a private bucket, or local storage on a persistent, backed-up disk.
- [ ] At least one external notification channel is configured and tested from Admin → Notifications.
- [ ] A cron job calls `/api/cron/assignment` every 1–2 minutes.
- [ ] Agreement templates have been reviewed by a lawyer and marked *approved* by a super admin.
